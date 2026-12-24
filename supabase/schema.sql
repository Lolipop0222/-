-- 대고 일품타 · Supabase 스키마 전체본 (자동 생성 — 직접 고치지 말 것)
-- 원본: supabase/parts/01-core.sql, 02-security.sql, 03-groups.sql, 04-titles.sql, 05-storage.sql, 06-subjects.sql, 07-words.sql, 08-levels.sql, 09-admin-titles.sql, 10-admin-students.sql, 11-manual.sql, 12-lectures.sql, 13-workbooks.sql
-- 고칠 때는 parts의 파일을 고치고 `npm run schema`. 평소에는 바뀐 parts 파일만 SQL Editor에서 실행하면 된다.
-- 새 프로젝트에 처음 넣을 때만 이 파일을 통째로 실행한다 (여러 번 실행해도 안전).

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 01-core.sql — 기본: 설정·프로필·공부 기록·플래너·디데이·타이머 함수
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 없음 (맨 처음)
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- 대고 일품타 · Supabase 스키마 (프로필 · 공부 기록 · 과목별 순위 · 디데이 · 플래너)
--
-- 원칙 (계획서 3장, 6.1)
-- - 공부 시간은 숫자로 받지 않는다. 시작·종료 시각만 서버 시각(now())으로 저장하고 길이는 계산한다.
-- - 모든 테이블에 RLS를 켠다. 기록 쓰기는 아래 함수로만 한다 (클라이언트가 시각을 정하지 못하게).
-- - 순위는 닉네임·학년·반·합계만 내보낸다.

-- ───────────────────────── 설정 ─────────────────────────

-- 가입 초대코드 (외부인 차단, 계획서 7장). 클라이언트에서는 읽을 수 없다.
create table if not exists app_settings (
  key   text primary key,
  value text not null
);
alter table app_settings enable row level security;
insert into app_settings (key, value) values ('invite_code', 'DAEGO2026') on conflict (key) do nothing;
-- 초대코드 바꾸기: update app_settings set value = '새코드' where key = 'invite_code';

-- ───────────────────────── 테이블 ─────────────────────────

-- users (계획서 3.1) — 실명은 받지 않는다
create table if not exists profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  nickname   text not null unique check (char_length(nickname) between 2 and 12),
  grade      int  not null check (grade between 1 and 3),
  class_no   int  not null check (class_no between 1 and 12),  -- 2026-11-22 20 → 12 (예전 DB는 10-admin-students.sql이 바꾼다)
  created_at timestamptz not null default now()
);

-- sessions (계획서 3.2) — 공부 시간의 원본 기록
create table if not exists sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles (id) on delete cascade,
  subject    text not null check (subject in ('국어', '영어', '수학', '과학', '사회', '한국사', '인강', '기타')),
  started_at timestamptz not null default now(),  -- 서버 시각
  ended_at   timestamptz,
  away_count int not null default 0,              -- 앱 이탈 횟수
  -- 길이는 저장하지 않고 계산한다
  duration   int generated always as (extract(epoch from (ended_at - started_at))::int) stored
);
create index if not exists sessions_user_started_idx on sessions (user_id, started_at);
create index if not exists sessions_started_idx on sessions (started_at);

-- ───────────────────────── RLS ─────────────────────────

alter table profiles enable row level security;
alter table sessions enable row level security;

drop policy if exists "내 프로필 조회" on profiles;
create policy "내 프로필 조회" on profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "내 프로필 수정" on profiles;
create policy "내 프로필 수정" on profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "내 기록만 조회" on sessions;
create policy "내 기록만 조회" on sessions for select to authenticated using (auth.uid() = user_id);

