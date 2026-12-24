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
