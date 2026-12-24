"use client";

import { supabase } from "@/lib/supabase";
import { ETC, SUBJECTS, normalizeSubject, type RankedSubject, type Subject } from "@/lib/subjects";

/** sessions 테이블 한 행 (supabase/schema.sql) */
export type StudySession = {
  id: string;
  subject: Subject;
  started_at: string;
  ended_at: string | null;
  away_count: number;
  duration: number | null;
  /** 플래너 과제와 연결된 기록이면 그 과제 id */
  task_id: string | null;
  /** 기타 기록 이름 (예: 독서) */
  label: string | null;
  /** 세부 항목 (예: 미적분Ⅰ) */
  detail: string | null;
  /** 인강 — TIMETABLE에는 보이지만 공부 합계·순위에서 빠진다 */
  lecture: boolean;
  /** 직접 입력한 기록 (11-manual.sql, 06 전 DB에는 열이 없어 false) */
  manual?: boolean;
  /** 인강 기록이 이어 붙은 커리 (12-lectures.sql, 없으면 null) */
  course_id?: string | null;
};

/** 공부 합계·순위에 들어가는 기록인지 (기타·인강 제외 — 서버 규칙과 같게) */
export const isCounted = (s: Pick<StudySession, "subject" | "lecture">) => s.subject !== ETC && !s.lecture;

// supabase/schema.sql을 다시 실행하기 전 DB에는 뒤쪽 열이 없을 수 있다 → 앞에서부터 차례로 시도한다
const COLUMN_SETS = [
  "id, subject, started_at, ended_at, away_count, duration, task_id, label, detail, lecture, manual, course_id",
  "id, subject, started_at, ended_at, away_count, duration, task_id, label, detail, lecture, manual",
  "id, subject, started_at, ended_at, away_count, duration, task_id, label, detail, lecture",
  "id, subject, started_at, ended_at, away_count, duration, task_id, label",
  "id, subject, started_at, ended_at, away_count, duration, task_id",
  "id, subject, started_at, ended_at, away_count, duration",
];

type PgError = { code?: string } | null;
const isMissingColumn = (e: PgError) => e?.code === "42703";
const isMissingFunction = (e: PgError) => e?.code === "PGRST202";

/** task_id 열이 없는 예전 DB면 task_id 없이 다시 읽는다 */
async function selectSessions(build: (cols: string) => PromiseLike<{ data: unknown; error: PgError }>): Promise<StudySession[]> {
  let res = await build(COLUMN_SETS[0]);
  for (const cols of COLUMN_SETS.slice(1)) if (isMissingColumn(res.error)) res = await build(cols);
  if (res.error) throw res.error;
  return (res.data as StudySession[]).map(normalizeSession);
}

/** 예전 DB 값 정리: 열이 없으면 기본값, '한국사'→'역사', 옛 '인강' 과목→기타(이름 '인강') */
function normalizeSession(s: StudySession): StudySession {
  const raw = s.subject as string;
  return {
    ...s,
    subject: normalizeSubject(raw) ?? ETC,
    task_id: s.task_id ?? null,
    label: s.label ?? (raw === "인강" ? "인강" : null),
    detail: s.detail ?? (raw === "한국사" ? "한국사" : null),
    lecture: !!s.lecture,
    manual: !!s.manual,
    course_id: s.course_id ?? null,
  };
}

export type RankScope = "school" | "grade" | "class";
export type RankRow = {
  rank: number;
  nickname: string;
  grade: number;
  class_no: number;
  total_sec: number;
  studying: boolean;
  is_me: boolean;
  /** 칭호 기능(schema.sql)을 실행한 DB에서만 온다 */
  avatar?: string | null;
  title_name?: string | null;
  title_grade?: string | null;
  title_code?: string | null;
};

const MAX_SESSION_SEC = 4 * 3600; // 이보다 긴 세션은 합계에서 빠진다 (서버 규칙과 같게)

// ── 한국 시간 기준 날짜 경계 (UTC+9, 서머타임 없음) ──

const KST = 9 * 3600_000;
const DAY = 24 * 3600_000;

export function kstDayStart(t: number): number {
  return Math.floor((t + KST) / DAY) * DAY - KST;
}

