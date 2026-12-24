/**
 * 플래너 — 그날의 과제(TASKS), 데일리 루틴, COMMENT/MEMO, TIMETABLE.
 * 테이블은 supabase/schema.sql의 tasks · routines · planner_days. 모두 RLS로 내 것만 읽고 쓴다.
 */
import { kstToday } from "@/lib/dday";
import { supabase } from "@/lib/supabase";
import { isCounted, sessionSeconds, type StudySession } from "@/lib/study";
import { normalizeSubject, type Subject } from "@/lib/subjects";

export type Task = {
  id: string;
  task_date: string; // "2026-11-05"
  title: string;
  subject: Subject | null;
  /** 세부 항목 (예: 미적분Ⅰ) */
  detail: string | null;
  /** 인강 — 이 과제로 잰 시간은 TIMETABLE에만 보이고 공부 합계에서 빠진다 */
  lecture: boolean;
  done: boolean;
  routine_id: string | null;
  /** 인강 커리 (12-lectures.sql) — 달면 과목·인강이 커리에 맞춰지고, 이 과제로 잰 시간이 커리 인강 시간이 된다 */
  course_id?: string | null;
  /** 문제집 (13-workbooks.sql) — 하루 분량(문제·쪽)과, 끝내고 채점한 실제 범위 */
  workbook_id?: string | null;
  wb_mode?: "problems" | "pages" | "review" | null;
  wb_amount?: number | null;
  wb_from?: number | null;
  wb_to?: number | null;
  wb_page_to?: number | null;
  wb_page_from?: number | null;
  wb_round?: number | null;
  wb_graded?: boolean;
};

export type TaskExtra = {
  detail?: string | null;
  lecture?: boolean;
  courseId?: string | null;
  /** 문제집 (13) — 달면 과목은 문제집 과목, 인강·커리는 꺼진다 (DB 트리거 tasks_workbook_guard도 맞춤) */
  wb?: { workbookId: string; subject: Subject; detail?: string | null; mode: "problems" | "pages" | "review"; amount: number } | null;
};
export type TaskPatch = Partial<Pick<Task, "title" | "subject" | "done" | "detail" | "lecture" | "course_id" | "workbook_id" | "wb_mode" | "wb_amount" | "wb_from" | "wb_to" | "wb_page_from" | "wb_page_to" | "wb_graded">>;

/** course_id = 인강 커리 (12-lectures.sql) — 달면 이 루틴이 만드는 과제에 커리가 붙는다 */
export type Routine = {
  id: string;
  title: string;
  subject: Subject | null;
  weekdays: number[];
  active: boolean;
  course_id?: string | null;
  /** 문제집 (13-workbooks.sql) — 달면 이 루틴이 만드는 과제가 "하루 N문제/N쪽"이 된다 */
  workbook_id?: string | null;
  wb_mode?: "problems" | "pages" | "review" | null;
  wb_amount?: number | null;
};
export type PlannerDay = { comment: string; memo: string };

// 06-subjects 조각 전 DB에는 detail·lecture 열이 없다 → 없으면 예전 열로 다시
const TASK_COLS_WB2: string = "id, task_date, title, subject, detail, lecture, done, routine_id, course_id, workbook_id, wb_mode, wb_amount, wb_from, wb_to, wb_page_from, wb_page_to, wb_round, wb_graded, wb_direct";
const TASK_COLS_WB: string = "id, task_date, title, subject, detail, lecture, done, routine_id, course_id, workbook_id, wb_mode, wb_amount, wb_from, wb_to, wb_page_from, wb_page_to, wb_round, wb_graded";
const TASK_COLS_WB1: string = "id, task_date, title, subject, detail, lecture, done, routine_id, course_id, workbook_id, wb_mode, wb_amount, wb_from, wb_to, wb_page_to, wb_graded";
const TASK_COLS_COURSE: string = "id, task_date, title, subject, detail, lecture, done, routine_id, course_id";
const TASK_COLS: string = "id, task_date, title, subject, detail, lecture, done, routine_id";
const TASK_COLS_OLD: string = "id, task_date, title, subject, done, routine_id";
const isMissingColumn = (e: unknown) => ["42703", "PGRST204"].includes((e as { code?: string } | null)?.code ?? "");

function normalizeTask(t: Task): Task {
  return { ...t, subject: normalizeSubject(t.subject), detail: t.detail ?? ((t.subject as string) === "한국사" ? "한국사" : null), lecture: !!t.lecture, course_id: t.course_id ?? null };
}
const DAY_MS = 86_400_000;

