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