/** 이번 주 월요일 0시 (한국 시간) — 순위가 초기화되는 시각 */
export function kstWeekStart(t: number): number {
  const day = kstDayStart(t);
  const dow = new Date(day + KST).getUTCDay(); // 0=일 … 6=토
  return day - ((dow + 6) % 7) * DAY;
}

// ── 서버 호출 ──

/** courseId = 인강을 이어 붙일 커리 (인강일 때만, lib/lectures.ts) */
export type StartOptions = { taskId?: string | null; detail?: string | null; lecture?: boolean; courseId?: string | null };

export async function startSession(subject: Subject, opts: StartOptions = {}): Promise<StudySession> {
  const sb = supabase();
  const taskId = opts.taskId ?? null;
  let { data, error } = await sb.rpc("start_session", {
    p_subject: subject,
    p_task_id: taskId,
    p_detail: opts.detail ?? null,
    p_lecture: !!opts.lecture,
  });
  // 06-subjects.sql을 실행하기 전 DB: 세부 항목·인강 없이 예전 방식으로 (과목 이름도 예전 것으로)
  if (isMissingFunction(error)) {
    const legacy = subject === "역사" ? "한국사" : subject;
    ({ data, error } = await sb.rpc("start_session", { p_subject: legacy, p_task_id: taskId }));
    // 그보다 더 예전 DB(과목만 받는 start_session)면 과제 없이
    if (isMissingFunction(error) && !taskId) ({ data, error } = await sb.rpc("start_session", { p_subject: legacy }));
  }
  if (error) throw error;
  const s = normalizeSession(data as StudySession);
  // 인강을 커리에 이어 붙인다 (12를 실행하기 전 DB면 조용히 건너뜀)
  if (opts.courseId && s.lecture) {
    const r = await sb.rpc("set_session_course", { p_session: s.id, p_course: opts.courseId });
    if (!r.error && r.data === true) s.course_id = opts.courseId;
  }
  return s;
}

/** endAt: 앱을 벗어난 순간처럼 지금보다 이른 종료 시각 (서버는 줄이는 쪽으로만 반영) */
export async function endSession(id: string, awayCount: number, endAt?: number): Promise<StudySession> {
  const { data, error } = await supabase().rpc("end_session", {
    p_session_id: id,
    p_away_count: awayCount,
    p_end_at: endAt ? new Date(endAt).toISOString() : null,
  });
  if (error) throw error;
  return normalizeSession(data as StudySession);
}

/** 이번 주 내 기록 (RLS로 내 것만 온다) */
export async function loadWeekSessions(now: number): Promise<StudySession[]> {
  return selectSessions((cols) =>
    supabase().from("sessions").select(cols).gte("started_at", new Date(kstWeekStart(now)).toISOString()).order("started_at"),
  );
}

/**
 * 하루(한국 날짜 0시~24시)에 걸친 내 기록. 플래너의 TIMETABLE·과제별 시간에 쓴다.
 * 전날 밤에 시작해 자정을 넘긴 세션도 칸을 칠할 수 있게 4시간 앞부터 가져온다.
 */
export async function loadDaySessions(dayStart: number): Promise<StudySession[]> {
  return selectSessions((cols) =>
    supabase()
      .from("sessions")
      .select(cols)
      .gte("started_at", new Date(dayStart - MAX_SESSION_SEC * 1000).toISOString())
      .lt("started_at", new Date(dayStart + DAY).toISOString())
      .order("started_at"),
  );
}

/**
 * 세션의 실제 초 (진행 중이면 지금까지).
 * 공부 과목은 4시간 넘으면 0 — 서버 합계 규칙과 같게. 기타는 순위와 상관없으니 하루(24시간)까지 센다.
 */
export function sessionSeconds(s: StudySession, now: number): number {
  const sec = s.ended_at ? (s.duration ?? 0) : Math.floor((now - Date.parse(s.started_at)) / 1000);
  const max = s.subject === ETC ? 24 * 3600 : MAX_SESSION_SEC;
  return sec >= 1 && sec <= max ? sec : 0;
}

/** since(ms) 이후에 시작한 내 기록 전부 (공부 통계용). 서버가 한 번에 1000줄까지라 나눠 받는다 */
export async function loadSessionsSince(since: number): Promise<StudySession[]> {
  const out: StudySession[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const page = await selectSessions((cols) =>
      supabase().from("sessions").select(cols).gte("started_at", new Date(since).toISOString()).order("started_at").range(from, from + 999),
    );
    out.push(...page);
    if (page.length < 1000) break;
  }
  return out;
}