/** "2026-11-05" → 그날 0시(한국 시간)의 ms */
export function kstDateStart(date: string): number {
  return Date.parse(`${date}T00:00:00+09:00`);
}

export function addDays(date: string, n: number): string {
  return new Date(kstDateStart(date) + n * DAY_MS + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 플래너 테이블이 아직 없을 때 (supabase/schema.sql을 다시 실행하기 전) */
export function isPlannerMissing(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === "PGRST205" || code === "PGRST202" || code === "42P01";
}

// ── 과제 ──

/** 그날 과제. 먼저 데일리 루틴을 그날 과제로 넣는다 (이미 있거나 그날만 지운 것은 건너뜀) */
export async function loadTasks(date: string): Promise<Task[]> {
  const sb = supabase();
  const m = await sb.rpc("materialize_routines", { p_date: date });
  if (m.error) throw m.error;
  // 오늘 다시 풀 차례가 된 틀린 문제가 있는 문제집마다 「오답 복습」 과제 (2026-12-23, 서버는 오늘만 만든다). 13 전 DB면 함수가 없어 건너뜀
  if (date === kstToday()) {
    const r = await sb.rpc("materialize_reviews", { p_date: date });
    if (r.error && !isPlannerMissing(r.error)) throw r.error;
    // 새로 만들었으면 문제집 데이터(useReview)도 다시 읽게 — 오답 정리·알림이 그 과제를 알도록
    if (!r.error && Number(r.data) > 0 && typeof window !== "undefined") window.dispatchEvent(new Event("dp-workbooks-changed"));
  }
  let res = await sb.from("tasks").select(TASK_COLS_WB2).eq("task_date", date).eq("skipped", false).order("created_at");
  if (isMissingColumn(res.error)) res = await sb.from("tasks").select(TASK_COLS_WB).eq("task_date", date).eq("skipped", false).order("created_at");
  if (isMissingColumn(res.error)) res = await sb.from("tasks").select(TASK_COLS_WB1).eq("task_date", date).eq("skipped", false).order("created_at");
  if (isMissingColumn(res.error)) res = await sb.from("tasks").select(TASK_COLS_COURSE).eq("task_date", date).eq("skipped", false).order("created_at");
  if (isMissingColumn(res.error)) res = await sb.from("tasks").select(TASK_COLS).eq("task_date", date).eq("skipped", false).order("created_at");
  if (isMissingColumn(res.error)) res = await sb.from("tasks").select(TASK_COLS_OLD).eq("task_date", date).eq("skipped", false).order("created_at");
  if (res.error) throw res.error;
  // 문제집 화면에서 바로 기록한 분량(wb_direct)은 플래너 할 일이 아니다
  return (res.data as unknown as (Task & { wb_direct?: boolean })[]).filter((t) => !t.wb_direct).map(normalizeTask);
}

export async function addTask(date: string, title: string, subject: Subject | null, extra: TaskExtra = {}): Promise<Task> {
  const sb = supabase();
  const row: Record<string, unknown> = { task_date: date, title: title.trim(), subject, detail: extra.detail ?? null, lecture: !!extra.lecture && !!subject && subject !== "기타" };
  if (extra.wb) {
    // 문제집 분량 과제 — 13 전 DB면 오류를 그대로 (문제집이 있다는 건 13이 있다는 뜻)
    const w = extra.wb;
    const r = await sb
      .from("tasks")
      .insert({ ...row, subject: w.subject, detail: w.detail ?? null, lecture: false, workbook_id: w.workbookId, wb_mode: w.mode, wb_amount: w.amount })
      .select(TASK_COLS_WB1)
      .single();
    if (r.error) throw r.error;
    return normalizeTask(r.data as unknown as Task);
  }
  let res = extra.courseId
    ? await sb.from("tasks").insert({ ...row, course_id: extra.courseId }).select(TASK_COLS_COURSE).single()
    : await sb.from("tasks").insert(row).select(TASK_COLS).single();
  if (extra.courseId && isMissingColumn(res.error)) res = await sb.from("tasks").insert(row).select(TASK_COLS).single();
  if (isMissingColumn(res.error)) {
    // 예전 DB: 세부 항목·인강 없이 저장 (과목 이름도 예전 것으로)
    res = await sb.from("tasks").insert({ task_date: date, title: row.title, subject: subject === "역사" ? "한국사" : subject }).select(TASK_COLS_OLD).single();
  }
  if (res.error) throw res.error;
  return normalizeTask(res.data as unknown as Task);
}

export async function updateTask(id: string, patch: TaskPatch): Promise<void> {
  const sb = supabase();
  let { error } = await sb.from("tasks").update(patch).eq("id", id);
  if (isMissingColumn(error) && "wb_page_from" in patch) {
    // 13을 다시 실행하기 전 DB: 쪽 시작 없이
    const { wb_page_from: _p, ...rest } = patch;
    void _p;
    patch = rest;
    ({ error } = await sb.from("tasks").update(patch).eq("id", id));
  }
  if (isMissingColumn(error) && "course_id" in patch) {
    // 12를 실행하기 전 DB: 커리 없이
    const { course_id: _c, ...rest } = patch;
    void _c;
    ({ error } = await sb.from("tasks").update(rest).eq("id", id));
  }
  if (isMissingColumn(error)) {
    const { detail: _d, lecture: _l, course_id: _c2, ...old } = patch;
    void _c2;
    void _d;
    void _l;
    if (Object.keys(old).length === 0) return;
    ({ error } = await sb.from("tasks").update(old).eq("id", id));
  }
  if (error) throw error;
}

/**
 * 루틴에서 온 과제는 그날만 숨긴다 (지우면 다음에 플래너를 열 때 다시 생기므로).
 * 오답 복습 과제도 숨긴다 — 자동으로 생긴 것이라 지우면 다시 생긴다 (2026-12-23)
 */
export async function removeTask(task: Task): Promise<void> {
  const q = supabase().from("tasks");
  const hide = !!task.routine_id || (task.wb_mode === "review" && !!task.workbook_id);
  const { error } = hide ? await q.update({ skipped: true }).eq("id", task.id) : await q.delete().eq("id", task.id);
  if (error) throw error;
}

// ── COMMENT / MEMO ──

export async function loadDay(date: string): Promise<PlannerDay> {
  const { data, error } = await supabase().from("planner_days").select("comment, memo").eq("day", date).maybeSingle();
  if (error) throw error;
  return { comment: data?.comment ?? "", memo: data?.memo ?? "" };
}

export async function saveDay(date: string, patch: Partial<PlannerDay>): Promise<void> {
  const { error } = await supabase().from("planner_days").upsert({ day: date, ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id,day" });
  if (error) throw error;
}

// ── 데일리 루틴 ──

const ROUTINE_COLS: string = "id, title, subject, weekdays, active";
const ROUTINE_COLS_COURSE: string = "id, title, subject, weekdays, active, course_id";
const ROUTINE_COLS_WB: string = "id, title, subject, weekdays, active, course_id, workbook_id, wb_mode, wb_amount";
const normalizeRoutine = (r: Routine): Routine => ({ ...r, subject: normalizeSubject(r.subject), course_id: r.course_id ?? null });

export async function listRoutines(): Promise<Routine[]> {
  const sb = supabase();
  let res = await sb.from("routines").select(ROUTINE_COLS_WB).order("created_at");
  // 13을 실행하기 전 DB: 문제집 열 없이
  if (isMissingColumn(res.error)) res = await sb.from("routines").select(ROUTINE_COLS_COURSE).order("created_at");
  // 12를 실행하기 전 DB: 커리 열 없이
  if (isMissingColumn(res.error)) res = await sb.from("routines").select(ROUTINE_COLS).order("created_at");
  if (res.error) throw res.error;
  return (res.data as unknown as Routine[]).map(normalizeRoutine);
}

export type RoutineWorkbook = { workbookId: string; mode: "problems" | "pages" | "review"; amount: number };

/** 루틴을 바꾸면 — 복습 알림(ReviewNotifySync)이 그 요일 문제집 분량을 다시 계산 */
export const ROUTINES_CHANGED = "dp-routines-changed";
const routinesChanged = () => typeof window !== "undefined" && window.dispatchEvent(new Event(ROUTINES_CHANGED));

export async function addRoutine(title: string, subject: Subject | null, weekdays: number[], courseId: string | null = null, wb: RoutineWorkbook | null = null): Promise<Routine> {
  const sb = supabase();
  const row = { title: title.trim(), subject, weekdays };
  if (wb) {
    // 문제집 루틴 — 과목은 서버(routines_workbook_guard)가 문제집 과목으로 맞춘다
    const r = await sb.from("routines").insert({ ...row, workbook_id: wb.workbookId, wb_mode: wb.mode, wb_amount: wb.amount }).select(ROUTINE_COLS_WB).single();
    if (r.error) throw r.error;
    routinesChanged();
    return normalizeRoutine(r.data as unknown as Routine);
  }
  let res = courseId
    ? await sb.from("routines").insert({ ...row, course_id: courseId }).select(ROUTINE_COLS_COURSE).single()
    : await sb.from("routines").insert(row).select(ROUTINE_COLS).single();
  if (courseId && isMissingColumn(res.error)) res = await sb.from("routines").insert(row).select(ROUTINE_COLS).single();
  if (res.error) throw res.error;
  routinesChanged();
  return normalizeRoutine(res.data as unknown as Routine);
}

/** 커리를 바꾸면 서버(routines_course_follow)가 오늘부터의 안 끝낸 과제도 따라 바꾼다 */
export async function updateRoutine(id: string, patch: Partial<Omit<Routine, "id">>): Promise<void> {
  const { error } = await supabase().from("routines").update(patch).eq("id", id);
  if (error) throw error;
  routinesChanged();
}

export async function deleteRoutine(id: string): Promise<void> {
  const { error } = await supabase().from("routines").delete().eq("id", id);
  if (error) throw error;
  routinesChanged();
}

// ── 시간 계산 ──

/** 그날(0시~24시) 시작한 기록만 — 홈의 "오늘 공부"와 같은 기준 (TOTAL TIME은 기타 제외) */
function startedOn(s: StudySession, dayStart: number) {
  const t = Date.parse(s.started_at);
  return t >= dayStart && t < dayStart + DAY_MS;
}

/** TOTAL TIME: 공부 합계 (기타·인강 제외) */
export function totalSeconds(sessions: StudySession[], dayStart: number, now: number): number {
  return sessions.filter((s) => isCounted(s) && startedOn(s, dayStart)).reduce((sum, s) => sum + sessionSeconds(s, now), 0);
}

/** 과제별 공부 시간 (taskId → 초) */
export function secondsByTask(sessions: StudySession[], dayStart: number, now: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of sessions) {
    if (s.task_id && startedOn(s, dayStart)) out.set(s.task_id, (out.get(s.task_id) ?? 0) + sessionSeconds(s, now));
  }
  return out;
}

/** TIMETABLE 줄 순서: 종이 플래너처럼 6시부터 다음 날 새벽 5시까지 (같은 날의 0~5시는 맨 아래) */
export const TIMETABLE_HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5];
const CELL_MS = 10 * 60_000;

/** TIMETABLE 칸 하나에 채워지는 조각 — 10분 칸 안에서 공부한 구간만큼 (왼쪽 = 칸 시작 시각 기준) */
export type CellFill = { subject: Subject; lecture: boolean; left: number; width: number; live: boolean; key: string };

/**
 * 10분 칸마다 공부한 구간을 그대로 칠한다. [줄][칸 0~5] → 조각들 (left·width는 0~1).
 * 진행 중인 기록은 지금까지만 칠해져서, 시간이 흐르면 칸이 왼쪽부터 서서히 차오른다.
 * 인강은 빗금으로 (공부 합계에는 안 들어가지만 TIMETABLE에는 보인다). 기타도 보인다.
 */
export function timetableFills(sessions: StudySession[], dayStart: number, now: number): CellFill[][][] {
  const spans = sessions
    .filter((s) => sessionSeconds(s, now) > 0 || !s.ended_at)
    .map((s) => ({
      id: s.id,
      subject: s.subject,
      lecture: s.lecture,
      from: Date.parse(s.started_at),
      to: s.ended_at ? Date.parse(s.ended_at) : now,
      live: !s.ended_at,
    }))
    .filter((sp) => sp.to > sp.from);

  return TIMETABLE_HOURS.map((h) =>
    Array.from({ length: 6 }, (_, c) => {
      const cellFrom = dayStart + h * 3600_000 + c * CELL_MS;
      const cellTo = cellFrom + CELL_MS;
      const out: CellFill[] = [];
      for (const sp of spans) {
        const from = Math.max(cellFrom, sp.from);
        const to = Math.min(cellTo, sp.to);
        if (to <= from) continue;
        out.push({
          subject: sp.subject,
          lecture: sp.lecture,
          left: (from - cellFrom) / CELL_MS,
          width: (to - from) / CELL_MS,
          live: sp.live && to === now,
          key: sp.id,
        });
      }
      return out;
    }),
  );
}