-- 과목 목록 제약(sessions·tasks·routines)은 06-subjects.sql 한 곳에서 정한다 (과목이 바뀌면 거기만 고친다)
-- 기타 기록 이름 (예: 독서, 운동)
alter table sessions add column if not exists label text;
alter table sessions drop constraint if exists sessions_label_check;
alter table sessions add constraint sessions_label_check check (label is null or char_length(label) <= 20);
alter table sessions drop constraint if exists sessions_time_order;
alter table sessions add constraint sessions_time_order check (ended_at is null or ended_at >= started_at);
-- ───────────────────────── 플래너 ─────────────────────────
-- 데일리 루틴: 요일마다 반복되는 과제. 플래너를 열면 그날 과제로 자동으로 들어간다 (materialize_routines)
create table if not exists routines (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references profiles (id) on delete cascade,
  title      text not null check (char_length(trim(title)) between 1 and 60),
  subject    text check (subject in ('국어', '영어', '수학', '과학', '사회', '한국사', '인강', '기타')),
  weekdays   int[] not null default '{0,1,2,3,4,5,6}'  -- 0=일 … 6=토
             check (cardinality(weekdays) >= 1 and weekdays <@ array[0, 1, 2, 3, 4, 5, 6]),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- 그날의 과제 (TASKS). subject가 있으면 이 과제로 잰 시간이 그 과목 공부 시간이 된다
create table if not exists tasks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references profiles (id) on delete cascade,
  task_date  date not null,
  title      text not null check (char_length(trim(title)) between 1 and 60),
  subject    text check (subject in ('국어', '영어', '수학', '과학', '사회', '한국사', '인강', '기타')),
  done       boolean not null default false,
  skipped    boolean not null default false,  -- 루틴 과제를 그날만 지운 것 (다시 생기지 않게 남겨 둔다)
  routine_id uuid references routines (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists tasks_user_date_idx on tasks (user_id, task_date);
create unique index if not exists tasks_routine_date_uq on tasks (routine_id, task_date) where routine_id is not null;

-- 그날의 COMMENT / MEMO
create table if not exists planner_days (
  user_id    uuid not null default auth.uid() references profiles (id) on delete cascade,
  day        date not null,
  comment    text check (char_length(comment) <= 100),
  memo       text check (char_length(memo) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- 공부 기록이 어떤 과제였는지 (과제를 지우면 기록은 남고 연결만 끊긴다)
alter table sessions add column if not exists task_id uuid references tasks (id) on delete set null;

-- (task_id 열이 생긴 다음에 만들어야 한다 — 처음 스키마에서 바로 올라오는 DB에는 task_id가 없다)
-- '기타' 기록만 학생이 직접 추가·고치기·지우기 가능 (순위에 안 들어가므로). 공부 과목 기록은 여전히 함수로만
drop policy if exists "기타 기록 추가" on sessions;
create policy "기타 기록 추가" on sessions for insert to authenticated
  with check (auth.uid() = user_id and subject = '기타' and task_id is null);
drop policy if exists "기타 기록 수정" on sessions;
create policy "기타 기록 수정" on sessions for update to authenticated
  using (auth.uid() = user_id and subject = '기타')
  with check (auth.uid() = user_id and subject = '기타');
drop policy if exists "기타 기록 삭제" on sessions;
create policy "기타 기록 삭제" on sessions for delete to authenticated
  using (auth.uid() = user_id and subject = '기타');


alter table routines enable row level security;
alter table tasks enable row level security;
alter table planner_days enable row level security;

do $$
declare t text;
begin
  -- 세 테이블 모두 "내 것만" 보기·추가·수정·삭제
  foreach t in array array['routines', 'tasks', 'planner_days'] loop
    execute format('drop policy if exists "내 것만 조회" on %I', t);
    execute format('create policy "내 것만 조회" on %I for select to authenticated using (auth.uid() = user_id)', t);
    execute format('drop policy if exists "내 것만 추가" on %I', t);
    execute format('create policy "내 것만 추가" on %I for insert to authenticated with check (auth.uid() = user_id)', t);
    execute format('drop policy if exists "내 것만 수정" on %I', t);
    execute format('create policy "내 것만 수정" on %I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('drop policy if exists "내 것만 삭제" on %I', t);
    execute format('create policy "내 것만 삭제" on %I for delete to authenticated using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- 개수 제한: 하루 과제 30개, 루틴 20개
create or replace function planner_limits() returns trigger
language plpgsql set search_path = public as $$
begin
  -- 테이블마다 다른 열을 읽으므로 조건을 나눠서 확인한다 (routines에는 task_date가 없다)
  if tg_table_name = 'tasks' then
    if (select count(*) from tasks where user_id = new.user_id and task_date = new.task_date) >= 30 then
      raise exception '과제는 하루 30개까지 만들 수 있어요';
    end if;
  elsif tg_table_name = 'routines' then
    if (select count(*) from routines where user_id = new.user_id) >= 20 then
      raise exception '루틴은 20개까지 만들 수 있어요';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tasks_limit on tasks;
create trigger tasks_limit before insert on tasks for each row execute function planner_limits();
drop trigger if exists routines_limit on routines;
create trigger routines_limit before insert on routines for each row execute function planner_limits();

-- ───────────────────────── 규칙 ─────────────────────────
-- 한 세션 4시간, 하루 16시간이 상한 (계획서 6.1). 4시간이 넘은 세션은 합계에서 빠진다.

-- 이번 주 월요일 0시 (한국 시간) — 순위는 매주 월요일에 초기화 (계획서 6.2)
create or replace function kst_week_start() returns timestamptz
language sql stable set search_path = public as $$
  select date_trunc('week', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
$$;

-- 오늘 0시 (한국 시간)
create or replace function kst_day_start() returns timestamptz
language sql stable set search_path = public as $$
  select date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
$$;

-- ───────────────────────── 함수 (앱이 부르는 것) ─────────────────────────

-- 가입 마무리: 닉네임·학년·반 + 초대코드 확인
-- 초대코드를 마구 넣어 보는 것을 막는다: 15분에 5번 틀리면 잠시 막힘.
-- 틀린 기록을 남기려면 오류를 던지면 안 된다(던지면 기록도 되돌아감) → 틀리면 빈 값을 돌려주고, 앱이 "코드가 틀림"으로 보여 준다.
create table if not exists security_attempts (
  id      bigint generated always as identity primary key,
  kind    text not null,   -- 'invite' | 'recovery'
  subject text not null,   -- 사용자 id 또는 이메일
  at      timestamptz not null default now()
);
create index if not exists security_attempts_idx on security_attempts (kind, subject, at);
alter table security_attempts enable row level security;  -- 정책 없음 = 앱에서 못 읽고 못 씀
revoke all on security_attempts from anon, authenticated;

create or replace function create_profile(p_nickname text, p_grade int, p_class_no int, p_invite_code text)
returns profiles
language plpgsql security definer set search_path = public as $$
declare
  r profiles;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다';
  end if;
  delete from security_attempts where at < now() - interval '1 day';
  if (select count(*) from security_attempts
      where kind = 'invite' and subject = auth.uid()::text and at > now() - interval '15 minutes') >= 5 then
    raise exception '초대코드를 여러 번 틀렸어요. 15분 뒤에 다시 해 주세요';
  end if;
  if p_invite_code is distinct from (select value from app_settings where key = 'invite_code') then
    insert into security_attempts (kind, subject) values ('invite', auth.uid()::text);
    return null;  -- 앱이 "초대코드가 맞지 않습니다"로 보여 준다
  end if;
  insert into profiles (id, nickname, grade, class_no)
  values (auth.uid(), trim(p_nickname), p_grade, p_class_no)
  on conflict (id) do update set nickname = excluded.nickname, grade = excluded.grade, class_no = excluded.class_no
  returning * into r;
  return r;
end $$;

-- 공부 시작 start_session은 06-subjects.sql에 있다 (세부 항목·인강을 받는다)

-- 공부 끝: 서버가 ended_at을 찍는다.
-- p_end_at: 앱을 벗어난 순간처럼 "지금보다 이른" 종료 시각을 줄 수 있다 (시간을 줄이는 쪽으로만 반영).
create or replace function end_session(p_session_id uuid, p_away_count int default 0, p_end_at timestamptz default null)
returns sessions
language plpgsql security definer set search_path = public as $$
declare
  r sessions;
begin
  update sessions
  set ended_at   = greatest(started_at, least(now(), coalesce(p_end_at, now()))),
      away_count = greatest(0, coalesce(p_away_count, 0))
  where id = p_session_id and user_id = auth.uid() and ended_at is null
  returning * into r;

  if r.id is null then  -- 이미 끝난 세션이면 그대로 돌려준다
    select * into r from sessions where id = p_session_id and user_id = auth.uid();
  end if;
  return r;
end $$;

-- 이번 주 순위 get_ranking은 06-subjects.sql에 있다

-- ───────────────────────── 디데이 (직접 만든 것) ─────────────────────────
-- 학교 시험 디데이는 NEIS 학사일정에서 자동으로 만든다. 여기에는 학생이 직접 추가한 날만 저장한다.

create table if not exists ddays (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references profiles (id) on delete cascade,
  title       text not null check (char_length(trim(title)) between 1 and 30),
  target_date date not null,
  created_at  timestamptz not null default now()
);
create index if not exists ddays_user_idx on ddays (user_id, target_date);

alter table ddays enable row level security;
drop policy if exists "내 디데이 조회" on ddays;
create policy "내 디데이 조회" on ddays for select to authenticated using (auth.uid() = user_id);
drop policy if exists "내 디데이 추가" on ddays;
create policy "내 디데이 추가" on ddays for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "내 디데이 수정" on ddays;
create policy "내 디데이 수정" on ddays for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "내 디데이 삭제" on ddays;
create policy "내 디데이 삭제" on ddays for delete to authenticated using (auth.uid() = user_id);

-- 한 사람당 30개까지
create or replace function ddays_limit() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select count(*) from ddays where user_id = new.user_id) >= 30 then
    raise exception '디데이는 30개까지 만들 수 있어요';
  end if;
  return new;
end $$;
drop trigger if exists ddays_limit on ddays;
create trigger ddays_limit before insert on ddays for each row execute function ddays_limit();

-- 데일리 루틴을 그날 과제로 넣는다 (플래너를 열 때 부른다). 이미 있거나 그날만 지운 루틴은 건너뛴다.
-- 루틴을 만든 날 이전 날짜에는 넣지 않는다. 내 권한으로 실행된다 (RLS 그대로).
create or replace function materialize_routines(p_date date)
returns void
language sql security invoker set search_path = public as $$
  insert into tasks (user_id, task_date, title, subject, routine_id)
  select auth.uid(), p_date, r.title, r.subject, r.id
  from routines r
  where r.user_id = auth.uid()
    and r.active
    and extract(dow from p_date)::int = any (r.weekdays)
    and p_date >= (r.created_at at time zone 'Asia/Seoul')::date
  on conflict (routine_id, task_date) where routine_id is not null do nothing
$$;

-- 함수는 로그인한 사용자만 부를 수 있다
revoke execute on function create_profile(text, int, int, text) from public, anon;
revoke execute on function materialize_routines(date) from public, anon;
revoke execute on function end_session(uuid, int, timestamptz) from public, anon;
grant execute on function create_profile(text, int, int, text) to authenticated;
grant execute on function materialize_routines(date) to authenticated;
grant execute on function end_session(uuid, int, timestamptz) to authenticated;

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 02-security.sql — 보안·문의함·비밀번호 찾기·계정 삭제·관리자
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 01
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- ═════════════════════════ 보안 · 문의함 · 비밀번호 찾기 · 계정 삭제 ═════════════════════════
-- 비밀번호 해시와 무작위 코드에 쓴다 (Supabase에는 이미 extensions 스키마에 있다)
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- 설정 테이블은 앱(anon·authenticated)이 아예 건드리지 못하게 (RLS에 더해 권한도 뺀다)
revoke all on app_settings from anon, authenticated;
-- 로그인 안 한 사람(anon)은 학생 데이터 테이블에 권한 자체가 없게 (RLS 정책도 authenticated만 허용하지만 한 겹 더)
do $$
declare t text;
begin
  foreach t in array array['profiles', 'sessions', 'routines', 'tasks', 'planner_days', 'ddays'] loop
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

-- ───────────────────────── 입력 범위 제한 (데이터 폭탄 막기) ─────────────────────────
-- 날짜를 아주 먼 과거·미래로 바꿔 가며 끝없이 쌓는 것을 막는다.
create or replace function date_range_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  -- 테이블마다 열 이름이 달라서 조건을 따로 확인한다 (한 줄로 쓰면 없는 열을 읽다 오류가 난다)
  if tg_table_name = 'tasks' then
    if new.task_date not between today - 400 and today + 400 then
      raise exception '플래너 날짜는 오늘 앞뒤 400일 안에서만 쓸 수 있어요';
    end if;
  elsif tg_table_name = 'planner_days' then
    if new.day not between today - 400 and today + 400 then
      raise exception '플래너 날짜는 오늘 앞뒤 400일 안에서만 쓸 수 있어요';
    end if;
  elsif tg_table_name = 'ddays' then
    if new.target_date not between today - 400 and today + 3650 then
      raise exception '디데이 날짜를 확인해 주세요';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tasks_date_range on tasks;
create trigger tasks_date_range before insert or update of task_date on tasks for each row execute function date_range_guard();
drop trigger if exists planner_days_date_range on planner_days;
create trigger planner_days_date_range before insert or update of day on planner_days for each row execute function date_range_guard();
drop trigger if exists ddays_date_range on ddays;
create trigger ddays_date_range before insert or update of target_date on ddays for each row execute function date_range_guard();

-- 직접 쓰는 '기타' 기록: 하루 24시간 안, 미래 금지, 하루 30개까지
create or replace function etc_session_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  -- 학생이 직접 쓰는 경우만 본다 (start_session·end_session 같은 함수 안에서는 current_user가 함수 주인)
  if new.subject <> '기타' or current_user <> 'authenticated' then
    return new;
  end if;
  if new.started_at < now() - interval '400 days' or new.started_at > now() + interval '10 minutes'
     or (new.ended_at is not null and (new.ended_at > now() + interval '10 minutes' or new.ended_at > new.started_at + interval '24 hours')) then
    raise exception '기록 시각을 확인해 주세요 (미래 시각이나 24시간이 넘는 기록은 안 돼요)';
  end if;
  if tg_op = 'INSERT' and (
    select count(*) from sessions
    where user_id = new.user_id and subject = '기타'
      and (started_at at time zone 'Asia/Seoul')::date = (new.started_at at time zone 'Asia/Seoul')::date
  ) >= 30 then
    raise exception '기타 기록은 하루 30개까지 만들 수 있어요';
  end if;
  return new;
end $$;
drop trigger if exists sessions_etc_guard on sessions;
create trigger sessions_etc_guard before insert or update on sessions for each row execute function etc_session_guard();

-- ───────────────────────── 관리자 ─────────────────────────
-- 문의 답변·복구 코드 발급을 하는 사람. 앱에서는 추가할 수 없고 SQL Editor에서만 넣는다:
--   insert into admins (user_id) select id from profiles where nickname = '내닉네임' on conflict do nothing;
create table if not exists admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table admins enable row level security;
revoke all on admins from anon, authenticated;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid())
$$;

-- ───────────────────────── 문의함 ─────────────────────────
-- 학생은 내 문의만 쓰고·보고·지운다. 답변은 관리자만 (admin_reply_inquiry).
create table if not exists inquiries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references profiles (id) on delete cascade,
  category   text not null check (category in ('질문', '오류 신고', '제안', '기타')),
  body       text not null check (char_length(trim(body)) between 5 and 1000),
  reply      text check (char_length(reply) <= 1000),
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
-- 분류에 '칭호 인증' 추가 (2026-11-22, 능화반 같은 스페셜 칭호를 관리자에게 인증)
alter table inquiries drop constraint if exists inquiries_category_check;
alter table inquiries add constraint inquiries_category_check check (category in ('질문', '오류 신고', '제안', '칭호 인증', '기타'));
-- 첨부 사진 (2026-11-22, 5장까지). 경로 = 'inquiry' 버킷의 '<내 user id>/<무작위 16자>.webp|jpg' (05-storage.sql)
alter table inquiries add column if not exists photos text[] not null default '{}';
alter table inquiries drop constraint if exists inquiries_photos_check;
alter table inquiries add constraint inquiries_photos_check check (coalesce(array_length(photos, 1), 0) <= 5);
create index if not exists inquiries_user_idx on inquiries (user_id, created_at);
create index if not exists inquiries_created_idx on inquiries (created_at);
alter table inquiries enable row level security;
revoke all on inquiries from anon;
drop policy if exists "내 문의 조회" on inquiries;
create policy "내 문의 조회" on inquiries for select to authenticated using (auth.uid() = user_id);
drop policy if exists "내 문의 쓰기" on inquiries;
create policy "내 문의 쓰기" on inquiries for insert to authenticated
  with check (auth.uid() = user_id and reply is null and replied_at is null);
drop policy if exists "내 문의 삭제" on inquiries;
create policy "내 문의 삭제" on inquiries for delete to authenticated using (auth.uid() = user_id);
-- 수정 정책 없음 = 보낸 문의는 고칠 수 없다 (답변 칸을 학생이 채우지 못하게)

-- 시각은 서버가 정하고, 하루 5개까지
create or replace function inquiries_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  new.created_at := now();
  if (select count(*) from inquiries where user_id = new.user_id and created_at > now() - interval '1 day') >= 5 then
    raise exception '문의는 하루 5개까지 보낼 수 있어요';
  end if;
  -- 첨부 사진은 내 폴더의 파일만
  if exists (select 1 from unnest(new.photos) as ph(path)
             where ph.path !~ ('^' || new.user_id::text || '/[0-9a-f]{16}\.(webp|jpg)$')) then
    raise exception '첨부 사진이 올바르지 않아요' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists inquiries_guard on inquiries;
create trigger inquiries_guard before insert on inquiries for each row execute function inquiries_guard();

drop function if exists admin_list_inquiries();  -- 돌려주는 열(photos)이 늘어서 지우고 다시 만든다
create function admin_list_inquiries()
returns table (id uuid, nickname text, grade int, class_no int, category text, body text, reply text, replied_at timestamptz, created_at timestamptz, photos text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception '관리자만 볼 수 있어요';
  end if;
  return query
    select i.id, p.nickname, p.grade, p.class_no, i.category, i.body, i.reply, i.replied_at, i.created_at, i.photos
    from inquiries i join profiles p on p.id = i.user_id
    order by (i.reply is null) desc, i.created_at desc
    limit 300;
end $$;

create or replace function admin_reply_inquiry(p_id uuid, p_reply text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception '관리자만 답변할 수 있어요';
  end if;
  update inquiries
  set reply = nullif(trim(p_reply), ''),
      replied_at = case when nullif(trim(p_reply), '') is null then null else now() end
  where id = p_id;
end $$;

-- ───────────────────────── 비밀번호 찾기 (복구 코드) ─────────────────────────
-- 메일 인증을 꺼 둬서(무료 메일 한도) 메일로 재설정할 수 없다. 대신 로그인했을 때 "복구 코드"를 만들어 적어 두고,
-- 비밀번호를 잊으면 이메일 + 복구 코드로 새 비밀번호를 정한다. 코드는 해시만 저장하고, 한 번 쓰면 없어진다.
-- 코드를 잃어버렸으면 관리자가 닉네임으로 새 코드를 만들어 직접 전해 준다 (admin_issue_recovery_code).
create table if not exists recovery_codes (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  code_hash  text not null,
  created_at timestamptz not null default now()
);
alter table recovery_codes enable row level security;
revoke all on recovery_codes from anon, authenticated;

-- 새 코드를 만들어 해시를 저장하고 원래 코드를 돌려준다 (앱에서는 직접 못 부름)
-- 32글자(헷갈리는 0·O·1·I 뺌) × 12자리 = 60비트. 바이트 % 32는 치우침이 없다.
create or replace function issue_recovery_code(p_user uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(12);
  code text := '';
begin
  for i in 0..11 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  insert into recovery_codes (user_id, code_hash, created_at)
  values (p_user, extensions.crypt(code, extensions.gen_salt('bf', 8)), now())
  on conflict (user_id) do update set code_hash = excluded.code_hash, created_at = excluded.created_at;
  return substr(code, 1, 4) || '-' || substr(code, 5, 4) || '-' || substr(code, 9, 4);
end $$;

-- 내 복구 코드 새로 만들기 (예전 코드는 못 쓰게 된다)
create or replace function create_recovery_code() returns text
language plpgsql volatile security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid()) then
    raise exception '프로필이 없습니다';
  end if;
  return issue_recovery_code(auth.uid());
end $$;

-- 내 복구 코드를 만든 시각 (없으면 null)
create or replace function recovery_code_created_at() returns timestamptz
language sql stable security definer set search_path = public as $$
  select created_at from recovery_codes where user_id = auth.uid()
$$;

-- 관리자: 닉네임으로 그 학생의 새 복구 코드 만들기 (학생 본인 확인은 직접 만나서)
create or replace function admin_issue_recovery_code(p_nickname text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid;
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요';
  end if;
  select id into uid from profiles where nickname = trim(p_nickname);
  if uid is null then
    raise exception '그 닉네임의 학생이 없어요';
  end if;
  return issue_recovery_code(uid);
end $$;

-- 이메일 + 복구 코드로 새 비밀번호 정하기 (로그인 전이라 anon도 부를 수 있다)
-- 돌려주는 값: 'ok' | 'invalid'(이메일이나 코드가 틀림 — 어느 쪽인지는 알려 주지 않는다) | 'locked'(15분에 5번 틀림) | 'weak'
-- 틀린 기록을 남겨야 하므로 오류를 던지지 않고 결과 글자를 돌려준다.
create or replace function reset_password_with_code(p_email text, p_code text, p_password text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  em   text := lower(trim(coalesce(p_email, '')));
  norm text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  uid  uuid;
  h    text;
begin
  if char_length(coalesce(p_password, '')) < 8 or octet_length(p_password) > 72 then
    return 'weak';
  end if;
  delete from security_attempts where at < now() - interval '1 day';
  if (select count(*) from security_attempts where kind = 'recovery' and subject = em and at > now() - interval '15 minutes') >= 5 then
    return 'locked';
  end if;

  select u.id into uid from auth.users u where lower(u.email) = em;
  select c.code_hash into h from recovery_codes c where c.user_id = uid;
  -- 코드가 없을 때도 같은 시간이 걸리게 한 번 계산한다 (응답 시간으로 가입 여부를 알 수 없게)
  if h is null then
    perform extensions.crypt(norm, extensions.gen_salt('bf', 8));
  end if;
  if h is null or extensions.crypt(norm, h) <> h then
    insert into security_attempts (kind, subject) values ('recovery', em);
    return 'invalid';
  end if;

  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now()
  where id = uid;
  delete from auth.sessions where user_id = uid;   -- 다른 기기에서 로그인된 것도 모두 끊는다
  delete from recovery_codes where user_id = uid;  -- 한 번 쓴 코드는 버린다
  delete from security_attempts where kind = 'recovery' and subject = em;
  return 'ok';
end $$;

-- ───────────────────────── 계정 삭제 ─────────────────────────
-- 로그인 계정(auth.users)을 지우면 프로필 → 공부 기록·플래너·디데이·문의·복구 코드가 모두 함께 지워진다 (on delete cascade).
create or replace function delete_my_account() returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ───────────────────────── 함수 실행 권한 ─────────────────────────
-- Supabase는 새 함수를 누구나(anon 포함) 부를 수 있게 만든다 → 하나하나 정한다.
revoke execute on function issue_recovery_code(uuid) from public, anon, authenticated;
revoke execute on function date_range_guard() from public, anon, authenticated;
revoke execute on function etc_session_guard() from public, anon, authenticated;
revoke execute on function inquiries_guard() from public, anon, authenticated;
revoke execute on function planner_limits() from public, anon, authenticated;
revoke execute on function ddays_limit() from public, anon, authenticated;

revoke execute on function is_admin() from public, anon;
revoke execute on function admin_list_inquiries() from public, anon;
revoke execute on function admin_reply_inquiry(uuid, text) from public, anon;
revoke execute on function admin_issue_recovery_code(text) from public, anon;
revoke execute on function create_recovery_code() from public, anon;
revoke execute on function recovery_code_created_at() from public, anon;
revoke execute on function delete_my_account() from public, anon;
grant execute on function is_admin() to authenticated;
grant execute on function admin_list_inquiries() to authenticated;
grant execute on function admin_reply_inquiry(uuid, text) to authenticated;
grant execute on function admin_issue_recovery_code(text) to authenticated;
grant execute on function create_recovery_code() to authenticated;
grant execute on function recovery_code_created_at() to authenticated;
grant execute on function delete_my_account() to authenticated;

-- 비밀번호 찾기는 로그인 전에 쓴다
revoke execute on function reset_password_with_code(text, text, text) from public;
grant execute on function reset_password_with_code(text, text, text) to anon, authenticated;

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 03-groups.sql — 스터디그룹
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 01, 02
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- ═════════════════════════ 스터디그룹 ═════════════════════════
-- 친구끼리 6자리 초대코드로 모여 이번 주 공부 시간을 겨룬다.
-- 테이블은 앱이 직접 못 읽는다(RLS 정책 없음 + 권한 없음). 모든 일은 아래 함수로만 한다 — 그룹원이 아니면 아무것도 볼 수 없다.
-- 제한: 한 사람이 들어가는 그룹 5개, 내가 만든 그룹 3개, 그룹 인원 30명, 코드 15분에 10번 틀리면 잠김.
create table if not exists study_groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 2 and 20),
  invite_code text not null unique check (invite_code ~ '^[A-Z2-9]{6}$'),
  owner_id    uuid references profiles (id) on delete set null,  -- 방장이 계정을 지우면 아래 트리거가 다음 사람에게 넘긴다
  created_at  timestamptz not null default now()
);

create table if not exists group_members (
  group_id  uuid not null references study_groups (id) on delete cascade,
  user_id   uuid not null references profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on group_members (user_id);

alter table study_groups enable row level security;
alter table group_members enable row level security;
revoke all on study_groups from anon, authenticated;
revoke all on group_members from anon, authenticated;

-- 누가 나가거나(계정 삭제 포함) 내보내지면: 방장이 없어졌으면 가장 먼저 들어온 사람이 방장, 아무도 없으면 그룹 삭제
create or replace function group_member_left() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  next_owner uuid;
begin
  if not exists (select 1 from study_groups where id = old.group_id) then
    return old;  -- 그룹째 지워지는 중
  end if;
  select user_id into next_owner from group_members where group_id = old.group_id order by joined_at, user_id limit 1;
  if next_owner is null then
    delete from study_groups where id = old.group_id;
  else
    update study_groups set owner_id = next_owner
    where id = old.group_id and (owner_id is null or owner_id = old.user_id);
  end if;
  return old;
end $$;
drop trigger if exists group_member_left on group_members;
create trigger group_member_left after delete on group_members for each row execute function group_member_left();

-- 겹치지 않는 6자리 코드 (헷갈리는 0·O·1·I 뺀 32글자, 약 10억 가지)
create or replace function new_group_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  code text;
begin
  loop
    bytes := extensions.gen_random_bytes(6);
    code := '';
    for i in 0..5 loop
      code := code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from study_groups where invite_code = code);
  end loop;
  return code;
end $$;

create or replace function require_group_member(p_group uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from group_members where group_id = p_group and user_id = auth.uid()) then
    raise exception '이 그룹의 멤버가 아니에요';
  end if;
end $$;

create or replace function require_group_owner(p_group uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from study_groups where id = p_group and owner_id = auth.uid()) then
    raise exception '방장만 할 수 있어요';
  end if;
end $$;

-- 내 그룹 목록
create or replace function my_groups()
returns table (id uuid, name text, invite_code text, member_count bigint, is_owner boolean, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.invite_code,
         (select count(*) from group_members x where x.group_id = g.id),
         g.owner_id = auth.uid(), m.joined_at
  from group_members m join study_groups g on g.id = m.group_id
  where m.user_id = auth.uid()
  order by m.joined_at
$$;

-- 그룹 만들기 → 새 그룹 id
create or replace function create_group(p_name text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  gid uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid()) then
    raise exception '프로필이 없습니다';
  end if;
  if (select count(*) from study_groups where owner_id = auth.uid()) >= 3 then
    raise exception '그룹은 3개까지 만들 수 있어요';
  end if;
  if (select count(*) from group_members where user_id = auth.uid()) >= 5 then
    raise exception '그룹은 5개까지 들어갈 수 있어요';
  end if;
  insert into study_groups (name, invite_code, owner_id) values (trim(p_name), new_group_code(), auth.uid()) returning id into gid;
  insert into group_members (group_id, user_id) values (gid, auth.uid());
  return gid;
end $$;

-- 코드로 들어가기 → 그룹 id. 코드가 틀리면 null (틀린 횟수를 남기려고 오류를 던지지 않는다)
create or replace function join_group(p_code text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  gid uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid()) then
    raise exception '프로필이 없습니다';
  end if;
  delete from security_attempts where at < now() - interval '1 day';
  if (select count(*) from security_attempts where kind = 'group' and subject = auth.uid()::text and at > now() - interval '15 minutes') >= 10 then
    raise exception '코드를 여러 번 틀렸어요. 15분 뒤에 다시 해 주세요';
  end if;
  select id into gid from study_groups where invite_code = code;
  if gid is null then
    insert into security_attempts (kind, subject) values ('group', auth.uid()::text);
    return null;
  end if;
  if exists (select 1 from group_members where group_id = gid and user_id = auth.uid()) then
    return gid;  -- 이미 들어가 있음
  end if;
  if (select count(*) from group_members where user_id = auth.uid()) >= 5 then
    raise exception '그룹은 5개까지 들어갈 수 있어요';
  end if;
  if (select count(*) from group_members where group_id = gid) >= 30 then
    raise exception '이 그룹은 꽉 찼어요 (30명)';
  end if;
  insert into group_members (group_id, user_id) values (gid, auth.uid());
  return gid;
end $$;

create or replace function leave_group(p_group uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  delete from group_members where group_id = p_group and user_id = auth.uid();
end $$;

create or replace function rename_group(p_group uuid, p_name text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform require_group_owner(p_group);
  update study_groups set name = trim(p_name) where id = p_group;
end $$;

-- 코드가 밖으로 퍼졌을 때 새 코드로 (예전 코드로는 못 들어온다)
create or replace function regenerate_group_code(p_group uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  code text;
begin
  perform require_group_owner(p_group);
  code := new_group_code();
  update study_groups set invite_code = code where id = p_group;
  return code;
end $$;

create or replace function kick_group_member(p_group uuid, p_nickname text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid;
begin
  perform require_group_owner(p_group);
  select p.id into uid from profiles p join group_members m on m.user_id = p.id and m.group_id = p_group
  where p.nickname = p_nickname;
  if uid is null then
    raise exception '그 멤버를 찾을 수 없어요';
  end if;
  if uid = auth.uid() then
    raise exception '나 자신은 내보낼 수 없어요. 그룹 나가기를 써 주세요';
  end if;
  delete from group_members where group_id = p_group and user_id = uid;
end $$;

create or replace function delete_group(p_group uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform require_group_owner(p_group);
  delete from study_groups where id = p_group;
end $$;

-- 그룹 안 순위 get_group_ranking도 파일 끝 '칭호 · 프로필 그림' 부분에 있다

revoke execute on function group_member_left() from public, anon, authenticated;
revoke execute on function new_group_code() from public, anon, authenticated;
revoke execute on function require_group_member(uuid) from public, anon, authenticated;
revoke execute on function require_group_owner(uuid) from public, anon, authenticated;
revoke execute on function my_groups() from public, anon;
revoke execute on function create_group(text) from public, anon;
revoke execute on function join_group(text) from public, anon;
revoke execute on function leave_group(uuid) from public, anon;
revoke execute on function rename_group(uuid, text) from public, anon;
revoke execute on function regenerate_group_code(uuid) from public, anon;
revoke execute on function kick_group_member(uuid, text) from public, anon;
revoke execute on function delete_group(uuid) from public, anon;
grant execute on function my_groups() to authenticated;
grant execute on function create_group(text) to authenticated;
grant execute on function join_group(text) to authenticated;
grant execute on function leave_group(uuid) to authenticated;
grant execute on function rename_group(uuid, text) to authenticated;
grant execute on function regenerate_group_code(uuid) to authenticated;
grant execute on function kick_group_member(uuid, text) to authenticated;
grant execute on function delete_group(uuid) to authenticated;

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 04-titles.sql — 칭호·프로필 그림/사진 규칙 (판정 값 title_stats와 순위 함수는 06)
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 01, 02, 03
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- ═════════════════════════ 칭호 · 프로필 그림 ═════════════════════════
-- 조건을 채우면 칭호를 얻고(영구 보관), 얻은 칭호 하나를 닉네임 옆에 단다. 판정은 전부 서버(check_titles)가 한다.
-- 공부 시간은 순위와 같은 기준: '기타' 제외, 한 기록 1초~4시간만. 날짜·요일·시각은 한국 시간, 기록은 "시작한 날"에 센다.
-- 칭호를 더하려면: title_defs에 한 줄(아래 insert)만 넣으면 된다. 새로운 종류의 조건이면 06-subjects.sql의 title_stats()에 값을 하나 더 계산한다.
-- (단어 퀴즈 점수를 서버에 저장하게 되면 title_stats()에 'quiz_…' 값을 더하고 칭호 줄을 추가하면 된다.)

-- 프로필 그림·사진. avatar = '그림:색'(예 'cat:s-math', 목록은 앱 lib/titles.ts) 또는 'photo:<내 user id>/<16자>.webp|jpg'(05-storage의 사진).
-- 사진·그림 규칙은 여기 한 곳에만 둔다 (다른 파일에서 이 제약을 다시 만들면, 사진을 올린 학생이 있을 때 다시 실행하다 오류가 난다)
alter table profiles add column if not exists avatar text;
alter table profiles add column if not exists avatar_at timestamptz;  -- 그림을 마지막으로 바꾼 시각 (관리자 사진 검토 순서)
alter table profiles drop constraint if exists profiles_avatar_check;
alter table profiles add constraint profiles_avatar_check check (
  avatar is null
  or avatar ~ '^[a-z0-9-]{1,20}:[a-z0-9-]{1,20}$'
  or avatar ~ '^photo:[0-9a-f-]{36}/[0-9a-f]{16}\.(webp|jpg)$'
);

create or replace function profiles_avatar_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.avatar is distinct from old.avatar then
    if new.avatar like 'photo:%' and split_part(substr(new.avatar, 7), '/', 1) <> new.id::text then
      raise exception '내 사진만 프로필로 쓸 수 있어요';
    end if;
    new.avatar_at := now();
  end if;
  return new;
end $$;
drop trigger if exists profiles_avatar_guard on profiles;
create trigger profiles_avatar_guard before update of avatar on profiles for each row execute function profiles_avatar_guard();

alter table profiles add column if not exists title_code text;

create table if not exists title_defs (
  code        text primary key check (code ~ '^[a-z0-9_]{2,40}$'),
  name        text not null,
  grade       text not null,  -- 등급 목록은 아래 title_defs_grade_check. hidden = 얻기 전엔 이름·조건 비공개
  category    text not null,
  description text not null,
  metric      text not null,   -- title_stats()가 돌려주는 값 이름
  goal        numeric not null,  -- metric이 이 값 이상이면 지급
  unit        text not null default 'flag' check (unit in ('flag', 'hour', 'day', 'count', 'level')),  -- 진행도 표시용 (hour는 초 단위로 저장, level은 과목 레벨)
  sort        int not null default 0,
  active      boolean not null default true
);
-- 관리자 화면(09-admin-titles.sql)용: custom = 관리자가 새로 만든 칭호(지울 수 있음), edited = 관리자가 고친 칭호
-- (고친 칭호는 이 파일을 다시 실행해도 아래 기본 목록으로 덮어쓰지 않는다)
alter table title_defs add column if not exists custom boolean not null default false;
alter table title_defs add column if not exists edited boolean not null default false;
-- 등급 (2026-11-22 사용자 요청: 초희귀·신화 추가): 일반 < 희귀 < 초희귀 < 영웅 < 신화 < 전설, 그리고 스페셜(특별한 칭호 — 칭호마다 디자인이 다름)·히든(숨겨진 칭호)
alter table title_defs drop constraint if exists title_defs_grade_check;
alter table title_defs add constraint title_defs_grade_check
  check (grade in ('common', 'rare', 'superrare', 'epic', 'mythic', 'legendary', 'special', 'hidden'));
-- 진행도 단위 (2026-11-22 과목 레벨 칭호용 'level' 추가)
alter table title_defs drop constraint if exists title_defs_unit_check;
alter table title_defs add constraint title_defs_unit_check check (unit in ('flag', 'hour', 'day', 'count', 'level'));
alter table title_defs enable row level security;
revoke all on title_defs from anon, authenticated;  -- 히든 칭호 이름이 새지 않게 직접 읽기 금지 (my_titles로만)

create table if not exists user_titles (
  user_id   uuid not null references profiles (id) on delete cascade,
  code      text not null references title_defs (code) on delete cascade,
  earned_at timestamptz not null default now(),
  seen      boolean not null default false,  -- 앱이 알림(토스트)을 띄웠는지
  primary key (user_id, code)
);
alter table user_titles enable row level security;  -- 정책 없음 + 권한 없음 = 학생이 직접 읽기·쓰기 불가. 함수로만
revoke all on user_titles from anon, authenticated;
-- 관리자가 회수한 칭호: 줄은 남겨 두어(revoked) 자동 판정이 다시 주지 않게 한다. 다시 주면 false로
alter table user_titles add column if not exists revoked boolean not null default false;

alter table profiles drop constraint if exists profiles_title_code_fkey;
alter table profiles add constraint profiles_title_code_fkey foreign key (title_code) references title_defs (code) on delete set null;

-- 학생이 프로필에서 직접 고칠 수 있는 열(열 권한)은 06-subjects.sql에서 정한다 (계열 열이 거기서 생기므로)

-- 등급 올리기 (2026-11-22, 한 번만): 일반 → 희귀, 희귀 → 초희귀. app_settings의 표시로 다시 실행해도 또 오르지 않게 한다
do $$
begin
  if not exists (select 1 from app_settings where key = 'title_grades_v2') then
    update title_defs set grade = case grade when 'rare' then 'superrare' else 'rare' end where grade in ('common', 'rare');
    insert into app_settings (key, value) values ('title_grades_v2', 'done');
  end if;
end $$;

-- 과목 칭호 (2026-11-22 사용자 요청으로 바꿈): 예전 과목 칭호(과목 누적 50시간) 6개를 지우고,
-- 과목 레벨(08의 레벨 식을 그 과목 만렙 시간에 적용 — 06의 subject_level()) 10·40·70·99에 주는 칭호 24개로.
--   10 「과목 뉴비」 희귀 · 40 「과목 중수」 초희귀 · 70 「과목 고수」 영웅 · 99 「과목 마스터」 신화
-- 과목 누적 1,000시간 전설 (과목마다 따로 디자인 — globals.css .tb-sig-*, components/TitleBadge.tsx SIGNATURE):
--   국어 문장가 · 영어 네이티브 · 수학 Q.E.D. · 사회 세계 시민 · 과학 유레카 · 역사 사관  (code sub1k_<과목>)
-- 과목 주간 전교 1위 스페셜 (2026-11-22 히든에서 옮김, 끝난 주, 그 과목 3시간 이상 + 그 과목 기록 학생 3명 이상, 06 title_stats의 wtop_*):
--   국어 장원 급제 · 영어 No.1 · 수학 최댓값 · 사회 지지율 1위 · 과학 1번 원소 · 역사 태조  (code top_<과목>)
-- 능화반 스페셜 (2026-11-22): 능화반(학교 특별반) · 대능인(한 번도 안 떨어짐) · 능화 추락자 — 조건 'manual', 관리자가 인증받고 직접 준다.
-- 예전 것을 얻은 학생의 기록·대표 칭호도 함께 사라진다(user_titles는 on delete cascade, 대표 칭호는 set null).
delete from title_defs where code in ('subj_kor', 'subj_eng', 'subj_math', 'subj_sci', 'subj_soc', 'subj_his');

insert into title_defs (code, name, grade, category, description, metric, goal, unit, sort) values
  ('first_page',    '첫 페이지',        'rare',    '누적 공부', '첫 공부 기록(1분 이상)을 남기기',                        'first_record',   1,       'flag',  10),
  ('study_10h',     '공부 입문자',      'rare',    '누적 공부', '누적 공부 10시간',                                      'total_sec',      36000,   'hour',  11),
  ('study_50h',     '반백 시간',        'superrare',      '누적 공부', '누적 공부 50시간',                                      'total_sec',      180000,  'hour',  12),
  ('study_100h',    '백 시간 클럽',     'epic',      '누적 공부', '누적 공부 100시간',                                     'total_sec',      360000,  'hour',  13),
  ('study_500h',    '서울대의 자질',    'legendary', '누적 공부', '누적 공부 500시간',                                     'total_sec',      1800000, 'hour',  14),
  ('day_3h',        '오늘도 열공',      'rare',    '하루 공부', '하루에 3시간 공부',                                     'max_day_sec',    10800,   'hour',  20),
  ('day_6h',        '하루를 바친 자',   'superrare',      '하루 공부', '하루에 6시간 공부',                                     'max_day_sec',    21600,   'hour',  21),
  ('day_10h',       '열 시간의 영웅',   'epic',      '하루 공부', '하루에 10시간 공부',                                    'max_day_sec',    36000,   'hour',  22),
  ('focus_2h',      '부동자세',         'superrare',      '집중',      '한 번에 2시간 이상, 앱을 한 번도 벗어나지 않고 공부',      'focus_2h',       1,       'flag',  30),
  ('streak_3',      '작심삼일 돌파',    'rare',    '연속 출석', '하루 30분 이상 공부한 날 3일 연속',                      'max_streak',     3,       'day',   40),
  ('streak_7',      '일주일 개근',      'superrare',      '연속 출석', '하루 30분 이상 공부한 날 7일 연속',                      'max_streak',     7,       'day',   41),
  ('streak_30',     '한 달의 끈기',     'epic',      '연속 출석', '하루 30분 이상 공부한 날 30일 연속',                     'max_streak',     30,      'day',   42),
  ('streak_100',    '백일의 기적',      'legendary', '연속 출석', '하루 30분 이상 공부한 날 100일 연속',                    'max_streak',     100,     'day',   43),
  ('slv_kor_10',    '국어 뉴비',  'rare',      '과목',      '국어 레벨 10',                        'lv_kor',       10,   'level', 50),
  ('slv_eng_10',    '영어 뉴비',  'rare',      '과목',      '영어 레벨 10',                        'lv_eng',       10,   'level', 51),
  ('slv_math_10',   '수학 뉴비',  'rare',      '과목',      '수학 레벨 10',                        'lv_math',      10,   'level', 52),
  ('slv_soc_10',    '사회 뉴비',  'rare',      '과목',      '사회 레벨 10',                        'lv_soc',       10,   'level', 53),
  ('slv_sci_10',    '과학 뉴비',  'rare',      '과목',      '과학 레벨 10',                        'lv_sci',       10,   'level', 54),
  ('slv_his_10',    '역사 뉴비',  'rare',      '과목',      '역사 레벨 10',                        'lv_his',       10,   'level', 55),
  ('slv_kor_40',    '국어 중수',  'superrare', '과목',      '국어 레벨 40',                        'lv_kor',       40,   'level', 56),
  ('slv_eng_40',    '영어 중수',  'superrare', '과목',      '영어 레벨 40',                        'lv_eng',       40,   'level', 57),
  ('slv_math_40',   '수학 중수',  'superrare', '과목',      '수학 레벨 40',                        'lv_math',      40,   'level', 58),
  ('slv_soc_40',    '사회 중수',  'superrare', '과목',      '사회 레벨 40',                        'lv_soc',       40,   'level', 59),
  ('slv_sci_40',    '과학 중수',  'superrare', '과목',      '과학 레벨 40',                        'lv_sci',       40,   'level', 60),
  ('slv_his_40',    '역사 중수',  'superrare', '과목',      '역사 레벨 40',                        'lv_his',       40,   'level', 61),
  ('slv_kor_70',    '국어 고수',  'epic',      '과목',      '국어 레벨 70',                        'lv_kor',       70,   'level', 62),
  ('slv_eng_70',    '영어 고수',  'epic',      '과목',      '영어 레벨 70',                        'lv_eng',       70,   'level', 63),
  ('slv_math_70',   '수학 고수',  'epic',      '과목',      '수학 레벨 70',                        'lv_math',      70,   'level', 64),
  ('slv_soc_70',    '사회 고수',  'epic',      '과목',      '사회 레벨 70',                        'lv_soc',       70,   'level', 65),
  ('slv_sci_70',    '과학 고수',  'epic',      '과목',      '과학 레벨 70',                        'lv_sci',       70,   'level', 66),
  ('slv_his_70',    '역사 고수',  'epic',      '과목',      '역사 레벨 70',                        'lv_his',       70,   'level', 67),
  ('slv_kor_99',    '국어 마스터', 'mythic',    '과목',      '국어 레벨 99 (만렙 · 국어 500시간)', 'lv_kor',       99,   'level', 68),
  ('slv_eng_99',    '영어 마스터', 'mythic',    '과목',      '영어 레벨 99 (만렙 · 영어 500시간)', 'lv_eng',       99,   'level', 69),
  ('slv_math_99',   '수학 마스터', 'mythic',    '과목',      '수학 레벨 99 (만렙 · 수학 500시간)', 'lv_math',      99,   'level', 70),
  ('slv_soc_99',    '사회 마스터', 'mythic',    '과목',      '사회 레벨 99 (만렙 · 사회 300시간)', 'lv_soc',       99,   'level', 71),
  ('slv_sci_99',    '과학 마스터', 'mythic',    '과목',      '과학 레벨 99 (만렙 · 과학 300시간)', 'lv_sci',       99,   'level', 72),
  ('slv_his_99',    '역사 마스터', 'mythic',    '과목',      '역사 레벨 99 (만렙 · 역사 150시간)', 'lv_his',       99,   'level', 73),
  ('sub1k_kor', '문장가', 'legendary', '과목', '국어 누적 1,000시간', 'sub_kor', 3600000, 'hour', 74),
  ('sub1k_eng', '네이티브', 'legendary', '과목', '영어 누적 1,000시간', 'sub_eng', 3600000, 'hour', 75),
  ('sub1k_math', 'Q.E.D.', 'legendary', '과목', '수학 누적 1,000시간', 'sub_math', 3600000, 'hour', 76),
  ('sub1k_soc', '세계 시민', 'legendary', '과목', '사회 누적 1,000시간', 'sub_soc', 3600000, 'hour', 77),
  ('sub1k_sci', '유레카', 'legendary', '과목', '과학 누적 1,000시간', 'sub_sci', 3600000, 'hour', 78),
  ('sub1k_his', '사관', 'legendary', '과목', '역사 누적 1,000시간', 'sub_his', 3600000, 'hour', 79),
  ('all_rounder',   '올라운더',         'superrare',      '골고루',    '하루에 서로 다른 5과목을 각각 20분 이상',                 'allround',       1,       'flag',  82),
  ('week_class',    '우리 반 에이스',   'superrare',      '주간 순위', '반 주간 1위 (그 주 5시간 이상, 반에 기록 있는 학생 3명 이상)',   'week_class_top',  1, 'flag', 83),
  ('week_grade',    '학년 1짱',         'epic',      '주간 순위', '학년 주간 1위 (그 주 5시간 이상, 학년에 기록 있는 학생 3명 이상)', 'week_grade_top',  1, 'flag', 84),
  ('week_school',   '대고 일품인',      'legendary', '주간 순위', '전교 주간 1위 (그 주 5시간 이상, 기록 있는 학생 3명 이상)',     'week_school_top', 1, 'flag', 85),
  ('nh_class',      '능화반',           'special',   '스페셜',    '능화반 학생 — 관리자에게 능화반을 인증하면 받아요 (문의함 → 칭호 인증)', 'manual', 1, 'flag', 86),
  ('nh_keep',       '대능인',           'special',   '스페셜',    '한 번도 능화반에서 떨어지지 않은 사람 — 관리자에게 인증하면 받아요',     'manual', 1, 'flag', 87),
  ('nh_fall',       '능화 추락자',      'special',   '스페셜',    '능화반에서 떨어져 본 사람 — 관리자에게 인증하면 받아요',                 'manual', 1, 'flag', 88),
  ('planner_100',   '계획의 달인',      'epic',      '플래너·야자', '플래너 과제 누적 100개 완료',                          'tasks_done',     100,     'count', 80),
  ('yaja_king',     '야자의 왕',        'epic',      '플래너·야자', '평일 18시~22시에 2시간 이상 공부한 날 누적 20일',        'yaja_days',      20,      'day',   81),
  ('reset_hunter',  '리셋 사냥꾼',      'hidden',    '히든',      '순위가 초기화되는 월요일 0시~0시 5분에 공부 시작',          'reset_hunter',   1,       'flag',  90),
  ('on_the_hour',   '정각 장인',        'hidden',    '히든',      '한 번의 기록이 정확히 1시간',                            'hour_exact',     1,       'flag',  91),
  ('three_minutes', '작심삼분',         'hidden',    '히든',      '1분 이상 3분 미만으로 끝난 기록 10번',                    'short_count',    10,      'count', 92),
  ('christmas',     '메리 스터디마스',  'hidden',    '히든',      '12월 25일에 3시간 이상 공부',                            'xmas',           1,       'flag',  93),
  ('new_year',      '새해 첫 공부',     'hidden',    '히든',      '1월 1일 0시대에 공부 중',                                'newyear',        1,       'flag',  94),
  ('bug_hunter',    '오류를 찾는 자',   'hidden',    '히든',      '오류 신고 문의에 관리자가 답변함',                        'bug_finder',     1,       'flag',  95),
  ('top_kor', '장원 급제', 'special', '스페셜', '국어 주간 전교 1위 (그 주 국어 3시간 이상, 국어 기록 있는 학생 3명 이상)', 'wtop_kor', 1, 'flag', 96),
  ('top_eng', 'No.1', 'special', '스페셜', '영어 주간 전교 1위 (그 주 영어 3시간 이상, 영어 기록 있는 학생 3명 이상)', 'wtop_eng', 1, 'flag', 97),
  ('top_math', '최댓값', 'special', '스페셜', '수학 주간 전교 1위 (그 주 수학 3시간 이상, 수학 기록 있는 학생 3명 이상)', 'wtop_math', 1, 'flag', 98),
  ('top_soc', '지지율 1위', 'special', '스페셜', '사회 주간 전교 1위 (그 주 사회 3시간 이상, 사회 기록 있는 학생 3명 이상)', 'wtop_soc', 1, 'flag', 99),
  ('top_sci', '1번 원소', 'special', '스페셜', '과학 주간 전교 1위 (그 주 과학 3시간 이상, 과학 기록 있는 학생 3명 이상)', 'wtop_sci', 1, 'flag', 100),
  ('top_his', '태조', 'special', '스페셜', '역사 주간 전교 1위 (그 주 역사 3시간 이상, 역사 기록 있는 학생 3명 이상)', 'wtop_his', 1, 'flag', 101)
on conflict (code) do update set
  name = excluded.name, grade = excluded.grade, category = excluded.category, description = excluded.description,
  metric = excluded.metric, goal = excluded.goal, unit = excluded.unit, sort = excluded.sort
where not title_defs.edited;

-- 칭호 판정용 값 title_stats()는 06-subjects.sql에 있다 (과목·인강 규칙을 쓰므로)

-- 판정 + 새로 얻은 칭호 알려 주기. 여러 번 불러도 같은 칭호는 한 번만 생긴다 (primary key + on conflict).
-- 돌려주는 것 = 아직 알림을 안 띄운 칭호들 (부르면 '봤음'으로 바뀐다). 앱 열기·공부 끝·과제 완료·내정보 열기에서 부른다.
create or replace function check_titles()
returns table (code text, name text, grade text)
language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  stats jsonb;
begin
  if uid is null or not exists (select 1 from profiles where id = uid) then
    return;
  end if;
  stats := title_stats(uid);
  insert into user_titles (user_id, code)
  select uid, t.code from title_defs t
  where t.active and coalesce((stats ->> t.metric)::numeric, 0) >= t.goal
  on conflict do nothing;

  return query
    with fresh as (
      update user_titles u set seen = true
      where u.user_id = uid and not u.seen and not u.revoked
      returning u.code, u.earned_at
    )
    select t.code, t.name, t.grade from fresh f join title_defs t on t.code = f.code order by t.sort;
end $$;

-- 칭호 목록 (내 것). 못 얻은 히든 칭호는 이름·조건을 '???'로 가린다. progress·goal은 진행도 표시용 (hour는 초)
create or replace function my_titles()
returns table (code text, name text, grade text, category text, description text, unit text, goal numeric, progress numeric, earned_at timestamptz, equipped boolean, sort int)
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  stats jsonb;
  eq text;
begin
  if uid is null or not exists (select 1 from profiles where id = uid) then
    return;
  end if;
  stats := title_stats(uid);
  select p.title_code into eq from profiles p where p.id = uid;
  return query
    select t.code,
           case when t.grade = 'hidden' and u.code is null then '???' else t.name end,
           t.grade,
           t.category,
           case when t.grade = 'hidden' and u.code is null then '???' else t.description end,
           t.unit,
           case when t.grade = 'hidden' and u.code is null then null else t.goal end,
           case when t.grade = 'hidden' and u.code is null then null
                else least(coalesce((stats ->> t.metric)::numeric, 0), t.goal) end,
           u.earned_at,
           t.code = eq,
           t.sort
    from title_defs t
    left join user_titles u on u.code = t.code and u.user_id = uid and not u.revoked
    where t.active
    order by t.sort;
end $$;

-- 대표 칭호 달기 (null이면 떼기). 얻은 칭호만
create or replace function set_title(p_code text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if p_code is not null and not exists (select 1 from user_titles where user_id = auth.uid() and code = p_code and not revoked) then
    raise exception '아직 얻지 못한 칭호예요';
  end if;
  update profiles set title_code = p_code where id = auth.uid();
end $$;

-- 순위 get_ranking·get_group_ranking은 06-subjects.sql에 있다 (과목·인강 규칙을 쓰므로)

revoke execute on function profiles_avatar_guard() from public, anon, authenticated;
revoke execute on function check_titles() from public, anon;
revoke execute on function my_titles() from public, anon;
revoke execute on function set_title(text) from public, anon;
grant execute on function check_titles() to authenticated;
grant execute on function my_titles() to authenticated;
grant execute on function set_title(text) to authenticated;

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 05-storage.sql — 사진 프로필·프린트 아카이브 (Supabase Storage)·관리자 사진 검토/계정 삭제
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 01~04
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- ═════════════════════════ 사진 프로필 · 프린트 아카이브 (Supabase Storage) ═════════════════════════
-- 파일은 Supabase Storage 버킷 두 개에 둔다.
--   avatars (공개): 학생 프로필 사진. 경로 = '<내 user id>/<무작위 16자>.webp|jpg'. 앱이 320px로 줄이고 사진 정보(위치 등)를 지운 뒤 올린다.
--   prints  (비공개): 관리자가 올리는 수행평가 자료·학습지. 가입한 학생만 열 수 있고(서명된 주소), 올리기·지우기는 관리자만.
-- 부적절한 사진은 관리자가 내리거나(admin_remove_avatar) 계정을 지운다(admin_delete_user).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 307200, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prints', 'prints', false, 52428800, null)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- inquiry (비공개, 2026-11-22): 문의 첨부 사진. 앱이 긴 쪽 1600px로 줄이고 사진 정보를 지운 뒤 올린다. 1장 3MB까지
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('inquiry', 'inquiry', false, 3145728, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- inquiry: 내 폴더에만 올리고, 내 것과(관리자는 모두) 보고 지운다
drop policy if exists "문의 사진 올리기" on storage.objects;
create policy "문의 사진 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'inquiry' and (storage.foldername(name))[1] = auth.uid()::text
              and storage.extension(name) in ('webp', 'jpg')
              and exists (select 1 from public.profiles where id = auth.uid()));
drop policy if exists "문의 사진 보기" on storage.objects;
create policy "문의 사진 보기" on storage.objects for select to authenticated
  using (bucket_id = 'inquiry' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "문의 사진 지우기" on storage.objects;
create policy "문의 사진 지우기" on storage.objects for delete to authenticated
  using (bucket_id = 'inquiry' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- avatars: 내 폴더에만 올리고 지운다. 관리자는 아무 사진이나 지울 수 있다. (공개 주소로 보기는 정책 없이 된다)
drop policy if exists "프로필 사진 올리기" on storage.objects;
create policy "프로필 사진 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
              and storage.extension(name) in ('webp', 'jpg')
              and exists (select 1 from public.profiles where id = auth.uid()));
drop policy if exists "프로필 사진 목록" on storage.objects;
create policy "프로필 사진 목록" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "프로필 사진 지우기" on storage.objects;
create policy "프로필 사진 지우기" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- prints: 프로필이 있는(초대코드로 가입한) 학생만 열기, 관리자만 올리기·지우기
drop policy if exists "프린트 보기" on storage.objects;
create policy "프린트 보기" on storage.objects for select to authenticated
  using (bucket_id = 'prints' and exists (select 1 from public.profiles where id = auth.uid()));
drop policy if exists "프린트 올리기" on storage.objects;
create policy "프린트 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'prints' and public.is_admin());
drop policy if exists "프린트 지우기" on storage.objects;
create policy "프린트 지우기" on storage.objects for delete to authenticated
  using (bucket_id = 'prints' and public.is_admin());

-- 관리자: 사진 프로필 목록 (최근에 바꾼 순)
create or replace function admin_list_photos()
returns table (nickname text, grade int, class_no int, avatar text, avatar_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception '관리자만 볼 수 있어요';
  end if;
  return query
    select p.nickname, p.grade, p.class_no, p.avatar, p.avatar_at
    from profiles p where p.avatar like 'photo:%'
    order by p.avatar_at desc nulls last
    limit 300;
end $$;

-- 관리자: 사진 내리기 → 내린 사진 경로를 돌려준다 (앱이 저장소에서 파일도 지운다)
create or replace function admin_remove_avatar(p_nickname text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  old text;
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요';
  end if;
  select avatar into old from profiles where nickname = p_nickname;
  if not found then
    raise exception '그 닉네임의 학생이 없어요';
  end if;
  update profiles set avatar = null where nickname = p_nickname;
  return case when old like 'photo:%' then substr(old, 7) else null end;
end $$;

-- 관리자: 계정 삭제 (부적절한 사진 등). 관리자 계정은 지울 수 없다. 공부 기록·칭호 등 모두 함께 삭제
create or replace function admin_delete_user(p_nickname text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid;
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요';
  end if;
  select id into uid from profiles where nickname = p_nickname;
  if uid is null then
    raise exception '그 닉네임의 학생이 없어요';
  end if;
  if exists (select 1 from admins where user_id = uid) then
    raise exception '관리자 계정은 여기서 지울 수 없어요';
  end if;
  delete from auth.users where id = uid;
end $$;

-- ───────────────────────── 프린트 아카이브 ─────────────────────────
create table if not exists prints (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(trim(title)) between 1 and 80),
  category   text not null default '학습지' check (category in ('수행평가', '학습지', '시험 대비', '기타')),
  subject    text check (subject in ('국어', '영어', '수학', '과학', '사회', '한국사', '기타')),  -- null = 공통
  grade      int check (grade between 1 and 3),                                                   -- null = 전 학년
  memo       text check (char_length(memo) <= 300),
  file_path  text not null unique check (file_path ~ '^[0-9a-f-]{36}\.[a-z0-9]{1,5}$'),            -- prints 버킷 안 경로
  file_name  text not null check (char_length(file_name) between 1 and 200),                      -- 내려받을 때 이름
  file_size  bigint not null default 0 check (file_size >= 0),
  mime       text,
  created_by uuid default auth.uid() references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists prints_created_idx on prints (created_at desc);
alter table prints enable row level security;
revoke all on prints from anon;
drop policy if exists "프린트 목록" on prints;
create policy "프린트 목록" on prints for select to authenticated
  using (exists (select 1 from profiles where id = auth.uid()));
drop policy if exists "프린트 추가" on prints;
create policy "프린트 추가" on prints for insert to authenticated with check (is_admin());
drop policy if exists "프린트 수정" on prints;
create policy "프린트 수정" on prints for update to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "프린트 삭제" on prints;
create policy "프린트 삭제" on prints for delete to authenticated using (is_admin());

revoke execute on function admin_list_photos() from public, anon;
revoke execute on function admin_remove_avatar(text) from public, anon;
revoke execute on function admin_delete_user(text) from public, anon;
grant execute on function admin_list_photos() to authenticated;
grant execute on function admin_remove_avatar(text) to authenticated;
grant execute on function admin_delete_user(text) to authenticated;

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 06-subjects.sql — 계열(문과/이과)·과목 목록(국영수사과역+기타)·세부 항목·인강, 그리고 이 규칙을 쓰는 함수
-- │                   (start_session, title_stats, get_ranking, get_group_ranking)
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 01~05
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- 계열·과목·세부 항목·인강 (2026-11-06)
-- 과목: 국어·영어·수학·사회·과학·역사 (순위에 들어감) + 기타 (나만 보는 기록). 예전 '한국사'는 '역사'로 바꾸고,
--       예전 '인강' 과목은 없앴다 → 이제 인강은 각 과목 기록에 붙는 표시(lecture)다.
-- 세부 항목(detail): 미적분Ⅰ·통합과학1 같은 과목 안의 갈래. 고를 수 있는 목록은 계열(문과/이과)에 따라 앱(lib/subjects.ts)이 정하고,
--       DB는 길이만 검사한다. 순위는 과목까지만 나눈다.
-- 인강(lecture): TIMETABLE에는 보이지만 공부 합계·순위·칭호·16시간 상한·"공부 중" 표시에서는 빠진다 (기타와 같은 취급).
-- 과목 목록 제약은 이 파일에만 둔다. 과목을 바꾸면 여기와 lib/subjects.ts를 같이 고친다.

-- ───────────────────────── 계열 ─────────────────────────
alter table profiles add column if not exists track text;
alter table profiles drop constraint if exists profiles_track_check;
alter table profiles add constraint profiles_track_check check (track is null or track in ('문과', '이과'));

-- 학생이 프로필에서 직접 고칠 수 있는 열은 닉네임·학년·반·그림·계열뿐. 대표 칭호는 set_title()로만 (얻은 칭호인지 확인)
revoke update on profiles from authenticated;
grant update (nickname, grade, class_no, avatar, track) on profiles to authenticated;

-- ───────────────────────── 세부 항목·인강 열 ─────────────────────────
alter table sessions add column if not exists detail text;
alter table sessions add column if not exists lecture boolean not null default false;
alter table tasks add column if not exists detail text;
alter table tasks add column if not exists lecture boolean not null default false;
alter table sessions drop constraint if exists sessions_detail_check;
alter table sessions add constraint sessions_detail_check check (detail is null or char_length(detail) between 1 and 20);
alter table tasks drop constraint if exists tasks_detail_check;
alter table tasks add constraint tasks_detail_check check (detail is null or char_length(detail) between 1 and 20);
-- 기타에는 인강 표시를 붙이지 않는다
alter table sessions drop constraint if exists sessions_lecture_check;
alter table sessions add constraint sessions_lecture_check check (not (lecture and subject = '기타'));
alter table tasks drop constraint if exists tasks_lecture_check;
alter table tasks add constraint tasks_lecture_check check (not (lecture and subject = '기타'));
-- 직접 입력한 기록 (2026-11-22, 대전고는 전자기기 금지라 공부한 시간을 나중에 "몇 시 몇 분~몇 시 몇 분"으로 넣는다 — 11-manual.sql).
-- 순위·레벨·칭호 합계에는 들어가지만, 앱을 켜 둬야 의미가 있는 칭호(집중·정각·리셋·작심삼분·새해)와 통계의 집중도에서는 뺀다
alter table sessions add column if not exists manual boolean not null default false;

-- ───────────────────────── 과목 목록 (예전 기록도 새 목록으로) ─────────────────────────
alter table sessions drop constraint if exists sessions_subject_check;
alter table tasks drop constraint if exists tasks_subject_check;
alter table routines drop constraint if exists routines_subject_check;
alter table prints drop constraint if exists prints_subject_check;

-- 예전 '한국사' → 과목 '역사' + 세부 항목 '한국사'
update sessions set subject = '역사', detail = coalesce(detail, '한국사') where subject = '한국사';
update tasks set subject = '역사', detail = coalesce(detail, '한국사') where subject = '한국사';
update routines set subject = '역사' where subject = '한국사';
update prints set subject = '역사' where subject = '한국사';
-- 예전 '인강' 과목: 어느 과목인지 알 수 없어서 기록은 '기타'(이름 '인강')로, 과제·루틴은 과목 없음으로 옮긴다
update sessions set subject = '기타', label = coalesce(label, '인강') where subject = '인강';
update tasks set subject = null where subject = '인강';
update routines set subject = null where subject = '인강';

alter table sessions add constraint sessions_subject_check check (subject in ('국어', '영어', '수학', '사회', '과학', '역사', '기타'));
alter table tasks add constraint tasks_subject_check check (subject in ('국어', '영어', '수학', '사회', '과학', '역사', '기타'));
alter table routines add constraint routines_subject_check check (subject in ('국어', '영어', '수학', '사회', '과학', '역사', '기타'));
alter table prints add constraint prints_subject_check check (subject in ('국어', '영어', '수학', '사회', '과학', '역사', '기타'));

update title_defs set description = '역사 누적 50시간' where code = 'subj_his';

-- ───────────────────────── 공부 시작 ─────────────────────────
-- 서버가 started_at을 찍는다. 켜져 있던 세션은 지금 시각으로 끝낸다.
-- p_task_id: 플래너 과제와 연결 (내 과제만) / p_detail: 세부 항목 / p_lecture: 인강
drop function if exists start_session(text);        -- 예전(과목만 받던) 버전
drop function if exists start_session(text, uuid);  -- 예전(세부 항목 없던) 버전
create or replace function start_session(p_subject text, p_task_id uuid default null, p_detail text default null, p_lecture boolean default false)
returns sessions
language plpgsql security definer set search_path = public as $$
declare
  r sessions;
  today_sec int;
begin
  if not exists (select 1 from profiles where id = auth.uid()) then
    raise exception '프로필이 없습니다';
  end if;
  if p_task_id is not null and not exists (select 1 from tasks where id = p_task_id and user_id = auth.uid()) then
    raise exception '과제를 찾을 수 없습니다';
  end if;

  update sessions set ended_at = now() where user_id = auth.uid() and ended_at is null;

  -- 하루 16시간 상한은 공부 합계(기타·인강 제외)로 센다
  select coalesce(sum(duration), 0) into today_sec
  from sessions
  where user_id = auth.uid() and started_at >= kst_day_start() and duration between 1 and 14400 and subject <> '기타' and not lecture;
  if today_sec >= 16 * 3600 then
    raise exception '오늘은 16시간을 넘게 공부해서 더 기록할 수 없습니다';
  end if;

  insert into sessions (user_id, subject, task_id, detail, lecture)
  values (auth.uid(), p_subject, p_task_id, nullif(trim(p_detail), ''), coalesce(p_lecture, false) and p_subject <> '기타')
  returning * into r;
  return r;
end $$;

-- 과목별 만렙 시간(초). 순위에 들어가는 6과목만 — 레벨(08)과 과목 레벨 칭호가 함께 쓴다 (2026-11-22 08에서 옮겨 옴)
create or replace function level_subject_cap(p_subject text) returns int
language sql immutable set search_path = public as $$
  select case p_subject
    when '국어' then 500 * 3600 when '영어' then 500 * 3600 when '수학' then 500 * 3600
    when '사회' then 300 * 3600 when '과학' then 300 * 3600
    when '역사' then 150 * 3600
    else 0 end
$$;
revoke execute on function level_subject_cap(text) from public, anon;
grant execute on function level_subject_cap(text) to authenticated;

-- 과목 레벨 1~99 = 1 + floor(98 × √(그 과목 시간 / 그 과목 만렙 시간)). 앱 lib/levels.ts의 subjectLevel()과 같게
create or replace function subject_level(p_sec numeric, p_subject text) returns int
language sql immutable set search_path = public as $$
  select case when level_subject_cap(p_subject) <= 0 then 1
              else least(99, 1 + floor(98 * sqrt(least(greatest(coalesce(p_sec, 0), 0), level_subject_cap(p_subject)) / level_subject_cap(p_subject)::numeric))::int)
         end
$$;
revoke execute on function subject_level(numeric, text) from public, anon;
grant execute on function subject_level(numeric, text) to authenticated;

-- 한 학생의 칭호 판정용 값들 (앱에서 직접 못 부름). 값은 모두 숫자, 예/아니오는 1/0
create or replace function title_stats(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
begin
  with
  -- 순위와 같은 기준의 공부 기록 (기타·인강 제외, 1초~4시간). ls/le = 한국 시각
  v as (
    select s.subject, s.duration, s.away_count, s.manual,
           s.started_at at time zone 'Asia/Seoul' as ls,
           s.ended_at at time zone 'Asia/Seoul' as le
    from sessions s
    where s.user_id = p_user and s.subject <> '기타' and not s.lecture and s.duration between 1 and 14400
  ),
  -- 히든 조건용: 진행 중인 기록도 포함 (기타·인강 제외, 4시간 넘게 켜 둔 것은 제외)
  a as (
    select s.duration, s.manual,
           s.started_at at time zone 'Asia/Seoul' as ls,
           coalesce(s.ended_at, now()) at time zone 'Asia/Seoul' as le
    from sessions s
    where s.user_id = p_user and s.subject <> '기타' and not s.lecture
      and (s.duration between 0 and 14400 or (s.ended_at is null and s.started_at > now() - interval '4 hours'))
  ),
  -- 과목 레벨용 (2026-12-06): 경험치 기준이라 인강도 센다 (08 level_xp_of·subject_level_of와 같게)
  lvs as (
    select s.subject, sum(s.duration) as sec from sessions s
    where s.user_id = p_user and s.subject <> '기타' and s.duration between 1 and 14400
    group by 1
  ),
  d as (select ls::date as day, sum(duration) as sec from v group by 1),
  ds as (select ls::date as day, subject, sum(duration) as sec from v group by 1, 2),
  st as (
    select day - (row_number() over (order by day))::int as grp from d where sec >= 1800
  ),
  -- 평일 18~22시에 들어간 공부 시간 (기록이 시작된 날의 18~22시와 겹치는 만큼)
  yj as (
    select ls::date as day,
           sum(greatest(0, extract(epoch from (least(le, ls::date + time '22:00') - greatest(ls, ls::date + time '18:00'))))) as sec
    from v
    where extract(isodow from ls) between 1 and 5
    group by 1
  ),
  -- 지난 모든 주(이번 주 제외)의 학생별 합계 — 주간 순위 칭호는 끝난 주만 본다
  wk as (
    select s.user_id, date_trunc('week', s.started_at at time zone 'Asia/Seoul') as w, sum(s.duration) as t
    from sessions s
    where s.subject <> '기타' and not s.lecture and s.duration between 1 and 14400 and s.started_at < kst_week_start()
    group by 1, 2
  ),
  wp as (select wk.w, wk.t, wk.user_id, p.grade, p.class_no from wk join profiles p on p.id = wk.user_id),
  mine as (select * from wp where user_id = p_user and t >= 18000),
  -- 지난 모든 주의 과목별 전교 1위 (히든 칭호 top_*): 그 주 그 과목 3시간 이상 + 그 과목 기록 학생 3명 이상, 공동 1위 포함
  wks as (
    select s.user_id, s.subject, date_trunc('week', s.started_at at time zone 'Asia/Seoul') as w, sum(s.duration) as t
    from sessions s
    where s.subject <> '기타' and not s.lecture and s.duration between 1 and 14400 and s.started_at < kst_week_start()
    group by 1, 2, 3
  ),
  topsub as (
    select distinct m.subject from wks m
    where m.user_id = p_user and m.t >= 10800
      and (select count(*) from wks x where x.w = m.w and x.subject = m.subject) >= 3
      and m.t >= (select max(x.t) from wks x where x.w = m.w and x.subject = m.subject)
  )
  select jsonb_build_object(
    'first_record',   (exists (select 1 from v where duration >= 60))::int,
    'total_sec',      coalesce((select sum(duration) from v), 0),
    'max_day_sec',    coalesce((select max(sec) from d), 0),
    'focus_2h',       (exists (select 1 from v where duration >= 7200 and away_count = 0 and not manual))::int,
    'max_streak',     coalesce((select max(c) from (select count(*) as c from st group by grp) x), 0),
    'sub_kor',        coalesce((select sum(duration) from v where subject = '국어'), 0),
    'sub_eng',        coalesce((select sum(duration) from v where subject = '영어'), 0),
    'sub_math',       coalesce((select sum(duration) from v where subject = '수학'), 0),
    'sub_sci',        coalesce((select sum(duration) from v where subject = '과학'), 0),
    'sub_soc',        coalesce((select sum(duration) from v where subject = '사회'), 0),
    'sub_his',        coalesce((select sum(duration) from v where subject = '역사'), 0),
    -- 과목 레벨 (과목 칭호용, 2026-11-22 · 인강 포함 2026-12-06)
    'lv_kor',         subject_level((select sec from lvs where subject = '국어'), '국어'),
    'lv_eng',         subject_level((select sec from lvs where subject = '영어'), '영어'),
    'lv_math',        subject_level((select sec from lvs where subject = '수학'), '수학'),
    'lv_soc',         subject_level((select sec from lvs where subject = '사회'), '사회'),
    'lv_sci',         subject_level((select sec from lvs where subject = '과학'), '과학'),
    'lv_his',         subject_level((select sec from lvs where subject = '역사'), '역사'),
    'wtop_kor',       (exists (select 1 from topsub where subject = '국어'))::int,
    'wtop_eng',       (exists (select 1 from topsub where subject = '영어'))::int,
    'wtop_math',      (exists (select 1 from topsub where subject = '수학'))::int,
    'wtop_soc',       (exists (select 1 from topsub where subject = '사회'))::int,
    'wtop_sci',       (exists (select 1 from topsub where subject = '과학'))::int,
    'wtop_his',       (exists (select 1 from topsub where subject = '역사'))::int,
    'allround',       (exists (select 1 from ds where sec >= 1200 group by day having count(*) >= 5))::int,
    'week_class_top', (exists (select 1 from mine m
                        where (select count(*) from wp x where x.w = m.w and x.grade = m.grade and x.class_no = m.class_no) >= 3
                          and m.t >= (select max(x.t) from wp x where x.w = m.w and x.grade = m.grade and x.class_no = m.class_no)))::int,
    'week_grade_top', (exists (select 1 from mine m
                        where (select count(*) from wp x where x.w = m.w and x.grade = m.grade) >= 3
                          and m.t >= (select max(x.t) from wp x where x.w = m.w and x.grade = m.grade)))::int,
    'week_school_top',(exists (select 1 from mine m
                        where (select count(*) from wp x where x.w = m.w) >= 3
                          and m.t >= (select max(x.t) from wp x where x.w = m.w)))::int,
    'tasks_done',     (select count(*) from tasks where user_id = p_user and done and not skipped),
    'yaja_days',      (select count(*) from yj where sec >= 7200),
    'reset_hunter',   (exists (select 1 from a where not manual and extract(isodow from ls) = 1 and ls::time < time '00:06'))::int,
    'hour_exact',     (exists (select 1 from v where not manual and duration between 3600 and 3604))::int,
    'short_count',    (select count(*) from a where not manual and duration >= 60 and duration < 180),
    'xmas',           (exists (select 1 from d where extract(month from day) = 12 and extract(day from day) = 25 and sec >= 10800))::int,
    'newyear',        (exists (select 1 from a where not manual and le > date_trunc('year', le) and ls < date_trunc('year', le) + interval '1 hour'))::int,
    'bug_finder',     (exists (select 1 from inquiries where user_id = p_user and category = '오류 신고' and reply is not null))::int
  ) into r;
  return r;
end $$;

-- 이번 주 순위. p_scope: 'school' | 'grade' | 'class', p_subject: null이면 전체 과목
-- 닉네임·학년·반·합계·공부 중 여부·프로필 그림·대표 칭호(이름·등급·code — code는 과목 전설 칭호 디자인용)만 내보낸다. 진행 중인 세션은 끝나야 합계에 들어간다.
drop function if exists get_ranking(text, text);  -- 돌려주는 열이 바뀌어서 지우고 다시 만든다
create function get_ranking(p_scope text default 'school', p_subject text default null)
returns table (rank bigint, nickname text, grade int, class_no int, total_sec bigint, studying boolean, is_me boolean,
               avatar text, title_name text, title_grade text, title_code text)
language sql stable security definer set search_path = public as $$
  with me as (
    select grade, class_no from profiles where id = auth.uid()
  ),
  totals as (
    select user_id, sum(duration)::bigint as total
    from sessions
    where started_at >= kst_week_start()
      and duration between 1 and 14400
      and subject <> '기타' and not lecture  -- 기타·인강은 순위에 안 들어간다
      and (p_subject is null or subject = p_subject)
    group by user_id
  ),
  live as (
    select distinct user_id from sessions
    where ended_at is null and started_at > now() - interval '4 hours' and subject <> '기타' and not lecture
  )
  select rank() over (order by coalesce(t.total, 0) desc) as rank,
         p.nickname, p.grade, p.class_no,
         coalesce(t.total, 0) as total_sec,
         l.user_id is not null as studying,
         p.id = auth.uid() as is_me,
         p.avatar, td.name, td.grade, td.code
  from profiles p
  cross join me
  left join totals t on t.user_id = p.id
  left join live l on l.user_id = p.id
  left join title_defs td on td.code = p.title_code
  where p_scope = 'school'
     or (p_scope = 'grade' and p.grade = me.grade)
     or (p_scope = 'class' and p.grade = me.grade and p.class_no = me.class_no)
  order by rank, p.nickname
$$;

-- 그룹 안 이번 주 순위 (그룹원만). 오늘 시간·공부 중 여부도 같이. 규칙은 get_ranking과 같다 (4시간 넘는 세션·기타·인강 제외)
drop function if exists get_group_ranking(uuid, text);
create function get_group_ranking(p_group uuid, p_subject text default null)
returns table (rank bigint, nickname text, grade int, class_no int, total_sec bigint, today_sec bigint, studying boolean, is_me boolean, is_owner boolean,
               avatar text, title_name text, title_grade text, title_code text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_group_member(p_group);
  return query
    with members as (
      select m.user_id from group_members m where m.group_id = p_group
    ),
    totals as (
      select s.user_id,
             sum(s.duration)::bigint as total,
             (sum(s.duration) filter (where s.started_at >= kst_day_start()))::bigint as today
      from sessions s
      where s.user_id in (select user_id from members)
        and s.started_at >= kst_week_start()
        and s.duration between 1 and 14400
        and s.subject <> '기타' and not s.lecture
        and (p_subject is null or s.subject = p_subject)
      group by s.user_id
    ),
    live as (
      select distinct s.user_id from sessions s
      where s.user_id in (select user_id from members)
        and s.ended_at is null and s.started_at > now() - interval '4 hours' and s.subject <> '기타' and not s.lecture
    )
    select rank() over (order by coalesce(t.total, 0) desc),
           p.nickname, p.grade, p.class_no,
           coalesce(t.total, 0), coalesce(t.today, 0),
           l.user_id is not null,
           p.id = auth.uid(),
           p.id = (select g.owner_id from study_groups g where g.id = p_group),
           p.avatar, td.name, td.grade, td.code
    from members mb
    join profiles p on p.id = mb.user_id
    left join totals t on t.user_id = p.id
    left join live l on l.user_id = p.id
    left join title_defs td on td.code = p.title_code
    order by 1, p.nickname;
end $$;

revoke execute on function start_session(text, uuid, text, boolean) from public, anon;
revoke execute on function title_stats(uuid) from public, anon, authenticated;
revoke execute on function get_ranking(text, text) from public, anon;
revoke execute on function get_group_ranking(uuid, text) from public, anon;
grant execute on function start_session(text, uuid, text, boolean) to authenticated;
grant execute on function get_ranking(text, text) to authenticated;
grant execute on function get_group_ranking(uuid, text) to authenticated;

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 07-words.sql — 워마(워드마스터 수능 2000) 암기 진도: 복습 상자 5단계 + DAY별 퀴즈 최고 점수
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 01 (profiles)
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- 단어 데이터(뜻·예문·관련어)는 DB에 넣지 않는다 — 앱의 public/wordmaster/*.json (모두에게 같은 읽기 전용 자료).
-- DB에는 학생마다 "어떤 단어를 몇 단계까지 외웠는지"만 둔다.
-- 단어 번호(word_id)는 1~2000이고 DAY 순서대로 40개씩이다 → DAY = (word_id - 1) / 40 + 1.
--
-- 복습 상자 (라이트너 방식, 2026-11-06)
--   상자 1~5: 1 → 내일, 2 → 3일 뒤, 3 → 7일 뒤, 4 → 16일 뒤, 5 → 35일 뒤에 다시 나온다. 6 = 외움(더 안 나옴).
--   처음 보는 단어: 알면(맞히면) 2단계, 모르면(틀리면) 1단계.
--   복습할 날이 된 단어: 맞히면 한 칸 위로(5단계에서 맞히면 외움), 틀리면 1단계로.
--   아직 날이 안 된 단어를 또 맞혀도 단계는 그대로(하루에 여러 번 눌러 올리는 것 막기), 틀리면 1단계로.
--   날짜는 한국 시간 기준이고, 단계·날짜 계산은 모두 서버가 한다(앱은 맞았는지만 보낸다).

-- ───────────────────────── 단어별 진도 ─────────────────────────
create table if not exists word_progress (
  user_id   uuid not null references profiles (id) on delete cascade,
  word_id   smallint not null check (word_id between 1 and 2000),
  box       smallint not null check (box between 1 and 6),
  due       date,                                   -- 다음 복습 날짜(한국 날짜). 외움(6)이면 null
  seen      int not null default 0,                 -- 답한 횟수
  wrong     int not null default 0,                 -- 틀린 횟수
  first_at  timestamptz not null default now(),
  last_at   timestamptz not null default now(),
  primary key (user_id, word_id),
  check ((box = 6) = (due is null))
);
create index if not exists word_progress_due_idx on word_progress (user_id, due);

alter table word_progress enable row level security;
revoke all on word_progress from anon, authenticated;
grant select on word_progress to authenticated;     -- 쓰기는 아래 함수로만
drop policy if exists "word_progress_select_own" on word_progress;
create policy "word_progress_select_own" on word_progress for select to authenticated using (user_id = auth.uid());

-- ───────────────────────── DAY별 퀴즈 최고 점수 ─────────────────────────
create table if not exists word_quiz_best (
  user_id  uuid not null references profiles (id) on delete cascade,
  day      smallint not null check (day between 1 and 50),
  mode     text not null check (mode in ('meaning', 'reverse', 'blank', 'relation')),
  correct  smallint not null check (correct >= 0),
  total    smallint not null check (total between 1 and 40 and correct <= total),
  at       timestamptz not null default now(),
  primary key (user_id, day, mode)
);

alter table word_quiz_best enable row level security;
revoke all on word_quiz_best from anon, authenticated;
grant select on word_quiz_best to authenticated;
drop policy if exists "word_quiz_best_select_own" on word_quiz_best;
create policy "word_quiz_best_select_own" on word_quiz_best for select to authenticated using (user_id = auth.uid());

-- ───────────────────────── 함수 ─────────────────────────

-- 상자 → 다음 복습까지 며칠
create or replace function wm_interval(p_box int) returns int
language sql immutable set search_path = public as $$
  select case p_box when 1 then 1 when 2 then 3 when 3 then 7 when 4 then 16 when 5 then 35 end
$$;

-- 답한 결과 기록: p_results = [{"id": 단어 번호, "ok": 맞았는지}, …] (한 번에 200개까지)
-- 바뀐 단어들의 (word_id, box, due)를 돌려준다.
create or replace function wm_record(p_results jsonb)
returns table (word_id smallint, box smallint, due date)
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_item  jsonb;
  v_id    int;
  v_ok    boolean;
  v_row   word_progress%rowtype;
  v_box   int;
begin
  if v_uid is null or not exists (select 1 from profiles where id = v_uid) then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) > 200 then
    raise exception '한 번에 200개까지 기록할 수 있어요' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_results) loop
    v_id := (v_item ->> 'id')::int;
    v_ok := coalesce((v_item ->> 'ok')::boolean, false);
    if v_id is null or v_id < 1 or v_id > 2000 then
      continue;
    end if;

    select * into v_row from word_progress wp where wp.user_id = v_uid and wp.word_id = v_id for update;
    if not found then
      v_box := case when v_ok then 2 else 1 end;
      insert into word_progress (user_id, word_id, box, due, seen, wrong)
      values (v_uid, v_id, v_box, v_today + wm_interval(v_box), 1, case when v_ok then 0 else 1 end);
    else
      if not v_ok then
        v_box := 1;
      elsif v_row.box < 6 and v_row.due <= v_today then
        v_box := v_row.box + 1;               -- 복습할 날이 된 단어를 맞힘 → 한 칸 위로
      else
        v_box := v_row.box;                   -- 날이 안 됐거나 이미 외운 단어 → 그대로
      end if;
      update word_progress wp set
        box   = v_box,
        due   = case when v_box = 6 then null
                     when v_box = v_row.box and v_ok then v_row.due
                     else v_today + wm_interval(v_box) end,
        seen  = wp.seen + 1,
        wrong = wp.wrong + case when v_ok then 0 else 1 end,
        last_at = now()
      where wp.user_id = v_uid and wp.word_id = v_id;
    end if;
  end loop;

  return query
    select wp.word_id, wp.box, wp.due from word_progress wp
    where wp.user_id = v_uid
      and wp.word_id in (select (e ->> 'id')::int from jsonb_array_elements(p_results) e where (e ->> 'id') ~ '^\d{1,4}$');
end;
$$;

-- 이 기기에만 저장돼 있던 진도(07을 실행하기 전에 쓴 것)를 계정으로 옮긴다. 이미 있는 단어는 건드리지 않는다.
-- p_rows = [{"id", "box", "due": "YYYY-MM-DD"|null, "seen", "wrong"}, …] (2000개까지)
create or replace function wm_import(p_rows jsonb)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_count int;
begin
  if v_uid is null or not exists (select 1 from profiles where id = v_uid) then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception '옮길 수 있는 단어는 2000개까지예요' using errcode = '22023';
  end if;

  with src as (
    select (e ->> 'id')::int as id,
           (e ->> 'box')::int as box,
           nullif(e ->> 'due', '')::date as due,
           least(greatest(coalesce((e ->> 'seen')::int, 1), 1), 10000) as seen,
           least(greatest(coalesce((e ->> 'wrong')::int, 0), 0), 10000) as wrong
    from jsonb_array_elements(p_rows) e
    where (e ->> 'id') ~ '^\d{1,4}$' and (e ->> 'box') ~ '^[1-6]$'
      and coalesce(e ->> 'due', '') ~ '^(\d{4}-\d{2}-\d{2})?$'
  ), ok as (
    -- 날짜는 오늘 기준 1년 전 ~ 35일 뒤만 받는다 (외움은 날짜 없음)
    select distinct on (id) * from src
    where id between 1 and 2000
      and ((box = 6 and due is null) or (box < 6 and due between v_today - 365 and v_today + 35))
    order by id
  )
  insert into word_progress (user_id, word_id, box, due, seen, wrong)
  select v_uid, id, box, due, seen, least(wrong, seen) from ok
  on conflict (user_id, word_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- DAY 하나(또는 null이면 전부)의 진도를 지우고 처음부터 다시
create or replace function wm_reset(p_day int)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  delete from word_progress wp
  where wp.user_id = v_uid and (p_day is null or (wp.word_id - 1) / 40 + 1 = p_day);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 퀴즈 결과 저장: 그 DAY·방식의 최고 점수(맞힌 비율, 같으면 문제 수가 많은 쪽)만 남긴다. 저장된 최고 점수를 돌려준다.
create or replace function wm_save_quiz(p_day int, p_mode text, p_correct int, p_total int)
returns table (correct smallint, total smallint)
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from profiles where id = v_uid) then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if p_day not between 1 and 50 or p_mode not in ('meaning', 'reverse', 'blank', 'relation')
     or p_total not between 1 and 40 or p_correct not between 0 and p_total then
    raise exception '잘못된 퀴즈 결과예요' using errcode = '22023';
  end if;

  insert into word_quiz_best as b (user_id, day, mode, correct, total)
  values (v_uid, p_day, p_mode, p_correct, p_total)
  on conflict (user_id, day, mode) do update set correct = excluded.correct, total = excluded.total, at = now()
  where excluded.correct::numeric / excluded.total > b.correct::numeric / b.total
     or (excluded.correct::numeric / excluded.total = b.correct::numeric / b.total and excluded.total > b.total);

  return query select b.correct, b.total from word_quiz_best b where b.user_id = v_uid and b.day = p_day and b.mode = p_mode;
end;
$$;

revoke execute on function wm_interval(int) from public, anon;
revoke execute on function wm_record(jsonb) from public, anon;
revoke execute on function wm_import(jsonb) from public, anon;
revoke execute on function wm_reset(int) from public, anon;
revoke execute on function wm_save_quiz(int, text, int, int) from public, anon;
grant execute on function wm_interval(int) to authenticated;
grant execute on function wm_record(jsonb) to authenticated;
grant execute on function wm_import(jsonb) to authenticated;
grant execute on function wm_reset(int) to authenticated;
grant execute on function wm_save_quiz(int, text, int, int) to authenticated;

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 08-levels.sql — 레벨(1~99)·닉네임 테두리
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 01, 06 (sessions.lecture·과목 이름 '역사', level_subject_cap())
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- 레벨 (2026-11-09)
--   경험치 = 과목별 공부 시간의 합. 단, 과목마다 만렙에 필요한 시간까지만 센다:
--     국어·영어·수학 각 500시간, 사회·과학(탐구) 각 300시간, 역사 150시간 → 합계 2,250시간 = 만렙(99)
--   공부 시간 기준: 끝난 기록, 기타 제외, 한 기록 1초~4시간. **인강은 경험치에 들어간다**(2026-12-06, 사용자: "인강은 랭킹·순공 시간에는
--   안 들어가지만 레벨업에는 포함") — 그래서 과목 레벨(테두리·한정 프로필·테마·과목 칭호)도 인강을 센다. 순위·순공·16시간 상한은 그대로 인강 제외.
--   레벨 = 1 + floor(98 × √(경험치 / 2,250시간)) — 처음엔 빨리 오르고 갈수록 느려진다 (레벨 2는 약 14분, 10은 약 19시간).
--   앱(lib/levels.ts)도 같은 식으로 계산한다. 바꾸면 둘 다 고친다.
-- 보상 (사용자가 정한 표, 2026-11-11 · 캐릭터는 2026-11-12에 뺌): 20·50·90 칭호 · 30 프로필 사진 · 60 테마 · 80 닉네임 테두리
--   (칭호·프로필 사진·테마는 아직 준비 중)
-- 닉네임 테두리 (디스코드 이름표 같은 것): 전체 레벨 10·20·…·90·99에 하나씩 열린다(2026-11-22). name_frame_min_level()과 lib/levels.ts의 NAME_FRAMES를 같게.
-- 과목 테두리·한정 프로필(과목 레벨 보상)은 아래 '과목 보상' — name_frame_allowed(), profiles_avatar_reward_guard().

-- ───────────────────────── 닉네임 테두리 열 ─────────────────────────
alter table profiles add column if not exists name_frame text;
alter table profiles drop constraint if exists profiles_name_frame_check;
alter table profiles add constraint profiles_name_frame_check check (name_frame is null or name_frame ~ '^[a-z0-9-]{1,32}$');
-- 직접 수정 권한은 06의 열 권한(nickname·grade·class_no·avatar·track)에 없으므로 set_name_frame()으로만 바뀐다.

-- ───────────────────────── 캐릭터 (2026-11-11에 넣었다가 2026-11-12 사용자 요청으로 뺌) ─────────────────────────
-- 이 조각을 그 사이에 실행했다면 남은 것을 지운다 (처음 실행이면 아무 일도 안 함)
drop function if exists set_character(text);
drop function if exists character_allowed(int, text);
alter table profiles drop constraint if exists profiles_character_check;
alter table profiles drop column if exists character_skin;

-- ───────────────────────── 계산 ─────────────────────────

-- 과목별 만렙 시간 level_subject_cap()은 06-subjects.sql에 있다 (과목 레벨 칭호도 쓰므로, 2026-11-22 옮김)

-- 만렙 경험치(초) = 2,250시간
create or replace function level_max_xp() returns bigint
language sql immutable set search_path = public as $$
  select (500 * 3 + 300 * 2 + 150)::bigint * 3600
$$;

-- 경험치(초) → 레벨 1~99
create or replace function level_from_xp(p_xp bigint) returns int
language sql immutable set search_path = public as $$
  select least(99, 1 + floor(98 * sqrt(greatest(p_xp, 0)::numeric / level_max_xp()))::int)
$$;

-- 테두리 → 열리는 레벨 (없는 테두리는 null)
create or replace function name_frame_min_level(p_code text) returns int
language sql immutable set search_path = public as $$
  select case p_code
    when 'sprout' then 10 when 'wave' then 20 when 'blossom' then 30 when 'bronze' then 40 when 'silver' then 50
    when 'gold' then 60 when 'amethyst' then 70 when 'aurora' then 80 when 'starlight' then 90 when 'daepumta' then 99
  end
$$;

-- ───────────────────────── 과목 보상 (2026-11-22) ─────────────────────────
-- 과목 레벨로 열리는 보상. 앱 lib/subjectRewards.ts와 숫자를 같게:
--   과목 닉네임 테두리 '<과목>-<1|2|3>' = 과목 레벨 20·60·80, 한정 프로필 avatar 'lim:<과목>-<1|2|3>' = 과목 레벨 30·50·80
--   (과목 칭호는 04, 과목 테마(90)는 기기 저장이라 앱에서만). 관리자는 모두 쓸 수 있다(미리 보기).
create or replace function subject_of_key(p_key text) returns text
language sql immutable set search_path = public as $$
  select case p_key when 'kor' then '국어' when 'eng' then '영어' when 'math' then '수학'
                    when 'soc' then '사회' when 'sci' then '과학' when 'his' then '역사' end
$$;

-- 한 학생의 과목 레벨 (내부용). 06의 subject_level(), 경험치 기준(인강 포함, 기타 제외, 1초~4시간)
create or replace function subject_level_of(p_user uuid, p_subject text) returns int
language sql stable security definer set search_path = public as $$
  select subject_level((select sum(s.duration) from sessions s
                        where s.user_id = p_user and s.subject = p_subject and s.duration between 1 and 14400), p_subject)
$$;

-- 이 학생이 이 테두리를 쓸 수 있나 (p_level = 그 학생의 전체 레벨). 없는 테두리면 false
create or replace function name_frame_allowed(p_user uuid, p_code text, p_level int) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_known boolean := name_frame_min_level(p_code) is not null or coalesce(p_code ~ '^(kor|eng|math|soc|sci|his)-[123]$', false);
begin
  if p_code is null then
    return true;
  end if;
  if not v_known then
    return false;
  end if;
  if exists (select 1 from admins where user_id = p_user) then
    return true;
  end if;
  if name_frame_min_level(p_code) is not null then
    return p_level >= name_frame_min_level(p_code);
  end if;
  return subject_level_of(p_user, subject_of_key(split_part(p_code, '-', 1)))
         >= (array[20, 60, 80])[split_part(p_code, '-', 2)::int];
end;
$$;

-- 한정 프로필(avatar 'lim:…')을 고를 때 과목 레벨 확인. 04의 profiles_avatar_guard와 별도 트리거
create or replace function profiles_avatar_reward_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.avatar is distinct from old.avatar and new.avatar like 'lim:%' then
    if new.avatar !~ '^lim:(kor|eng|math|soc|sci|his)-[123]$' then
      raise exception '없는 프로필 그림이에요' using errcode = '22023';
    end if;
    if not exists (select 1 from admins where user_id = new.id)
       and subject_level_of(new.id, subject_of_key(split_part(substr(new.avatar, 5), '-', 1)))
           < (array[30, 50, 80])[split_part(new.avatar, '-', 2)::int] then
      raise exception '아직 열리지 않은 프로필 그림이에요' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_avatar_reward_guard on profiles;
create trigger profiles_avatar_reward_guard before update of avatar on profiles for each row execute function profiles_avatar_reward_guard();

-- 학생 여럿의 경험치 (내부용 — 앱이 직접 부르지 못함)
create or replace function level_xp_of(p_users uuid[])
returns table (user_id uuid, xp bigint)
language sql stable security definer set search_path = public as $$
  with per as (
    select s.user_id, s.subject, sum(s.duration)::bigint as sec
    from sessions s
    where s.user_id = any (p_users)
      and s.subject in ('국어', '영어', '수학', '사회', '과학', '역사')  -- 인강 포함 (2026-12-06)
      and s.duration between 1 and 14400
    group by 1, 2
  )
  select u.id, coalesce(sum(least(per.sec, level_subject_cap(per.subject))), 0)::bigint
  from unnest(p_users) as u(id)
  left join per on per.user_id = u.id
  group by u.id
$$;

-- ───────────────────────── 앱이 부르는 함수 ─────────────────────────

-- 내 레벨: {level, xp, max_xp, frame, subjects: [{subject, sec, cap, lecture_sec}]}
--   sec = 그 과목 경험치 시간(인강 포함, 만렙 시간까지만 센 값이 아니라 실제 시간), lecture_sec = 그중 인강
create or replace function my_level()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_xp bigint;
  v_subjects jsonb;
  v_frame text;
begin
  if v_uid is null or not exists (select 1 from profiles where id = v_uid) then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('subject', subj, 'sec', coalesce(sec, 0), 'cap', level_subject_cap(subj),
                                               'lecture_sec', coalesce(lec, 0)) order by ord), '[]'::jsonb)
    into v_subjects
  from unnest(array['국어', '영어', '수학', '사회', '과학', '역사']) with ordinality as t(subj, ord)
  left join lateral (
    select sum(s.duration)::bigint as sec, (sum(s.duration) filter (where s.lecture))::bigint as lec from sessions s
    where s.user_id = v_uid and s.subject = t.subj and s.duration between 1 and 14400
  ) x on true;
  select xp into v_xp from level_xp_of(array[v_uid]);
  select name_frame into v_frame from profiles where id = v_uid;
  -- 레벨이 내려가서(기록 삭제 등) 못 쓰게 된 테두리는 보여 주지 않는다
  if not name_frame_allowed(v_uid, v_frame, level_from_xp(v_xp)) then
    v_frame := null;
  end if;
  return jsonb_build_object('level', level_from_xp(v_xp), 'xp', v_xp, 'max_xp', level_max_xp(), 'frame', v_frame, 'subjects', v_subjects);
end;
$$;

-- 닉네임 테두리 달기(null이면 떼기). 그 레벨이 안 되면 'locked', 없는 테두리면 'invalid'
create or replace function set_name_frame(p_code text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_level int;
begin
  if v_uid is null or not exists (select 1 from profiles where id = v_uid) then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if p_code is not null then
    if name_frame_min_level(p_code) is null and p_code !~ '^(kor|eng|math|soc|sci|his)-[123]$' then
      return 'invalid';
    end if;
    select level_from_xp(xp) into v_level from level_xp_of(array[v_uid]);
    if not name_frame_allowed(v_uid, p_code, v_level) then
      return 'locked';
    end if;
  end if;
  update profiles set name_frame = p_code where id = v_uid;
  return 'ok';
end;
$$;

-- 순위·그룹 화면에 보이는 학생들의 레벨·테두리 (닉네임으로, 100명까지).
-- 순위에 이미 공개되는 닉네임에 레벨과 테두리만 더한다. 레벨이 모자라게 된 테두리는 null.
create or replace function player_cards(p_nicknames text[])
returns table (nickname text, level int, name_frame text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from profiles where id = auth.uid()) then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if coalesce(array_length(p_nicknames, 1), 0) > 100 then
    raise exception '한 번에 100명까지 볼 수 있어요' using errcode = '22023';
  end if;
  return query
    with ps as (
      select p.id, p.nickname, p.name_frame from profiles p where p.nickname = any (p_nicknames)
    ), lv as (
      select x.user_id, level_from_xp(x.xp) as level from level_xp_of(array(select id from ps)) x
    )
    select ps.nickname, lv.level,
           case when name_frame_allowed(ps.id, ps.name_frame, lv.level) then ps.name_frame end
    from ps join lv on lv.user_id = ps.id;
end;
$$;

revoke execute on function level_max_xp() from public, anon;
revoke execute on function level_from_xp(bigint) from public, anon;
revoke execute on function name_frame_min_level(text) from public, anon;
revoke execute on function subject_of_key(text) from public, anon;
revoke execute on function subject_level_of(uuid, text) from public, anon, authenticated;
revoke execute on function name_frame_allowed(uuid, text, int) from public, anon, authenticated;
revoke execute on function profiles_avatar_reward_guard() from public, anon, authenticated;
revoke execute on function level_xp_of(uuid[]) from public, anon, authenticated;
revoke execute on function my_level() from public, anon;
revoke execute on function set_name_frame(text) from public, anon;
revoke execute on function player_cards(text[]) from public, anon;
grant execute on function level_max_xp() to authenticated;
grant execute on function level_from_xp(bigint) to authenticated;
grant execute on function name_frame_min_level(text) to authenticated;
grant execute on function subject_of_key(text) to authenticated;
grant execute on function my_level() to authenticated;
grant execute on function set_name_frame(text) to authenticated;
grant execute on function player_cards(text[]) to authenticated;

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 09-admin-titles.sql — 관리자가 앱 안에서 칭호를 고치고·만들고·학생에게 주고·회수하기
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 02 (is_admin), 04 (title_defs·user_titles의 custom·edited·revoked 열)
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- 칭호 관리 (2026-11-21, 사용자 요청: "칭호를 자유롭게 수정·추가하고 원하는 계정에 주고 싶어, 앱 안에서 간편하게")
--   조건(metric)은 title_stats()가 계산하는 값 중 하나이거나 'manual'(자동으로는 안 생기고 관리자가 줄 때만 생김).
--   관리자가 고친 칭호는 edited = true → 04를 다시 실행해도 기본 목록으로 덮어쓰지 않는다.
--   새로 만든 칭호는 custom = true, 코드는 'c_' + 무작위 10자. 기본 칭호는 지울 수 없고 숨기기(active = false)만 된다.
--   회수 = user_titles.revoked = true (줄을 남겨 두어 자동 판정이 다시 주지 않음). 다시 주면 false + 알림(seen = false).
--   모든 함수는 관리자가 아니면 거절한다.

-- 조건으로 고를 수 있는 값 (06-subjects.sql의 title_stats()가 돌려주는 이름 + manual). lv_* = 과목 레벨(1~99) 앱의 lib/adminTitles.ts와 같게
create or replace function title_metric_unit(p_metric text) returns text
language sql immutable set search_path = public as $$
  select case
    when p_metric in ('total_sec', 'max_day_sec', 'sub_kor', 'sub_eng', 'sub_math', 'sub_sci', 'sub_soc', 'sub_his') then 'hour'
    when p_metric in ('max_streak', 'yaja_days') then 'day'
    when p_metric in ('lv_kor', 'lv_eng', 'lv_math', 'lv_soc', 'lv_sci', 'lv_his') then 'level'
    when p_metric in ('tasks_done', 'short_count') then 'count'
    when p_metric in ('manual', 'first_record', 'focus_2h', 'allround', 'week_class_top', 'week_grade_top', 'week_school_top',
                      'reset_hunter', 'hour_exact', 'xmas', 'newyear', 'bug_finder',
                      'wtop_kor', 'wtop_eng', 'wtop_math', 'wtop_soc', 'wtop_sci', 'wtop_his') then 'flag'
  end
$$;
revoke execute on function title_metric_unit(text) from public, anon;
grant execute on function title_metric_unit(text) to authenticated;

-- 칭호 전체 (숨긴 것 포함) + 가진 학생 수
create or replace function admin_list_titles()
returns table (code text, name text, grade text, category text, description text, metric text, goal numeric, unit text,
               sort int, active boolean, custom boolean, edited boolean, holders bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  return query
    select t.code, t.name, t.grade, t.category, t.description, t.metric, t.goal, t.unit, t.sort, t.active, t.custom, t.edited,
           (select count(*) from user_titles u where u.code = t.code and not u.revoked)
    from title_defs t
    order by t.sort, t.code;
end $$;
revoke execute on function admin_list_titles() from public, anon;
grant execute on function admin_list_titles() to authenticated;

-- 칭호 저장. p_code가 null이면 새로 만든다. 고친(만든) 칭호의 코드를 돌려준다.
-- p_goal은 단위 그대로(시간 단위면 초가 아니라 '시간'으로 받는다 → 여기서 초로 바꿈)
create or replace function admin_save_title(
  p_code text, p_name text, p_grade text, p_category text, p_description text,
  p_metric text, p_goal numeric, p_active boolean
) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_unit text := title_metric_unit(p_metric);
  v_goal numeric;
  v_code text := p_code;
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  p_name := btrim(coalesce(p_name, ''));
  p_category := btrim(coalesce(p_category, ''));
  p_description := btrim(coalesce(p_description, ''));
  if char_length(p_name) not between 1 and 20 then
    raise exception '칭호 이름은 1~20자로 써 주세요' using errcode = '22023';
  end if;
  if char_length(p_category) not between 1 and 12 then
    raise exception '분류는 1~12자로 써 주세요' using errcode = '22023';
  end if;
  if char_length(p_description) not between 1 and 100 then
    raise exception '설명은 1~100자로 써 주세요' using errcode = '22023';
  end if;
  if p_grade not in ('common', 'rare', 'superrare', 'epic', 'mythic', 'legendary', 'special', 'hidden') then
    raise exception '등급이 올바르지 않아요' using errcode = '22023';
  end if;
  if v_unit is null then
    raise exception '조건이 올바르지 않아요' using errcode = '22023';
  end if;
  if v_unit = 'flag' then
    v_goal := 1;
  elsif p_goal is null or p_goal <= 0 or p_goal > 100000 or (v_unit = 'level' and p_goal > 99) then
    raise exception '목표 값을 1 이상으로 써 주세요' using errcode = '22023';
  else
    v_goal := case when v_unit = 'hour' then round(p_goal * 3600) else round(p_goal) end;
  end if;

  if v_code is null then
    v_code := 'c_' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
    insert into title_defs (code, name, grade, category, description, metric, goal, unit, sort, active, custom, edited)
    values (v_code, p_name, p_grade, p_category, p_description, p_metric, v_goal, v_unit,
            coalesce((select max(sort) from title_defs), 0) + 1, coalesce(p_active, true), true, true);
  else
    update title_defs set name = p_name, grade = p_grade, category = p_category, description = p_description,
           metric = p_metric, goal = v_goal, unit = v_unit, active = coalesce(p_active, active), edited = true
    where title_defs.code = v_code;
    if not found then
      raise exception '없는 칭호예요' using errcode = '22023';
    end if;
  end if;
  return v_code;
end $$;
revoke execute on function admin_save_title(text, text, text, text, text, text, numeric, boolean) from public, anon;
grant execute on function admin_save_title(text, text, text, text, text, text, numeric, boolean) to authenticated;

-- 관리자가 만든 칭호 지우기 (기본 칭호는 못 지움 → 숨기기로). 그 칭호를 단 학생은 대표 칭호가 비게 된다(외래 키 on delete set null)
create or replace function admin_delete_title(p_code text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  if not exists (select 1 from title_defs where code = p_code and custom) then
    raise exception '기본 칭호는 지울 수 없어요. 숨기기를 써 주세요' using errcode = '22023';
  end if;
  delete from title_defs where code = p_code;
  return true;
end $$;
revoke execute on function admin_delete_title(text) from public, anon;
grant execute on function admin_delete_title(text) to authenticated;

-- 닉네임으로 칭호 주기. 'ok' | 'no_user' | 'no_title' | 'already'. 받은 학생은 다음에 앱을 열 때 알림을 받는다
create or replace function admin_grant_title(p_nickname text, p_code text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid;
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  select id into v_uid from profiles where nickname = btrim(p_nickname);
  if v_uid is null then
    return 'no_user';
  end if;
  if not exists (select 1 from title_defs where code = p_code) then
    return 'no_title';
  end if;
  if exists (select 1 from user_titles where user_id = v_uid and code = p_code and not revoked) then
    return 'already';
  end if;
  insert into user_titles (user_id, code, earned_at, seen, revoked) values (v_uid, p_code, now(), false, false)
  on conflict (user_id, code) do update set revoked = false, seen = false, earned_at = now();
  return 'ok';
end $$;
revoke execute on function admin_grant_title(text, text) from public, anon;
grant execute on function admin_grant_title(text, text) to authenticated;

-- 닉네임에게서 칭호 회수. 'ok' | 'no_user' | 'not_owned'. 대표 칭호로 달고 있었으면 뗀다
create or replace function admin_revoke_title(p_nickname text, p_code text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid;
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  select id into v_uid from profiles where nickname = btrim(p_nickname);
  if v_uid is null then
    return 'no_user';
  end if;
  update user_titles set revoked = true where user_id = v_uid and code = p_code and not revoked;
  if not found then
    return 'not_owned';
  end if;
  update profiles set title_code = null where id = v_uid and title_code = p_code;
  return 'ok';
end $$;
revoke execute on function admin_revoke_title(text, text) from public, anon;
grant execute on function admin_revoke_title(text, text) to authenticated;

-- 칭호를 가진 학생 (최근 받은 순, 300명까지)
create or replace function admin_title_holders(p_code text)
returns table (nickname text, grade int, class_no int, earned_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  return query
    select p.nickname, p.grade::int, p.class_no::int, u.earned_at
    from user_titles u join profiles p on p.id = u.user_id
    where u.code = p_code and not u.revoked
    order by u.earned_at desc
    limit 300;
end $$;
revoke execute on function admin_title_holders(text) from public, anon;
grant execute on function admin_title_holders(text) to authenticated;

-- 닉네임 찾기 (칭호 줄 때 자동 완성용, 20명까지)
create or replace function admin_find_users(p_query text)
returns table (nickname text, grade int, class_no int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_query, ''))) = 0 then
    return;
  end if;
  return query
    select p.nickname, p.grade::int, p.class_no::int from profiles p
    where p.nickname ilike '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    order by (p.nickname ilike replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%') desc, p.nickname
    limit 20;
end $$;
revoke execute on function admin_find_users(text) from public, anon;
grant execute on function admin_find_users(text) to authenticated;

-- 공개 전 점검 (2026-11-22): 학생·로그인 전 역할에서 쓰지 않는 테이블 권한을 거둔다.
-- TRUNCATE는 RLS를 건너뛰므로(REST로는 못 부르지만 혹시 모를 경로를 막는다). 마지막 조각이라 모든 테이블이 만들어진 뒤다.
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 10-admin-students.sql — 관리자 학생 관리: 가입한 학생 목록·학생별 공부 기록·프로필 고치기·기록 지우기
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 02 (is_admin), 04 (칭호), 06 (track·lecture·detail),
-- │           06 (sessions.manual — 직접 입력 표시), 07 (word_progress), 08 (level_xp_of·level_from_xp·name_frame)
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- 학생 관리 (2026-11-22, 사용자 요청: "관리자가 가입한 학생들의 목록을 확인하고 관리하며 공부시간이나 그런 것들도 전부 체크")
--   모든 함수는 관리자가 아니면 거절한다(42501). 이메일·비밀번호(해시)는 돌려주지 않는다.
--   공부 시간은 순위와 같은 기준: 기타·인강 제외, 한 기록 1초~4시간, 기록은 시작한 날(한국 시간).

-- 반은 1~12반 (2026-11-22, 사용자: "반 설정할 때 12반까지만"). 01의 표 정의(새 DB)도 1~12.
-- 예전 DB는 1~20 제약이라 바꾼다. 이미 13반 이상인 학생이 있으면 그 학생 프로필 저장이 막히지 않게 바꾸지 않고 알린다
-- (관리자 → 학생 관리에서 반을 고친 뒤 이 파일을 다시 실행하면 바뀐다).
do $$
begin
  if exists (select 1 from profiles where class_no > 12) then
    raise notice '13반 이상인 학생이 있어 반 제약(1~12)을 아직 바꾸지 않았어요';
  else
    alter table profiles drop constraint if exists profiles_class_no_check;
    alter table profiles add constraint profiles_class_no_check check (class_no between 1 and 12);
  end if;
end $$;

-- 가입한 학생 전체 (프로필이 있는 계정). 정렬·검색은 앱이 한다
create or replace function admin_list_students()
returns table (nickname text, grade int, class_no int, track text, avatar text,
               title_code text, title_name text, title_grade text, name_frame text,
               created_at timestamptz, is_admin boolean, level int,
               total_sec bigint, week_sec bigint, today_sec bigint, last_at timestamptz, studying boolean,
               words_learned bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  v_week timestamptz := kst_week_start();
  v_day timestamptz := kst_day_start();
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  return query
    with c as (
      select s.user_id,
             sum(s.duration) filter (where s.subject <> '기타' and not s.lecture and s.duration between 1 and 14400) as total,
             sum(s.duration) filter (where s.subject <> '기타' and not s.lecture and s.duration between 1 and 14400 and s.started_at >= v_week) as week,
             sum(s.duration) filter (where s.subject <> '기타' and not s.lecture and s.duration between 1 and 14400 and s.started_at >= v_day) as today,
             max(s.started_at) as last_at,
             bool_or(s.ended_at is null and s.started_at > now() - interval '4 hours' and s.subject <> '기타' and not s.lecture) as live
      from sessions s
      group by s.user_id
    ),
    lv as (
      select x.user_id, level_from_xp(x.xp) as level from level_xp_of(array(select id from profiles)) x
    ),
    w as (
      select wp.user_id, count(*) filter (where wp.box = 6) as learned from word_progress wp group by wp.user_id
    )
    select p.nickname, p.grade, p.class_no, p.track, p.avatar,
           p.title_code, td.name, td.grade, p.name_frame,
           p.created_at, exists (select 1 from admins a where a.user_id = p.id), coalesce(lv.level, 1),
           coalesce(c.total, 0)::bigint, coalesce(c.week, 0)::bigint, coalesce(c.today, 0)::bigint, c.last_at, coalesce(c.live, false),
           coalesce(w.learned, 0)::bigint
    from profiles p
    left join c on c.user_id = p.id
    left join lv on lv.user_id = p.id
    left join w on w.user_id = p.id
    left join title_defs td on td.code = p.title_code
    order by p.grade, p.class_no, p.nickname;
end $$;
revoke execute on function admin_list_students() from public, anon;
grant execute on function admin_list_students() to authenticated;

-- 한 학생 자세히 (jsonb). 없는 닉네임이면 null
--   profile · level/xp · subjects(과목별 전체·이번 주 시간과 과목 레벨) · 기타·인강 합계 · 지금 공부 중인 기록 ·
--   칭호 · 스터디그룹 · 워마 진도 · 플래너·디데이·문의 개수 · 복구 코드가 있는지
create or replace function admin_student_detail(p_nickname text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid;
  v_week timestamptz := kst_week_start();
  v_out jsonb;
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  select id into v_uid from profiles where nickname = p_nickname;
  if v_uid is null then
    return null;
  end if;
  select jsonb_build_object(
    'profile', (select jsonb_build_object(
        'nickname', p.nickname, 'grade', p.grade, 'class_no', p.class_no, 'track', p.track, 'avatar', p.avatar,
        'title_code', p.title_code, 'title_name', td.name, 'title_grade', td.grade, 'name_frame', p.name_frame,
        'created_at', p.created_at, 'is_admin', exists (select 1 from admins a where a.user_id = p.id))
      from profiles p left join title_defs td on td.code = p.title_code where p.id = v_uid),
    'xp', (select xp from level_xp_of(array[v_uid])),
    'level', (select level_from_xp(xp) from level_xp_of(array[v_uid])),
    'subjects', (select coalesce(jsonb_agg(jsonb_build_object('subject', t.subj, 'sec', coalesce(x.sec, 0), 'week_sec', coalesce(x.week, 0),
                                                              'lecture_sec', coalesce(x.lec, 0),
                                                              'level', subject_level(coalesce(x.sec, 0) + coalesce(x.lec, 0), t.subj)) order by t.ord), '[]'::jsonb)
                 from unnest(array['국어', '영어', '수학', '사회', '과학', '역사']) with ordinality as t(subj, ord)
                 left join lateral (
                   -- sec·week = 순공(인강 제외), lec = 인강. 과목 레벨은 경험치 기준이라 인강 포함(2026-12-06)
                   select (sum(s.duration) filter (where not s.lecture))::bigint as sec,
                          (sum(s.duration) filter (where not s.lecture and s.started_at >= v_week))::bigint as week,
                          (sum(s.duration) filter (where s.lecture))::bigint as lec
                   from sessions s
                   where s.user_id = v_uid and s.subject = t.subj and s.duration between 1 and 14400
                 ) x on true),
    'etc_sec', (select coalesce(sum(s.duration), 0)::bigint from sessions s where s.user_id = v_uid and s.subject = '기타' and s.duration between 1 and 14400),
    'lecture_sec', (select coalesce(sum(s.duration), 0)::bigint from sessions s
                    where s.user_id = v_uid and s.subject <> '기타' and s.lecture and s.duration between 1 and 14400),
    'manual_sec', (select coalesce(sum(s.duration), 0)::bigint from sessions s
                   where s.user_id = v_uid and s.manual and s.subject <> '기타' and not s.lecture and s.duration between 1 and 14400),
    'session_count', (select count(*) from sessions s where s.user_id = v_uid),
    'first_at', (select min(s.started_at) from sessions s where s.user_id = v_uid),
    'last_at', (select max(s.started_at) from sessions s where s.user_id = v_uid),
    'live', (select jsonb_build_object('id', s.id, 'subject', s.subject, 'detail', s.detail, 'lecture', s.lecture, 'started_at', s.started_at)
             from sessions s where s.user_id = v_uid and s.ended_at is null and s.started_at > now() - interval '4 hours'
             order by s.started_at desc limit 1),
    'titles', (select coalesce(jsonb_agg(jsonb_build_object('code', u.code, 'name', td.name, 'grade', td.grade, 'earned_at', u.earned_at, 'revoked', u.revoked)
                                         order by u.revoked, u.earned_at desc), '[]'::jsonb)
               from user_titles u join title_defs td on td.code = u.code where u.user_id = v_uid),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('name', g.name, 'owner', g.owner_id = v_uid,
                                                            'members', (select count(*) from group_members m2 where m2.group_id = g.id)) order by g.name), '[]'::jsonb)
               from group_members m join study_groups g on g.id = m.group_id where m.user_id = v_uid),
    'words', (select jsonb_build_object('learned', count(*) filter (where wp.box = 6), 'learning', count(*) filter (where wp.box < 6),
                                        'due', count(*) filter (where wp.box < 6 and wp.due <= (now() at time zone 'Asia/Seoul')::date),
                                        'last_at', max(wp.last_at))
              from word_progress wp where wp.user_id = v_uid),
    'quizzes', (select count(*) from word_quiz_best q where q.user_id = v_uid),
    'tasks_total', (select count(*) from tasks k where k.user_id = v_uid and not k.skipped),
    'tasks_done', (select count(*) from tasks k where k.user_id = v_uid and k.done and not k.skipped),
    'routines', (select count(*) from routines r where r.user_id = v_uid and r.active),
    'ddays', (select count(*) from ddays d where d.user_id = v_uid),
    'inquiries', (select count(*) from inquiries i where i.user_id = v_uid),
    'has_recovery_code', exists (select 1 from recovery_codes rc where rc.user_id = v_uid)
  ) into v_out;
  return v_out;
end $$;
revoke execute on function admin_student_detail(text) from public, anon;
grant execute on function admin_student_detail(text) to authenticated;

-- 한 학생의 공부 기록 (p_since 이후 시작한 것, 오래된 순, 최대 5000개) — 앱이 통계 그래프(lib/stats.ts)를 그대로 그린다
-- manual = 직접 입력한 기록 (06의 열). 돌려주는 열이 바뀌어서(manual 추가) 지우고 다시 만든다
drop function if exists admin_student_sessions(text, timestamptz);
create function admin_student_sessions(p_nickname text, p_since timestamptz)
returns table (id uuid, subject text, started_at timestamptz, ended_at timestamptz, away_count int, duration int,
               task_id uuid, label text, detail text, lecture boolean, manual boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid;
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  select p.id into v_uid from profiles p where p.nickname = p_nickname;
  return query
    select s.id, s.subject, s.started_at, s.ended_at, s.away_count, s.duration::int, s.task_id, s.label, s.detail, s.lecture, s.manual
    from sessions s
    where s.user_id = v_uid and s.started_at >= coalesce(p_since, '-infinity'::timestamptz)
    order by s.started_at
    limit 5000;
end $$;
revoke execute on function admin_student_sessions(text, timestamptz) from public, anon;
grant execute on function admin_student_sessions(text, timestamptz) to authenticated;

-- 학생 프로필 고치기 (부적절한 닉네임, 학년·반·계열이 틀렸을 때).
-- 돌려주는 값: 'ok' | 'not_found' | 'taken'(그 닉네임을 다른 학생이 씀) | 'invalid'(닉네임 2~12자, 학년 1~3, 반 1~12, 계열 문과/이과/null)
create or replace function admin_update_student(p_nickname text, p_new_nickname text, p_grade int, p_class_no int, p_track text)
returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid;
  v_new text := trim(p_new_nickname);
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  select id into v_uid from profiles where nickname = p_nickname;
  if v_uid is null then
    return 'not_found';
  end if;
  if v_new is null or char_length(v_new) not between 2 and 12 or p_grade not between 1 and 3 or p_class_no not between 1 and 12
     or (p_track is not null and p_track not in ('문과', '이과')) then
    return 'invalid';
  end if;
  if exists (select 1 from profiles where nickname = v_new and id <> v_uid) then
    return 'taken';
  end if;
  update profiles set nickname = v_new, grade = p_grade, class_no = p_class_no, track = p_track where id = v_uid;
  return 'ok';
end $$;
revoke execute on function admin_update_student(text, text, int, int, text) from public, anon;
grant execute on function admin_update_student(text, text, int, int, text) to authenticated;

-- 공부 기록 하나 지우기 (켜 두고 잊은 기록·부정 기록 등). 이미 받은 칭호는 그대로 남는다. 지웠으면 true
create or replace function admin_delete_session(p_id uuid)
returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception '관리자만 할 수 있어요' using errcode = '42501';
  end if;
  delete from sessions where id = p_id;
  return found;
end $$;
revoke execute on function admin_delete_session(uuid) from public, anon;
grant execute on function admin_delete_session(uuid) to authenticated;

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 11-manual.sql — 공부 시간 직접 입력 ("몇 시 몇 분부터 몇 시 몇 분까지")
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 06 (sessions.manual·detail·lecture 열)
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- 직접 입력 (2026-11-22, 사용자: "대전고는 전자기기가 금지라 공부 시간을 몇 시 몇 분부터 몇 시 몇 분까지 입력하면 반영되게, 타이머는 그대로")
--   타이머와 같이 순위·레벨·칭호·통계에 들어간다(manual = true로 표시). 거짓 입력을 줄이려고 서버가 검사한다:
--   · 오늘·어제(한국 날짜, 시작 기준)만, 미래 시각은 안 됨
--   · 한 기록 1분~4시간 (4시간이 넘는 기록은 원래 합계에서 빠진다)
--   · 내 다른 기록(타이머·직접 입력·기타)과 시간이 겹치면 안 됨 (4시간 넘게 켜 둬서 이미 빠진 기록은 무시)
--   · 그날 공부 합계(기타·인강 제외) 16시간까지 — 타이머의 하루 상한과 같다
--   · 직접 입력은 하루 20개까지
--   지우기는 내가 직접 입력한 것만, 오늘·어제 것만. 고치려면 지우고 다시 넣는다.
--   틀린 값은 오류 대신 결과 글자를 돌려준다(앱이 한국어로 보여 줌).
--   p_task_id (2026-11-22, 사용자: "일과 = 플래너에 적은 하루에 할 공부"): 플래너 과제와 이어 붙인다 → 플래너에 그 과제 시간이 쌓인다.
--   내 과제가 아니면 'invalid'.

drop function if exists add_manual_session(text, timestamptz, timestamptz, text, boolean);  -- 예전(과제 없는) 모양
create or replace function add_manual_session(
  p_subject text, p_start timestamptz, p_end timestamptz, p_detail text default null, p_lecture boolean default false,
  p_task_id uuid default null
) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_sec int;
  v_lecture boolean := coalesce(p_lecture, false);
  v_day date;
  v_day_start timestamptz;
  v_day_sec bigint;
begin
  if v_uid is null or not exists (select 1 from profiles where id = v_uid) then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if p_subject is null or p_subject not in ('국어', '영어', '수학', '사회', '과학', '역사') or p_start is null or p_end is null
     or (p_detail is not null and char_length(trim(p_detail)) > 20)
     or (p_task_id is not null and not exists (select 1 from tasks where id = p_task_id and user_id = v_uid)) then
    return 'invalid';
  end if;
  if p_end > now() + interval '1 minute' then
    return 'future';
  end if;
  if p_start < kst_day_start() - interval '1 day' then
    return 'range';
  end if;
  v_sec := extract(epoch from (p_end - p_start))::int;
  if v_sec < 60 then
    return 'too_short';
  end if;
  if v_sec > 14400 then
    return 'too_long';
  end if;

  -- 같은 학생이 동시에 두 번 넣어도 겹치지 않게 차례로 처리
  perform pg_advisory_xact_lock(hashtext('manual:' || v_uid::text));

  if exists (
    select 1 from sessions s
    where s.user_id = v_uid
      and s.started_at < p_end and coalesce(s.ended_at, now()) > p_start
      and (s.ended_at is null or s.duration <= 14400)
  ) then
    return 'overlap';
  end if;

  v_day := (p_start at time zone 'Asia/Seoul')::date;
  v_day_start := v_day::timestamp at time zone 'Asia/Seoul';
  if (select count(*) from sessions s where s.user_id = v_uid and s.manual
        and s.started_at >= v_day_start and s.started_at < v_day_start + interval '1 day') >= 20 then
    return 'limit';
  end if;
  if not v_lecture then
    select coalesce(sum(s.duration), 0) into v_day_sec
    from sessions s
    where s.user_id = v_uid and s.started_at >= v_day_start and s.started_at < v_day_start + interval '1 day'
      and s.duration between 1 and 14400 and s.subject <> '기타' and not s.lecture;
    if v_day_sec + v_sec > 16 * 3600 then
      return 'daily_cap';
    end if;
  end if;

  insert into sessions (user_id, subject, started_at, ended_at, detail, lecture, manual, task_id)
  values (v_uid, p_subject, p_start, p_end, nullif(trim(p_detail), ''), v_lecture, true, p_task_id);
  return 'ok';
end $$;
revoke execute on function add_manual_session(text, timestamptz, timestamptz, text, boolean, uuid) from public, anon;
grant execute on function add_manual_session(text, timestamptz, timestamptz, text, boolean, uuid) to authenticated;

-- 내가 직접 입력한 기록 지우기 (오늘·어제 것만). 지웠으면 true
create or replace function delete_manual_session(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  delete from sessions
  where id = p_id and user_id = auth.uid() and manual and started_at >= kst_day_start() - interval '1 day';
  return found;
end $$;
revoke execute on function delete_manual_session(uuid) from public, anon;
grant execute on function delete_manual_session(uuid) to authenticated;

-- ───────────────────────── 내 일과 (자주 쓰는 시간대) ─────────────────────────
-- 직접 입력에서 한 번 누르면 시각(과목·세부까지 정했으면 그것도)이 채워진다. 예: 「야자 1교시 18:50~20:10」.
-- 2026-11-22 처음엔 기기 저장(localStorage)이었다가 사용자 요청으로 계정에 저장. 앱이 기기에 있던 것을 처음 한 번 옮긴다.
create table if not exists time_presets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references profiles (id) on delete cascade,
  name       text not null check (char_length(trim(name)) between 1 and 12),
  start_time time not null,
  end_time   time not null,
  subject    text check (subject in ('국어', '영어', '수학', '사회', '과학', '역사')),
  detail     text check (detail is null or char_length(detail) between 1 and 20),
  created_at timestamptz not null default now(),
  check (start_time <> end_time),
  check (detail is null or subject is not null)
);
create index if not exists time_presets_user_idx on time_presets (user_id);
alter table time_presets enable row level security;
revoke all on time_presets from anon;
revoke truncate, trigger, references on time_presets from authenticated;
drop policy if exists "내 일과 조회" on time_presets;
create policy "내 일과 조회" on time_presets for select to authenticated using (auth.uid() = user_id);
drop policy if exists "내 일과 추가" on time_presets;
create policy "내 일과 추가" on time_presets for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "내 일과 수정" on time_presets;
create policy "내 일과 수정" on time_presets for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "내 일과 삭제" on time_presets;
create policy "내 일과 삭제" on time_presets for delete to authenticated using (auth.uid() = user_id);

-- 한 사람 20개까지
create or replace function time_presets_limit() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select count(*) from time_presets where user_id = new.user_id) >= 20 then
    raise exception '일과는 20개까지 만들 수 있어요';
  end if;
  return new;
end $$;
revoke execute on function time_presets_limit() from public, anon, authenticated;
drop trigger if exists time_presets_limit on time_presets;
create trigger time_presets_limit before insert on time_presets for each row execute function time_presets_limit();

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 12-lectures.sql — 인강 커리(내가 듣는 강좌)·날마다 들은 강의 수·인강 기록 연결
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 01 (profiles·sessions), 06 (sessions.lecture)
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- 인강 탭 (2026-12-06, 사용자: "내가 타는 커리를 등록하면 하루에 몇 강을 듣고 얼마나 듣고, 이 속도로 들으면 얼마 뒤에 완강하고,
--   지금까지 전체에서 몇 %나 들었는지 등 다양한 통계")
--   lecture_courses = 커리 하나 (강좌 이름·선생님·과목·전체 강 수·1강 길이·배속·시작일·목표일)
--   lecture_logs    = 그 커리를 그날 몇 강 들었는지 (커리×날짜 한 줄). 진도 = base_count(등록 전에 들은 것) + 모든 날의 합
--   sessions.course_id = 인강 공부 기록(타이머·직접 입력)을 커리에 이어 붙임 → 커리별 들은 시간. set_session_course()로만 바꾼다.
--   통계(페이스·예상 완강일 등)는 앱이 계산한다(lib/lectures.ts). 모두 내 것만(RLS).

create table if not exists lecture_courses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references profiles (id) on delete cascade,
  title       text not null check (char_length(trim(title)) between 1 and 40),
  teacher     text check (teacher is null or char_length(trim(teacher)) between 1 and 20),
  subject     text not null check (subject in ('국어', '영어', '수학', '사회', '과학', '역사')),
  detail      text check (detail is null or char_length(detail) between 1 and 20),
  total       int  not null check (total between 1 and 500),                 -- 전체 강 수
  base_count  int  not null default 0 check (base_count >= 0),               -- 등록하기 전에 이미 들은 강 수
  minutes_per int  check (minutes_per is null or minutes_per between 1 and 300),  -- 1강 평균 길이(분, 1배속)
  speed       numeric(3, 2) not null default 1.00 check (speed between 0.5 and 3.0),  -- 보통 듣는 배속
  start_date  date not null default (now() at time zone 'Asia/Seoul')::date,
  target_date date,                                                          -- 완강 목표일 (없어도 됨)
  archived    boolean not null default false,                                -- 보관(목록 아래로)
  created_at  timestamptz not null default now(),
  check (base_count <= total),
  check (target_date is null or target_date >= start_date)
);
create index if not exists lecture_courses_user_idx on lecture_courses (user_id);

create table if not exists lecture_logs (
  course_id uuid not null references lecture_courses (id) on delete cascade,
  user_id   uuid not null default auth.uid() references profiles (id) on delete cascade,
  day       date not null,                                   -- 한국 날짜
  count     int  not null check (count between 1 and 100),   -- 그날 들은 강 수 (0이 되면 앱이 줄을 지운다)
  primary key (course_id, day)
);
create index if not exists lecture_logs_user_idx on lecture_logs (user_id, day);

-- 인강 기록 ↔ 커리 (커리를 지우면 기록은 남고 연결만 풀린다)
alter table sessions add column if not exists course_id uuid references lecture_courses (id) on delete set null;
create index if not exists sessions_course_idx on sessions (course_id) where course_id is not null;

alter table lecture_courses enable row level security;
alter table lecture_logs enable row level security;
revoke all on lecture_courses from anon;
revoke all on lecture_logs from anon;
revoke truncate, trigger, references on lecture_courses from authenticated;
revoke truncate, trigger, references on lecture_logs from authenticated;

drop policy if exists "내 커리 조회" on lecture_courses;
create policy "내 커리 조회" on lecture_courses for select to authenticated using (auth.uid() = user_id);
drop policy if exists "내 커리 추가" on lecture_courses;
create policy "내 커리 추가" on lecture_courses for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "내 커리 수정" on lecture_courses;
create policy "내 커리 수정" on lecture_courses for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "내 커리 삭제" on lecture_courses;
create policy "내 커리 삭제" on lecture_courses for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "내 수강 기록 조회" on lecture_logs;
create policy "내 수강 기록 조회" on lecture_logs for select to authenticated using (auth.uid() = user_id);
drop policy if exists "내 수강 기록 추가" on lecture_logs;
create policy "내 수강 기록 추가" on lecture_logs for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "내 수강 기록 수정" on lecture_logs;
create policy "내 수강 기록 수정" on lecture_logs for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "내 수강 기록 삭제" on lecture_logs;
create policy "내 수강 기록 삭제" on lecture_logs for delete to authenticated using (auth.uid() = user_id);

-- 커리 검사: 한 사람 30개, 날짜 범위, 전체 강 수를 줄이면 이미 들은 것보다 작아지지 않게
create or replace function lecture_courses_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if tg_op = 'INSERT' and (select count(*) from lecture_courses where user_id = new.user_id) >= 30 then
    raise exception '인강 커리는 30개까지 만들 수 있어요';
  end if;
  if new.start_date not between today - 730 and today + 365
     or (new.target_date is not null and new.target_date > today + 1825) then
    raise exception '시작일·목표일을 확인해 주세요';
  end if;
  if tg_op = 'UPDATE'
     and new.base_count + coalesce((select sum(count) from lecture_logs where course_id = new.id), 0) > new.total then
    raise exception '이미 들은 강의보다 전체 강 수를 적게 할 수 없어요';
  end if;
  return new;
end $$;
revoke execute on function lecture_courses_guard() from public, anon, authenticated;
drop trigger if exists lecture_courses_guard on lecture_courses;
create trigger lecture_courses_guard before insert or update on lecture_courses for each row execute function lecture_courses_guard();

-- 수강 기록 검사: 내 커리만, 오늘까지(미래 안 됨)·2년 안, 합이 전체 강 수를 넘지 않게
create or replace function lecture_logs_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  c lecture_courses;
begin
  select * into c from lecture_courses where id = new.course_id;
  if c.id is null or c.user_id <> new.user_id then
    raise exception '내 커리에만 기록할 수 있어요';
  end if;
  if new.day > today or new.day < today - 730 then
    raise exception '오늘까지의 날짜만 기록할 수 있어요';
  end if;
  if c.base_count + new.count
     + coalesce((select sum(count) from lecture_logs where course_id = new.course_id and day <> new.day), 0) > c.total then
    raise exception '전체 강 수보다 많이 들을 수는 없어요';
  end if;
  return new;
end $$;
revoke execute on function lecture_logs_guard() from public, anon, authenticated;
drop trigger if exists lecture_logs_guard on lecture_logs;
create trigger lecture_logs_guard before insert or update on lecture_logs for each row execute function lecture_logs_guard();

-- 인강 기록을 커리에 이어 붙이기 (p_course가 null이면 연결 풀기).
-- 내 기록 + 인강 표시가 있는 기록 + 내 커리 + 같은 과목이어야 한다. 바꿨으면 true
create or replace function set_session_course(p_session uuid, p_course uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_subject text;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  select subject into v_subject from sessions where id = p_session and user_id = v_uid and lecture;
  if v_subject is null then
    return false;
  end if;
  if p_course is not null and not exists (select 1 from lecture_courses where id = p_course and user_id = v_uid and subject = v_subject) then
    return false;
  end if;
  update sessions set course_id = p_course where id = p_session;
  return true;
end $$;
revoke execute on function set_session_course(uuid, uuid) from public, anon;
grant execute on function set_session_course(uuid, uuid) to authenticated;

-- ───────────────────────── 플래너 과제 ↔ 커리 (2026-12-06 이어서) ─────────────────────────
-- 사용자: "인강 평균 시간 입력은 지우고, 플래너에서 커리를 골라 그 과제 시간이 채워지면 인강 시간도 채워지게"
--   플래너 과제에 커리를 달면(tasks.course_id) 과목·인강 표시가 커리에 맞춰지고,
--   그 과제로 잰 기록(타이머 ▶·직접 입력)은 저절로 그 커리에 이어진다(sessions_course_from_task 트리거).
--   (lecture_courses.minutes_per·speed 열은 남겨 두지만 앱은 더 쓰지 않는다 — 1강 시간은 실제 기록으로 계산)
alter table tasks add column if not exists course_id uuid references lecture_courses (id) on delete set null;
create index if not exists tasks_course_idx on tasks (course_id) where course_id is not null;

create or replace function tasks_course_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  c lecture_courses;
begin
  if new.course_id is null then
    return new;
  end if;
  select * into c from lecture_courses where id = new.course_id and user_id = new.user_id;
  if c.id is null then
    raise exception '내 커리만 고를 수 있어요';
  end if;
  new.subject := c.subject;
  new.lecture := true;
  return new;
end $$;
revoke execute on function tasks_course_guard() from public, anon, authenticated;
drop trigger if exists tasks_course_guard on tasks;
create trigger tasks_course_guard before insert or update on tasks for each row execute function tasks_course_guard();

-- 과제로 시작한 기록 → 그 과제의 커리에 잇는다 (같은 과목일 때만, 인강으로)
create or replace function sessions_course_from_task() returns trigger
language plpgsql set search_path = public as $$
declare
  v_course uuid;
begin
  if new.task_id is null or new.course_id is not null then
    return new;
  end if;
  select t.course_id into v_course
  from tasks t join lecture_courses c on c.id = t.course_id
  where t.id = new.task_id and t.user_id = new.user_id and c.subject = new.subject;
  if v_course is not null then
    new.course_id := v_course;
    new.lecture := true;
  end if;
  return new;
end $$;
revoke execute on function sessions_course_from_task() from public, anon, authenticated;
drop trigger if exists sessions_course_from_task on sessions;
create trigger sessions_course_from_task before insert on sessions for each row execute function sessions_course_from_task();

-- ───────────────────────── 데일리 루틴 ↔ 커리 (2026-12-06 이어서) ─────────────────────────
-- 사용자: "루틴에 인강 커리 만들어 놓은 거 적용할 수 있도록"
--   루틴에 커리를 달면(routines.course_id) 그 루틴이 만드는 과제에 커리가 저절로 붙는다
--   (tasks_course_from_routine → 이름순으로 tasks_course_guard보다 먼저 돌아 과목·인강을 커리에 맞춤).
--   01의 materialize_routines는 그대로 둔다 — 과제가 들어갈 때 트리거가 채운다.
alter table routines add column if not exists course_id uuid references lecture_courses (id) on delete set null;
create index if not exists routines_course_idx on routines (course_id) where course_id is not null;

-- 내 커리만, 과목은 커리 과목으로
create or replace function routines_course_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  v_subject text;
begin
  if new.course_id is null then
    return new;
  end if;
  select subject into v_subject from lecture_courses where id = new.course_id and user_id = new.user_id;
  if v_subject is null then
    raise exception '내 커리만 고를 수 있어요';
  end if;
  new.subject := v_subject;
  return new;
end $$;
revoke execute on function routines_course_guard() from public, anon, authenticated;
drop trigger if exists routines_course_guard on routines;
create trigger routines_course_guard before insert or update on routines for each row execute function routines_course_guard();

-- 루틴이 만든 과제 → 루틴의 커리(와 세부 항목)를 받는다
create or replace function tasks_course_from_routine() returns trigger
language plpgsql set search_path = public as $$
declare
  c lecture_courses;
begin
  if new.routine_id is null or new.course_id is not null then
    return new;
  end if;
  select lc.* into c
  from routines r join lecture_courses lc on lc.id = r.course_id and lc.user_id = r.user_id
  where r.id = new.routine_id and r.user_id = new.user_id;
  if c.id is not null then
    new.course_id := c.id;
    new.detail := coalesce(new.detail, c.detail);
  end if;
  return new;
end $$;
revoke execute on function tasks_course_from_routine() from public, anon, authenticated;
drop trigger if exists tasks_course_from_routine on tasks;
create trigger tasks_course_from_routine before insert on tasks for each row execute function tasks_course_from_routine();

-- 루틴의 커리를 바꾸면 오늘부터의 안 끝낸 과제도 따라 바꾼다 (지난 과제·끝낸 과제는 그대로)
create or replace function routines_course_follow() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.course_id is not distinct from old.course_id then
    return null;
  end if;
  update tasks t
  set course_id = new.course_id,
      subject = coalesce(new.subject, t.subject),
      detail = case when new.course_id is null then t.detail
                    else (select detail from lecture_courses where id = new.course_id) end,
      lecture = case when new.course_id is null then false else t.lecture end
  where t.routine_id = new.id
    and t.user_id = new.user_id
    and not t.done
    and t.task_date >= (now() at time zone 'Asia/Seoul')::date;
  return null;
end $$;
revoke execute on function routines_course_follow() from public, anon, authenticated;
drop trigger if exists routines_course_follow on routines;
create trigger routines_course_follow after update on routines for each row execute function routines_course_follow();

-- ┌──────────────────────────────────────────────────────────────────────
-- │ 13-workbooks.sql — 문제집·하루 분량(루틴)·오답 복습(간격 사다리)·복습 설정
-- │ 실행 순서: supabase/parts의 번호 순. 이 파일 앞에 필요한 것: 01 (profiles·tasks·routines), 06 (과목 '역사')
-- │ 여러 번 실행해도 안전하다(idempotent). 바뀐 파일만 SQL Editor에 붙여넣고 Run.
-- │ 고치면 `npm run schema`로 supabase/schema.sql(전체본)을 다시 만든다.
-- └──────────────────────────────────────────────────────────────────────

-- 문제집 등록 (2026-12-10, 사용자: "루틴에 문제집을 등록하면 하루에 몇 문제나 몇 페이지를 풀지 깔끔하게 정하고 복습 알림까지,
--   복습 시스템은 첨부한 설계서(플래너 앱 복습 알림 시스템 설계서)를 바탕으로")
--   workbooks       = 문제집 (과목·이름)
--   workbook_units  = 목차(단원)와 단원별 문제 번호·쪽 범위, 해설 시작 쪽, 같은 유형 태그(다른 문제집의 같은 단원을 묶음)
--   routines/tasks  = 루틴에 문제집 + 하루 분량(문제 수 또는 쪽 수)을 달면 그 루틴이 만드는 과제에 붙는다.
--                     과제를 끝내면 실제로 푼 범위(wb_from~wb_to 문제 번호, wb_page_from~wb_page_to 쪽)를 남기고, 다음 분량은 그 다음부터(이어서 풀기)
--   review_items    = 복습할 문제 하나 (설계서의 ReviewItem — 첫 풀이에서 △·×인 문제만, 단계·다음 복습일·연속 성공·실패 수)
--   review_attempts = 모든 풀이 기록 (설계서의 Attempt — 첫 풀이·재풀이, 결과 ○△×, 오답 원인, 걸린 시간)
--   review_settings = 하루 복습 시간·알림 시각·목표 시험(내신·수능)
--   간격 계산(사다리·시험일 상한·날짜 분산·섞기)은 앱이 한다(lib/review.ts) — 모두 내 것만(RLS), 순위·칭호와 관계없음.
--   문제 본문·사진은 저장하지 않는다(출판사 저작물).

create table if not exists workbooks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references profiles (id) on delete cascade,
  title      text not null check (char_length(trim(title)) between 1 and 40),
  subject    text not null check (subject in ('국어', '영어', '수학', '사회', '과학', '역사')),
  detail     text check (detail is null or char_length(detail) between 1 and 20),
  archived   boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists workbooks_user_idx on workbooks (user_id);
-- 지금 몇 회독째인지 (2026-12-10 추가 — 다 풀고 처음부터 다시 풀면 2회독, 회독별 정답률 분석)
alter table workbooks add column if not exists round int not null default 1 check (round between 1 and 20);

create table if not exists workbook_units (
  id           uuid primary key default gen_random_uuid(),
  workbook_id  uuid not null references workbooks (id) on delete cascade,
  user_id      uuid not null default auth.uid() references profiles (id) on delete cascade,
  ord          int  not null check (ord between 0 and 199),
  name         text not null check (char_length(trim(name)) between 1 and 40),
  problem_from int  not null check (problem_from between 1 and 9999),
  problem_to   int  not null check (problem_to between 1 and 9999),
  page_from    int  check (page_from is null or page_from between 1 and 2000),
  page_to      int  check (page_to is null or page_to between 1 and 2000),
  answer_page  int  check (answer_page is null or answer_page between 1 and 2000),  -- 이 단원 해설이 시작하는 쪽
  topic_tag    text check (topic_tag is null or char_length(trim(topic_tag)) between 1 and 20),
  check (problem_from <= problem_to),
  check (page_from is null or page_to is null or page_from <= page_to)
);
create index if not exists workbook_units_wb_idx on workbook_units (workbook_id, ord);

-- 루틴·과제에 문제집과 하루 분량
alter table routines add column if not exists workbook_id uuid references workbooks (id) on delete set null;
alter table routines add column if not exists wb_mode text check (wb_mode is null or wb_mode in ('problems', 'pages'));
alter table routines add column if not exists wb_amount int check (wb_amount is null or wb_amount between 1 and 300);
alter table tasks add column if not exists workbook_id uuid references workbooks (id) on delete set null;
alter table tasks add column if not exists wb_mode text check (wb_mode is null or wb_mode in ('problems', 'pages'));
alter table tasks add column if not exists wb_amount int check (wb_amount is null or wb_amount between 1 and 300);
alter table tasks add column if not exists wb_from int check (wb_from is null or wb_from between 1 and 9999);     -- 끝낸 범위(문제 번호)
alter table tasks add column if not exists wb_to int check (wb_to is null or wb_to between 1 and 9999);
alter table tasks add column if not exists wb_page_to int check (wb_page_to is null or wb_page_to between 1 and 2000);
-- 실제로 푼 쪽의 시작 (2026-12-10 추가 — 쪽 분량은 쪽만 남기고 문제 번호를 짐작하지 않는다)
alter table tasks add column if not exists wb_page_from int check (wb_page_from is null or wb_page_from between 1 and 2000);
alter table tasks add column if not exists wb_graded boolean not null default false;                              -- 문제별 채점을 했는지
alter table tasks add column if not exists wb_round int check (wb_round is null or wb_round between 1 and 20);   -- 몇 회독 분량인지 (null = 1)
alter table tasks add column if not exists wb_direct boolean not null default false;                              -- 문제집 화면에서 바로 기록한 분량 (플래너 TASKS에 안 보임, 2026-12-21)
create index if not exists tasks_workbook_idx on tasks (workbook_id) where workbook_id is not null;

-- 단원마다 1번부터 다시 시작하는 문제집 (2026-12-23, 사용자: "어떤 문제집은 1,2,3,…1024번 쭉 이어지지만 어떤 문제집은
--   1단원 1~20번, 2단원 1~37번처럼 뚝뚝 끊어져") — 단원마다 1000칸짜리 번호 자리를 따로 준다.
--   num_offset = 그 단원의 자리(1000의 배수, 이어지는 문제집은 0). 저장하는 번호 = num_offset + 책에 적힌 번호,
--   화면은 「단원 이름 · 책에 적힌 번호」로 보여 준다. 자리는 단원을 만들 때 한 번 정하면 바뀌지 않아 기록이 어긋나지 않는다.
alter table workbook_units add column if not exists num_offset int not null default 0;
alter table workbook_units drop constraint if exists workbook_units_problem_from_check;
alter table workbook_units drop constraint if exists workbook_units_problem_to_check;
alter table workbook_units drop constraint if exists workbook_units_num_offset_check;
alter table workbook_units add constraint workbook_units_problem_from_check check (problem_from between 1 and 300999);
alter table workbook_units add constraint workbook_units_problem_to_check check (problem_to between 1 and 300999);
alter table workbook_units add constraint workbook_units_num_offset_check
  check (num_offset between 0 and 300000 and num_offset % 1000 = 0 and (num_offset = 0 or (problem_from > num_offset and problem_to < num_offset + 1000)));
alter table tasks drop constraint if exists tasks_wb_from_check;
alter table tasks drop constraint if exists tasks_wb_to_check;
alter table tasks add constraint tasks_wb_from_check check (wb_from is null or wb_from between 1 and 300999);
alter table tasks add constraint tasks_wb_to_check check (wb_to is null or wb_to between 1 and 300999);

-- 오답 복습 루틴 (2026-12-23, 사용자: "과제에서 문제집 오답을 루틴으로 추가할 수 있도록") — wb_mode 'review' =
--   그날 그 문제집의 복습할 문제를 푸는 과제(범위·채점 없음, 복습을 끝내면 앱이 완료로 표시)
alter table routines drop constraint if exists routines_wb_mode_check;
alter table routines add constraint routines_wb_mode_check check (wb_mode is null or wb_mode in ('problems', 'pages', 'review'));
alter table tasks drop constraint if exists tasks_wb_mode_check;
alter table tasks add constraint tasks_wb_mode_check check (wb_mode is null or wb_mode in ('problems', 'pages', 'review'));
create index if not exists routines_workbook_idx on routines (workbook_id) where workbook_id is not null;

create table if not exists review_items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references profiles (id) on delete cascade,
  workbook_id   uuid not null references workbooks (id) on delete cascade,
  number        int  not null check (number between 1 and 9999),
  unit_id       uuid references workbook_units (id) on delete set null,
  step          int  not null default 0 check (step between 0 and 30),
  ivl           int  not null default 1 check (ivl between 1 and 3650),   -- 지금 간격(일) — 지연 비율 = 지난 일수 ÷ 간격
  due           date not null,
  last_reviewed date,
  streak        int  not null default 0 check (streak between 0 and 100),
  lapses        int  not null default 0 check (lapses between 0 and 1000),
  state         text not null default 'active' check (state in ('active', 'graduated', 'suspended')),
  first_result  text check (first_result is null or first_result in ('tri', 'x')),
  cause         text check (cause is null or cause in ('concept', 'idea', 'calc', 'time')),
  created_at    timestamptz not null default now(),
  unique (workbook_id, number)
);
create index if not exists review_items_user_due_idx on review_items (user_id, state, due);

create table if not exists review_attempts (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references profiles (id) on delete cascade,
  workbook_id  uuid not null references workbooks (id) on delete cascade,
  item_id      uuid references review_items (id) on delete set null,
  number       int  not null check (number between 1 and 9999),
  kind         text not null check (kind in ('first', 'review')),
  result       text not null check (result in ('o', 'tri', 'x')),
  cause        text check (cause is null or cause in ('concept', 'idea', 'calc', 'time')),
  step         int  check (step is null or step between 0 and 30),       -- 재풀이 때의 단계 (단계별 ○ 비율)
  duration_sec int  check (duration_sec is null or duration_sec between 0 and 7200),
  day          date not null default (now() at time zone 'Asia/Seoul')::date,
  at           timestamptz not null default now()
);
create index if not exists review_attempts_user_idx on review_attempts (user_id, day);
-- 단원마다 다시 시작하는 번호 (위 num_offset)를 담을 수 있게 번호 상한을 늘린다 (2026-12-23)
alter table review_items drop constraint if exists review_items_number_check;
alter table review_items add constraint review_items_number_check check (number between 1 and 300999);
alter table review_attempts drop constraint if exists review_attempts_number_check;
alter table review_attempts add constraint review_attempts_number_check check (number between 1 and 300999);
-- 오답 정리 (2026-12-23): 첫 풀이에서 틀린 문제를 고쳤다고 표시한 때. 복습 일정과는 따로
alter table review_attempts add column if not exists fixed_at timestamptz;
-- 문제집 몇 회독에 푼 것인지 (2026-12-23, 사용자: "회독을 한 적도 없는데 회독은 왜 되어 있어?")
-- 같은 회독에 같은 문제를 다시 채점하면 앱이 앞 채점을 바꾼다 — 예전엔 같은 문제를 두 번 채점하면 2회독으로 잡혔다
alter table review_attempts add column if not exists round smallint;
alter table review_attempts drop constraint if exists review_attempts_round_check;
alter table review_attempts add constraint review_attempts_round_check check (round is null or round between 1 and 20);

create table if not exists review_settings (
  user_id       uuid primary key default auth.uid() references profiles (id) on delete cascade,
  daily_minutes int  not null default 40 check (daily_minutes between 10 and 300),
  notify        boolean not null default true,
  notify_time   time not null default '19:00',
  exam_school   boolean not null default true,    -- 목표 시험: 다음 학교 정기고사(내신)
  exam_suneung  boolean not null default true,    -- 목표 시험: 수능 — 둘 다 켜면 더 가까운 쪽
  updated_at    timestamptz not null default now()
);
-- 복습 간격 (2026-12-10 추가, 학생이 정함): 단계마다 며칠 뒤. 목록 뒤는 마지막 간격 × 2. 기본 = 설계서 1·7·21일
alter table review_settings add column if not exists intervals int[] not null default '{1,7,21}';
alter table review_settings drop constraint if exists review_settings_intervals_check;
alter table review_settings add constraint review_settings_intervals_check
  check (cardinality(intervals) between 1 and 8 and 1 <= all (intervals) and 365 >= all (intervals));
-- 틀린 문제를 몇 번 다시 풀면 끝낼지 (2026-12-23, 사용자: "1번 오답을 진행하면 2회독 이상을 원하지 않는 한 알림과 과제에서 빼 줘").
-- 1 = 한 번 고치면 끝(기본), 2~8 = 그만큼, 0 = 예전처럼 주기 끝까지(마지막 단계에서 ○ 두 번)
alter table review_settings add column if not exists review_times smallint not null default 1;
alter table review_settings drop constraint if exists review_settings_review_times_check;
alter table review_settings add constraint review_settings_review_times_check check (review_times between 0 and 8);

alter table workbooks enable row level security;
alter table workbook_units enable row level security;
alter table review_items enable row level security;
alter table review_attempts enable row level security;
alter table review_settings enable row level security;
revoke all on workbooks, workbook_units, review_items, review_attempts, review_settings from anon;
revoke truncate, trigger, references on workbooks, workbook_units, review_items, review_attempts, review_settings from authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['workbooks', 'workbook_units', 'review_items', 'review_attempts', 'review_settings'] loop
    execute format('drop policy if exists "내 것 조회" on %I', t);
    execute format('create policy "내 것 조회" on %I for select to authenticated using (auth.uid() = user_id)', t);
    execute format('drop policy if exists "내 것 추가" on %I', t);
    execute format('create policy "내 것 추가" on %I for insert to authenticated with check (auth.uid() = user_id)', t);
    execute format('drop policy if exists "내 것 수정" on %I', t);
    execute format('create policy "내 것 수정" on %I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('drop policy if exists "내 것 삭제" on %I', t);
    execute format('create policy "내 것 삭제" on %I for delete to authenticated using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- 문제집 30개
create or replace function workbooks_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select count(*) from workbooks where user_id = new.user_id) >= 30 then
    raise exception '문제집은 30개까지 등록할 수 있어요';
  end if;
  return new;
end $$;
revoke execute on function workbooks_guard() from public, anon, authenticated;
drop trigger if exists workbooks_guard on workbooks;
create trigger workbooks_guard before insert on workbooks for each row execute function workbooks_guard();

-- 단원: 내 문제집에만, 한 문제집 200개까지
create or replace function workbook_units_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from workbooks where id = new.workbook_id and user_id = new.user_id) then
    raise exception '내 문제집에만 단원을 넣을 수 있어요';
  end if;
  if tg_op = 'INSERT' and (select count(*) from workbook_units where workbook_id = new.workbook_id) >= 200 then
    raise exception '단원은 200개까지 넣을 수 있어요';
  end if;
  return new;
end $$;
revoke execute on function workbook_units_guard() from public, anon, authenticated;
drop trigger if exists workbook_units_guard on workbook_units;
create trigger workbook_units_guard before insert or update on workbook_units for each row execute function workbook_units_guard();

-- 복습 항목: 내 문제집, 진행 중 3000개까지
create or replace function review_items_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from workbooks where id = new.workbook_id and user_id = new.user_id) then
    raise exception '내 문제집의 문제만 복습에 넣을 수 있어요';
  end if;
  if tg_op = 'INSERT' and (select count(*) from review_items where user_id = new.user_id and state = 'active') >= 3000 then
    raise exception '복습할 문제가 너무 많아요 (3000개까지)';
  end if;
  return new;
end $$;
revoke execute on function review_items_guard() from public, anon, authenticated;
drop trigger if exists review_items_guard on review_items;
create trigger review_items_guard before insert or update on review_items for each row execute function review_items_guard();

-- 풀이 기록: 내 문제집, 오늘 날짜로만, 하루 1000개까지
create or replace function review_attempts_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    -- 고칠 수 있는 건 오답 정리(fixed_at)·원인뿐 (item_id는 복습 항목을 지울 때 FK가 비운다). 날짜·결과는 그대로
    new.user_id := old.user_id; new.workbook_id := old.workbook_id; new.number := old.number;
    new.kind := old.kind; new.result := old.result; new.day := old.day; new.at := old.at;
    new.step := old.step; new.duration_sec := old.duration_sec; new.round := old.round;
    return new;
  end if;
  new.day := (now() at time zone 'Asia/Seoul')::date;
  new.at := now();
  if not exists (select 1 from workbooks where id = new.workbook_id and user_id = new.user_id) then
    raise exception '내 문제집의 풀이만 기록할 수 있어요';
  end if;
  if (select count(*) from review_attempts where user_id = new.user_id and day = new.day) >= 1000 then
    raise exception '오늘은 더 기록할 수 없어요';
  end if;
  return new;
end $$;
revoke execute on function review_attempts_guard() from public, anon, authenticated;
drop trigger if exists review_attempts_guard on review_attempts;
create trigger review_attempts_guard before insert or update on review_attempts for each row execute function review_attempts_guard();

-- 루틴 ↔ 문제집: 내 문제집만, 과목은 문제집 과목으로, 분량 기본값, 인강 커리와는 같이 달지 않는다
create or replace function routines_workbook_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  v_subject text;
begin
  if new.workbook_id is null then
    new.wb_mode := null;
    new.wb_amount := null;
    return new;
  end if;
  select subject into v_subject from workbooks where id = new.workbook_id and user_id = new.user_id;
  if v_subject is null then
    raise exception '내 문제집만 고를 수 있어요';
  end if;
  new.subject := v_subject;
  new.wb_mode := coalesce(new.wb_mode, 'problems');
  new.wb_amount := coalesce(new.wb_amount, 10);
  new.course_id := null;
  return new;
end $$;
revoke execute on function routines_workbook_guard() from public, anon, authenticated;
drop trigger if exists routines_workbook_guard on routines;
create trigger routines_workbook_guard before insert or update on routines for each row execute function routines_workbook_guard();

-- 루틴이 만든 과제 → 루틴의 문제집·분량 (이름순으로 tasks_workbook_guard보다 먼저 돈다)
create or replace function tasks_workbook_from_routine() returns trigger
language plpgsql set search_path = public as $$
declare
  r routines;
begin
  if new.routine_id is null or new.workbook_id is not null then
    return new;
  end if;
  select * into r from routines where id = new.routine_id and user_id = new.user_id;
  if r.workbook_id is not null then
    new.workbook_id := r.workbook_id;
    new.wb_mode := r.wb_mode;
    new.wb_amount := r.wb_amount;
    new.detail := coalesce(new.detail, (select detail from workbooks where id = r.workbook_id));
  end if;
  return new;
end $$;
revoke execute on function tasks_workbook_from_routine() from public, anon, authenticated;
drop trigger if exists tasks_workbook_from_routine on tasks;
create trigger tasks_workbook_from_routine before insert on tasks for each row execute function tasks_workbook_from_routine();

-- 과제 ↔ 문제집: 내 문제집만, 과목은 문제집 과목, 인강·커리는 뗀다 (tasks_course_guard 다음에 돈다)
create or replace function tasks_workbook_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  v_subject text;
  v_round int;
begin
  if new.workbook_id is null then
    if tg_op = 'UPDATE' and old.workbook_id is not null then
      new.wb_mode := null;
      new.wb_amount := null;
      new.wb_from := null;
      new.wb_to := null;
      new.wb_page_to := null;
      new.wb_page_from := null;
      new.wb_round := null;
      new.wb_graded := false;
    end if;
    return new;
  end if;
  select subject, round into v_subject, v_round from workbooks where id = new.workbook_id and user_id = new.user_id;
  if v_subject is null then
    raise exception '내 문제집만 고를 수 있어요';
  end if;
  new.subject := v_subject;
  -- 회독: 새 과제·문제집을 바꾼 과제는 그 문제집의 지금 회독
  if new.wb_round is null or (tg_op = 'UPDATE' and new.workbook_id is distinct from old.workbook_id) then
    new.wb_round := v_round;
  end if;
  new.lecture := false;
  new.course_id := null;
  new.wb_mode := coalesce(new.wb_mode, 'problems');
  new.wb_amount := coalesce(new.wb_amount, 10);
  if new.wb_from is not null and new.wb_to is not null and new.wb_from > new.wb_to then
    raise exception '푼 범위를 확인해 주세요';
  end if;
  if new.wb_page_from is not null and new.wb_page_to is not null and new.wb_page_from > new.wb_page_to then
    raise exception '푼 쪽을 확인해 주세요';
  end if;
  return new;
end $$;
revoke execute on function tasks_workbook_guard() from public, anon, authenticated;
drop trigger if exists tasks_workbook_guard on tasks;
create trigger tasks_workbook_guard before insert or update on tasks for each row execute function tasks_workbook_guard();

-- 문제집을 다음 회독으로 넘기면 아직 안 끝낸 과제도 새 회독 분량으로
create or replace function workbooks_round_follow() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.round is distinct from old.round then
    update tasks set wb_round = new.round where workbook_id = new.id and user_id = new.user_id and not done;
  end if;
  return null;
end $$;
revoke execute on function workbooks_round_follow() from public, anon, authenticated;
drop trigger if exists workbooks_round_follow on workbooks;
create trigger workbooks_round_follow after update of round on workbooks for each row execute function workbooks_round_follow();

-- 루틴의 문제집·분량을 바꾸면 오늘부터의 안 끝낸 과제도 따라 바꾼다
create or replace function routines_workbook_follow() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.workbook_id is not distinct from old.workbook_id
     and new.wb_mode is not distinct from old.wb_mode
     and new.wb_amount is not distinct from old.wb_amount then
    return null;
  end if;
  update tasks t
  set workbook_id = new.workbook_id,
      wb_mode = new.wb_mode,
      wb_amount = new.wb_amount,
      subject = coalesce(new.subject, t.subject)
  where t.routine_id = new.id
    and t.user_id = new.user_id
    and not t.done
    and t.task_date >= (now() at time zone 'Asia/Seoul')::date;
  return null;
end $$;
revoke execute on function routines_workbook_follow() from public, anon, authenticated;
drop trigger if exists routines_workbook_follow on routines;
create trigger routines_workbook_follow after update on routines for each row execute function routines_workbook_follow();

-- ───────────────────────── 오답 복습 과제 자동으로 (2026-12-23) ─────────────────────────
-- 사용자: "오늘 3문제를 틀려서 3일 뒤에 오답해야 한다면 3일 뒤에 자동으로 과제에 복습이 생기는 거야".
-- 앱이 오늘 플래너를 읽을 때(materialize_routines 다음에) 부른다. 오늘(KST)만 만든다 — 지난날·앞날은 안 만듦.
-- 오늘까지 복습할 날이 된(밀린 것 포함) 문제가 있는 문제집마다 「<문제집> 오답 복습」 과제 하나.
-- 그날 그 문제집의 오답 복습 과제가 이미 있으면(루틴이 만든 것·직접 적은 것·지운 것(skipped) 모두) 안 만든다
-- → 학생이 지운 과제는 다시 안 생기고, 두 기기에서 같이 열어도 advisory lock으로 하나만.
-- 끝낸 문제(state graduated)·잠시 뺀 문제·보관한 문제집은 빼고, 「몇 번 다시 풀지」(review_times)를 다 채운 문제도 뺀다.
create or replace function materialize_reviews(p_date date) returns int
language plpgsql set search_path = public as $$
declare
  me uuid := auth.uid();
  n int;
  w record;
  made int := 0;
begin
  if me is null or p_date is distinct from (now() at time zone 'Asia/Seoul')::date then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtext('materialize_reviews:' || me::text));
  select review_times into n from review_settings where user_id = me;
  n := coalesce(n, 1);
  for w in
    select b.id, b.title
    from workbooks b
    where b.user_id = me
      and not b.archived
      and exists (
        select 1 from review_items i
        where i.workbook_id = b.id and i.user_id = me and i.state = 'active' and i.due <= p_date and (n = 0 or i.step < n)
      )
      and not exists (
        select 1 from tasks t
        where t.user_id = me and t.task_date = p_date and t.workbook_id = b.id and t.wb_mode = 'review'
      )
    order by b.created_at
  loop
    exit when (select count(*) from tasks where user_id = me and task_date = p_date) >= 30;
    begin
      insert into tasks (task_date, title, workbook_id, wb_mode, wb_amount)
      values (p_date, left(w.title, 52) || ' 오답', w.id, 'review', 1);
      made := made + 1;
    exception when others then
      exit;
    end;
  end loop;
  return made;
end $$;
revoke execute on function materialize_reviews(date) from public, anon;
grant execute on function materialize_reviews(date) to authenticated;

-- 오답 정리에서 「고쳤어요」를 눌러 둔 문제(그 문제의 마지막 첫 풀이에 fixed_at)는 한 번 고친 것으로 쳐서 끝으로.
-- 「몇 번 다시 풀지」가 1번(기본)인 학생만. 고침 표시는 이제 앱이 새로 남기지 않아서 여러 번 실행해도 같은 결과.
update review_items i
set state = 'graduated', step = greatest(i.step, 1)
where i.state = 'active'
  and coalesce((select s.review_times from review_settings s where s.user_id = i.user_id), 1) = 1
  and (
    select a.fixed_at from review_attempts a
    where a.user_id = i.user_id and a.workbook_id = i.workbook_id and a.number = i.number and a.kind = 'first'
    order by a.id desc limit 1
  ) is not null;

-- 같은 분량을 다시 채점해서 생긴 가짜 「또 틀림」(lapses) 지우기 (2026-12-23) — 아직 1회독인 문제집에서,
-- 다시 풀어서 틀린 적이 없는 문제만. 여러 번 실행해도 같다
update review_items i set lapses = 0
where i.lapses > 0
  and exists (select 1 from workbooks w where w.id = i.workbook_id and w.round = 1)
  and not exists (select 1 from review_attempts a where a.item_id = i.id and a.kind = 'review' and a.result <> 'o');