// ── 기타 기록 (나만 보고 직접 고칠 수 있다. 순위에는 안 들어간다) ──

export async function loadEtcSessions(sinceDays = 30): Promise<StudySession[]> {
  const since = new Date(Date.now() - sinceDays * DAY).toISOString();
  return selectSessions((cols) =>
    supabase().from("sessions").select(cols).eq("subject", ETC).gte("started_at", since).order("started_at", { ascending: false }),
  );
}

export async function addEtcSession(label: string, startedAt: number, endedAt: number, taskId: string | null = null): Promise<void> {
  // sessions.user_id에는 기본값이 없어서(다른 표와 달리) 내 id를 직접 넣어야 RLS("기타 기록 추가")를 통과한다 — 2026-11-22 공개 전 점검에서 찾음
  const { data: auth } = await supabase().auth.getSession();
  const uid = auth.session?.user.id;
  if (!uid) throw new Error("로그인이 필요해요");
  const { error } = await supabase()
    .from("sessions")
    .insert({
      user_id: uid,
      subject: ETC,
      label: label.trim() || null,
      started_at: new Date(startedAt).toISOString(),
      ended_at: new Date(endedAt).toISOString(),
      ...(taskId ? { task_id: taskId } : {}),
    });
  if (error) throw error;
}

export async function updateEtcSession(id: string, patch: { label?: string | null; started_at?: string; ended_at?: string }): Promise<void> {
  const { error } = await supabase().from("sessions").update(patch).eq("id", id).eq("subject", ETC);
  if (error) throw error;
}

export async function deleteEtcSession(id: string): Promise<void> {
  const { error } = await supabase().from("sessions").delete().eq("id", id).eq("subject", ETC);
  if (error) throw error;
}

export async function getRanking(scope: RankScope, subject: RankedSubject | null): Promise<RankRow[]> {
  const { data, error } = await supabase().rpc("get_ranking", { p_scope: scope, p_subject: subject });
  if (error) throw error;
  return (data as RankRow[]).map((r) => ({ ...r, rank: Number(r.rank), total_sec: Number(r.total_sec) }));
}

// ── 합계 ──

export type StudySummary = {
  /** 공부 과목 합계 (기타·인강 제외) */
  todaySec: number;
  weekSec: number;
  /** 기타 타이머 합계 (순위·공부 합계와 따로) */
  todayEtcSec: number;
  weekEtcSec: number;
  /** 인강 합계 (공부 합계와 따로) */
  todayLectureSec: number;
  weekLectureSec: number;
  /** 과목별 공부 시간 (인강 제외). 기타 칸은 기타 합계 */
  todayBySubject: Record<Subject, number>;
  weekBySubject: Record<Subject, number>;
  /** 월~일 하루별 초 (기타 제외) */
  weekDays: number[];
};

const emptyBySubject = () => Object.fromEntries(SUBJECTS.map((s) => [s, 0])) as Record<Subject, number>;

/**
 * 이번 주 기록을 오늘/이번 주, 과목별로 더한다. 진행 중인 세션은 지금까지의 시간을 더한다.
 * 세션은 시작한 날에 넣는다 (서버의 순위 계산과 같은 기준).
 */
export function summarize(sessions: StudySession[], now: number): StudySummary {
  const dayStart = kstDayStart(now);
  const weekStart = kstWeekStart(now);
  const out: StudySummary = {
    todaySec: 0,
    weekSec: 0,
    todayEtcSec: 0,
    weekEtcSec: 0,
    todayLectureSec: 0,
    weekLectureSec: 0,
    todayBySubject: emptyBySubject(),
    weekBySubject: emptyBySubject(),
    weekDays: [0, 0, 0, 0, 0, 0, 0],
  };
  for (const s of sessions) {
    const start = Date.parse(s.started_at);
    const sec = sessionSeconds(s, now);
    if (start < weekStart || sec === 0) continue;
    const today = start >= dayStart;
    if (s.lecture) {
      // 인강은 TIMETABLE에만 보이고 공부 합계·과목별 시간에는 넣지 않는다
      out.weekLectureSec += sec;
      if (today) out.todayLectureSec += sec;
      continue;
    }
    out.weekBySubject[s.subject] += sec;
    if (today) out.todayBySubject[s.subject] += sec;
    if (s.subject === ETC) {
      // 기타는 순위·공부 합계에 넣지 않는다
      out.weekEtcSec += sec;
      if (today) out.todayEtcSec += sec;
      continue;
    }
    out.weekSec += sec;
    out.weekDays[Math.min(6, Math.floor((kstDayStart(start) - weekStart) / DAY))] += sec;
    if (today) out.todaySec += sec;
  }
  return out;
}

// ── 직접 입력 (11-manual.sql, 2026-11-22) — 전자기기 금지인 야자 시간에 공부한 걸 끝나고 "몇 시 몇 분~몇 시 몇 분"으로 넣는다 ──

export type ManualResult = "ok" | "invalid" | "future" | "range" | "too_short" | "too_long" | "overlap" | "daily_cap" | "limit";

export const MANUAL_MESSAGE: Record<Exclude<ManualResult, "ok">, string> = {
  invalid: "과목과 시간을 다시 확인해 주세요.",
  future: "아직 오지 않은 시간은 넣을 수 없어요.",
  range: "오늘과 어제 공부한 것만 넣을 수 있어요.",
  too_short: "1분 이상이어야 해요. 끝 시각이 시작보다 늦은지 확인해 주세요.",
  too_long: "한 번에 4시간까지 넣을 수 있어요. 나눠서 넣어 주세요.",
  overlap: "이미 기록된 시간과 겹쳐요. 아래 목록을 확인해 주세요.",
  daily_cap: "그날 공부 시간이 16시간을 넘게 돼요.",
  limit: "직접 입력은 하루 20개까지예요.",
};

/** 새벽(0~6시)인지 — 이때 넣는 밤 시각은 어젯밤 공부다 */
export const isLateNight = (now: number) => now - kstDayStart(now) < 6 * 3600_000;

/**
 * 날짜를 "오늘"로 두고 넣은 시각이 아직 안 왔는데 어젯밤 것이면 true (2026-12-25, 사용자: 00:47에 23:51~00:00을 넣었더니 "아직 오지 않은 시간").
 * 말없이 어제로 넣는 건 틀릴 수 없을 때만: 시작이 낮 12시 뒤이고 아직 안 왔으며,
 * 지금이 새벽이거나(00:47에 23:51~00:00), 저녁 6시 전에 자정을 넘긴 구간(15:00에 23:00~01:00)을 넣을 때.
 * 그 밖에(23:50에 23:51~00:00, 00:47에 00:30~01:30, 낮에 16:00~17:00)는 옮기지 않는다 — 화면이 물어본다.
 */
export function isLastNight(start: number, end: number, now: number): boolean {
  const day0 = kstDayStart(now);
  const hour = (now - day0) / 3600_000;
  const evening = start - day0 >= 12 * 3600_000 && start > now;
  return evening && end - DAY <= now + 60_000 && (isLateNight(now) || (hour < 18 && end >= day0 + DAY));
}

/** 순위·레벨·칭호에 들어가는 6과목 (인강 표시 가능). 시작·끝은 ms */
/** taskId = 플래너 과제와 이어 붙이기 (그 과제 시간으로 쌓인다) */
export async function addManualSession(
  subject: string,
  startedAt: number,
  endedAt: number,
  detail: string | null,
  lecture: boolean,
  taskId: string | null = null,
): Promise<ManualResult> {
  const args: Record<string, unknown> = {
    p_subject: subject,
    p_start: new Date(startedAt).toISOString(),
    p_end: new Date(endedAt).toISOString(),
    p_detail: detail,
    p_lecture: lecture,
  };
  if (taskId) args.p_task_id = taskId; // 과제 없으면 안 보낸다 → 11을 다시 실행하기 전 DB(예전 함수)에서도 된다
  const { data, error } = await supabase().rpc("add_manual_session", args);
  if (error) throw error;
  return data as ManualResult;
}

export async function deleteManualSession(id: string): Promise<boolean> {
  const { data, error } = await supabase().rpc("delete_manual_session", { p_id: id });
  if (error) throw error;
  return data === true;
}
