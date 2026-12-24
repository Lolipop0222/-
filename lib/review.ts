"use client";

/**
 * 오답 복습 (2026-12-10) — 사용자가 준 「플래너 앱 복습 알림 시스템 설계서」를 그대로 옮긴 것.
 *   · 복습 단위 = 문제 하나. 첫 풀이에서 △·×인 문제만 복습 항목이 된다(○는 만들지 않음).
 *   · 간격 사다리: 단계 0 = 1일 → 1 = 7일 → 2 = 21일 → 3 이상 = 앞 간격 × 2 (설계값). 하루 미만 간격은 없다.
 *     간격은 복습 설정에서 학생이 바꿀 수 있다(review_settings.intervals, 2026-12-10) — 목록 뒤는 마지막 간격 × 2, 졸업 단계 = 마지막 간격 단계.
 *     ○ = 한 단계 위(마지막 간격 단계 이상에서 ○ 2번 연속이면 졸업), △ = 제자리(연속 성공 0), × = 단계 0(실패 수 +1, 3번이면 '개념부터 다시').
 *     같은 날 다시 풀면 기록만, 늦게 풀면 실제로 푼 날부터 계산.
 *   · 시험일 상한: 남은 일수 D에 r(D)를 곱함 (30일 이하 20%, 365일 7.5%, 사이는 로그 눈금) — 목표 시험은 내신·수능 중 켠 것의 가장 가까운 날.
 *     다음 복습일이 시험일을 넘으면 시험 전날로, 시험 14일 전부터는 졸업 못 한 항목을 모두 한 번 이상(마지막 점검).
 *   · 날짜 분산: 새 복습일을 간격의 ±10% 안에서 예약이 가장 적은 날로 (설계값).
 *   · 하루 예산(기본 40분) 안에서만, 지연 비율(지난 일수 ÷ 간격) 높은 순, 같으면 단계 낮은 것부터. 넘친 것은 내일로(초기화 안 함).
 *     밀린 양이 예산의 3일분을 넘으면 따라잡기 모드.
 *   · 과목끼리는 섞지 않고, 과목 안에서 topic_tag(없으면 단원)로 묶어 같은 묶음이 연달아 나오지 않게 섞는다. 카드에는 단원 이름을 숨긴다.
 */

import { examsForGrade, type Exam } from "@/lib/dday";
import { dayToYmd, ymdToDay } from "@/lib/lectures";
import { SUBJECTS, type RankedSubject } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";
import { notifyWorkbooks, type Workbook } from "@/lib/workbooks";

export type Result = "o" | "tri" | "x";
export type Cause = "concept" | "idea" | "calc" | "time";
export const RESULT_MARK: Record<Result, string> = { o: "○", tri: "△", x: "×" };
export const RESULT_NAME: Record<Result, string> = { o: "해결", tri: "애매", x: "실패" };
export const CAUSES: { key: Cause; label: string }[] = [
  { key: "concept", label: "개념 부족" },
  { key: "idea", label: "아이디어 부족" },
  { key: "calc", label: "계산 실수" },
  { key: "time", label: "시간 부족" },
];

export type ReviewItem = {
  id: string;
  workbook_id: string;
  number: number;
  unit_id: string | null;
  step: number;
  ivl: number;
  due: string; // "2026-12-11"
  last_reviewed: string | null;
  streak: number;
  lapses: number;
  state: "active" | "graduated" | "suspended";
  first_result: "tri" | "x" | null;
  cause: Cause | null;
  created_at: string;
};

export type Attempt = { workbook_id: string; number: number; kind: "first" | "review"; result: Result; step: number | null; duration_sec: number | null; day: string; cause: Cause | null; round?: number | null };

/** 열이 없는 예전 DB(13 이전 버전)인지 */
export const isMissingCol = (e: { code?: string } | null) => !!e && (e.code === "42703" || e.code === "PGRST204");

/**
 * 첫 풀이 정리 (2026-12-23, 사용자: "회독을 한 적도 없는데 회독은 왜 되어 있어?") — 같은 과제를 다시 채점하면 예전엔 첫 풀이가 한 번 더 쌓여
 * 2회독처럼 보였다. 회독 = 기록에 적힌 round(없으면 그 문제집이 아직 1회독이면 1, 아니면 그 문제의 몇 번째 첫 풀이),
 * 같은 회독 안에서 같은 문제를 또 채점했으면 마지막 것만 남긴다. 재풀이(kind review)는 그대로.
 */
export function cleanFirsts<T extends { workbook_id: string; number: number; kind: string; round?: number | null }>(list: T[], wbRound: (id: string) => number): (T & { round: number })[] {
  const nth = new Map<string, number>();
  const withRound = list.map((a) => {
    if (a.kind !== "first") return { ...a, round: a.round ?? 1 };
    const key = `${a.workbook_id}:${a.number}`;
    const k = (nth.get(key) ?? 0) + 1;
    nth.set(key, k);
    return { ...a, round: a.round ?? (wbRound(a.workbook_id) <= 1 ? 1 : k) };
  });
  const last = new Map<string, number>();
  withRound.forEach((a, i) => a.kind === "first" && last.set(`${a.workbook_id}:${a.number}:${a.round}`, i));
  return withRound.filter((a, i) => a.kind !== "first" || last.get(`${a.workbook_id}:${a.number}:${a.round}`) === i);
}

export type ReviewSettings = { daily_minutes: number; notify: boolean; notify_time: string; exam_school: boolean; exam_suneung: boolean; intervals: number[]; review_times: number };
/** 설계서 간격 1·7·21일 */
export const DEFAULT_INTERVALS = [1, 7, 21];
export const DEFAULT_SETTINGS: ReviewSettings = { daily_minutes: 40, notify: true, notify_time: "19:00", exam_school: true, exam_suneung: true, intervals: DEFAULT_INTERVALS, review_times: 1 };
/** 틀린 문제를 몇 번 다시 풀면 끝낼지 (2026-12-23) — 1~8, 0 = 주기 끝까지 */
export const cleanTimes = (v: unknown): number => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 8 ? (v as number) : 1);
export const timesText = (n: number) => (n === 0 ? "주기 끝까지" : `${n}번`);

// ───────────────────────── 간격 사다리 ─────────────────────────

/** 학생이 정한 간격 (2026-12-10 사용자 요청). 1~8개, 각 1~365일, 늘어나는 순서 */
export function cleanIntervals(v: unknown): number[] {
  const a = Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 365) : [];
  const out = [...new Set(a)].sort((x, y) => x - y).slice(0, 8);
  return out.length ? out : DEFAULT_INTERVALS;
}
/** 단계 → 간격(일). 목록 뒤는 마지막 간격 × 2 (설계서: 21일 뒤 ×2) */
export const baseInterval = (step: number, iv: number[] = DEFAULT_INTERVALS) => (step < iv.length ? iv[step] : Math.min(3650, iv[iv.length - 1] * 2 ** (step - iv.length + 1)));
/** 이 단계부터 ○ 2번 연속이면 졸업 (설계서: 마지막 간격 단계 = 단계 2) */
export const gradStep = (iv: number[] = DEFAULT_INTERVALS) => iv.length - 1;
export const intervalsText = (iv: number[]) => iv.map((d) => `${d}일`).join(" → ");

/** 시험까지 남은 일수 D → 간격 상한 (설계서 5절 계산식) */
export function capRatio(D: number): number {
  if (D <= 30) return 0.2;
  if (D <= 365) return 0.2 - (0.125 * Math.log(D / 30)) / Math.log(365 / 30);
  return 0.075;
}
export const capDays = (D: number) => Math.max(1, Math.floor(capRatio(D) * D));

export type Target = { name: string; day: number; kind: "school" | "suneung" };

/** 수능 = 11월 셋째 목요일 (발표 전 짐작). 올해 수능이 지났으면 내년 */
export function suneungDay(today: number): number {
  const y = new Date(today * 86_400_000).getUTCFullYear();
  for (const year of [y, y + 1]) {
    const first = Date.UTC(year, 10, 1);
    const dow = new Date(first).getUTCDay(); // 0=일
    const firstThu = 1 + ((4 - dow + 7) % 7);
    const day = Math.round(Date.UTC(year, 10, firstThu + 14) / 86_400_000);
    if (day > today) return day;
  }
  return today + 365;
}

/** 학교 정기고사(중간·기말 등)만 — 모의고사·학력평가·수능은 뺀다 */
const SCHOOL_EXAM = /고사|지필/;
const NOT_SCHOOL = /모의|학력|수학능력|수능/;

/** 켠 목표 시험 중 가장 가까운 것 (오늘 이후). 없으면 null = 상한 없이 사다리만 */
export function targetOf(s: ReviewSettings, exams: Exam[], grade: number | null, today: number): Target | null {
  const list: Target[] = [];
  if (s.exam_school) {
    const mine = grade ? examsForGrade(exams, grade) : exams;
    for (const e of mine) {
      if (!SCHOOL_EXAM.test(e.name) || NOT_SCHOOL.test(e.name)) continue;
      const d = ymdToDay(e.start);
      if (d > today) list.push({ name: e.name, day: d, kind: "school" });
    }
  }
  if (s.exam_suneung) list.push({ name: "수능", day: suneungDay(today), kind: "suneung" });
  list.sort((a, b) => a.day - b.day);
  return list[0] ?? null;
}

export const LAST_CHECK_DAYS = 14; // 시험 14일 전부터 마지막 점검 (설계값)
const SPREAD = 0.1; // ±10% (설계값)

/** 새 복습일 — 간격의 ±10% 안에서 예약이 가장 적은 날, 같으면 원래 날에 가까운 쪽. 시험이 있으면 시험 전날까지 */
export function spread(target: number, days: number, load: Map<number, number>, today: number, exam: Target | null): number {
  const w = Math.round(days * SPREAD);
  let best = target;
  let bestLoad = Infinity;
  for (let d = target - w; d <= target + w; d++) {
    if (d <= today) continue;
    const l = load.get(d) ?? 0;
    if (l < bestLoad || (l === bestLoad && Math.abs(d - target) < Math.abs(best - target))) {
      best = d;
      bestLoad = l;
    }
  }
  if (exam && best >= exam.day) best = Math.max(today + 1, exam.day - 1);
  return best;
}

/** 날짜별 예약 수 (진행 중 항목) */
export function dueLoad(items: ReviewItem[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const i of items) if (i.state === "active") m.set(ymdToDay(i.due), (m.get(ymdToDay(i.due)) ?? 0) + 1);
  return m;
}

export type ItemPatch = Pick<ReviewItem, "step" | "ivl" | "due" | "last_reviewed" | "streak" | "lapses" | "state">;

/** 재풀이 결과 → 항목의 새 상태. 같은 날 다시 푼 것이면 null (기록만) — 설계서 4절 의사 코드 */
export function onReview(item: ReviewItem, result: Result, today: number, exam: Target | null, load: Map<number, number>, iv: number[] = DEFAULT_INTERVALS, times = 0): ItemPatch | null {
  if (item.last_reviewed && ymdToDay(item.last_reviewed) === today) return null;
  let { step, streak, lapses } = item;
  // step = 마지막으로 틀린 뒤 맞힌(고친) 횟수. 정한 횟수(times)를 채우면 끝 → 과제·알림에서 빠진다 (2026-12-23)
  if (result === "o" && times > 0 && step + 1 >= times) {
    return { step: step + 1, ivl: item.ivl, due: item.due, last_reviewed: dayToYmd(today), streak: Math.min(100, streak + 1), lapses, state: "graduated" };
  }
  if (result === "o") {
    if (times === 0 && step >= gradStep(iv)) {
      streak += 1;
      if (streak >= 2) return { step, ivl: item.ivl, due: item.due, last_reviewed: dayToYmd(today), streak, lapses, state: "graduated" };
    }
    step += 1;
  } else if (result === "tri") {
    streak = 0;
  } else {
    step = 0;
    streak = 0;
    lapses += 1;
  }
  const cap = exam ? capDays(exam.day - today) : Infinity;
  const days = Math.max(1, Math.min(baseInterval(step, iv), cap));
  const due = spread(today + days, days, load, today, exam);
  return { step, ivl: days, due: dayToYmd(due), last_reviewed: dayToYmd(today), streak, lapses, state: "active" };
}

/** 첫 풀이에서 △·× → 단계 0, 첫 간격 뒤 (시험 전날까지, 그래도 하루 이상) */
export function firstDue(today: number, exam: Target | null, iv: number[] = DEFAULT_INTERVALS): string {
  let d = today + iv[0];
  if (exam && d >= exam.day) d = Math.max(today + 1, exam.day - 1);
  return dayToYmd(d);
}

/**
 * 간격을 바꿨을 때 진행 중 항목의 다음 복습일을 새 간격으로 다시 잡는다 — 마지막으로 푼 날(없으면 만든 날) + 새 간격(시험 상한).
 * 이미 지난 날이면 오늘로, 원래 밀려 있던 것은 그대로. 바뀐 것만 돌려준다.
 */
export function reschedule(items: ReviewItem[], today: number, exam: Target | null, iv: number[]): { id: string; ivl: number; due: string }[] {
  const out: { id: string; ivl: number; due: string }[] = [];
  for (const i of items) {
    if (i.state !== "active") continue;
    if (ymdToDay(i.due) < today) continue; // 이미 밀린 것은 그대로 (밀린 정도가 우선순위)
    // 마지막으로 푼 날, 없으면 만든 날 (한국 날짜)
    const from = i.last_reviewed ? ymdToDay(i.last_reviewed) : Math.floor((Date.parse(i.created_at) + 9 * 3_600_000) / 86_400_000);
    const step = Math.min(i.step, iv.length + 3);
    const cap = exam ? capDays(exam.day - from) : Infinity;
    const days = Math.max(1, Math.min(baseInterval(step, iv), cap));
    let due = Math.max(today, from + days);
    if (exam && due >= exam.day) due = Math.max(today, exam.day - 1);
    const ymd = dayToYmd(due);
    if (ymd !== i.due || days !== i.ivl) out.push({ id: i.id, ivl: days, due: ymd });
  }
  return out;
}

export async function applyReschedule(list: { id: string; ivl: number; due: string }[]): Promise<void> {
  for (let i = 0; i < list.length; i += 20) {
    const part = list.slice(i, i + 20);
    const res = await Promise.all(part.map((x) => supabase().from("review_items").update({ ivl: x.ivl, due: x.due }).eq("id", x.id)));
    const bad = res.find((r) => r.error);
    if (bad?.error) throw bad.error;
  }
  notifyWorkbooks();
}

// ───────────────────────── 오늘의 복습 목록 ─────────────────────────

export const DEFAULT_EST_SEC = 300; // 기록이 없으면 문제당 5분 (설계값)

/** 과목별 문제당 예상 시간 = 최근 재풀이 시간의 중앙값 */
export function estimates(attempts: Attempt[], wbs: Map<string, Workbook>): Map<RankedSubject, number> {
  const by = new Map<RankedSubject, number[]>();
  for (const a of attempts) {
    if (a.kind !== "review" || !a.duration_sec || a.duration_sec < 10) continue;
    const s = wbs.get(a.workbook_id)?.subject;
    if (!s) continue;
    const l = by.get(s) ?? [];
    l.push(a.duration_sec);
    by.set(s, l);
  }
  const out = new Map<RankedSubject, number>();
  for (const [s, l] of by) {
    const r = l.slice(-50).sort((a, b) => a - b);
    out.set(s, r[Math.floor(r.length / 2)]);
  }
  return out;
}

export type QueueItem = ReviewItem & { wb: Workbook; subject: RankedSubject; est: number; overdue: number; lastCheck: boolean };
export type Queue = {
  /** 오늘 낼 것 — 과목별로 묶고 과목 안에서 섞은 순서 */
  bySubject: { subject: RankedSubject; items: QueueItem[] }[];
  count: number;
  estSec: number;
  /** 예산을 넘쳐 내일로 넘긴 것 */
  overflow: number;
  /** 오늘 낼 수 있는 전체(밀린 것 포함) */
  dueTotal: number;
  catchUp: boolean;
  lastCheck: boolean;
};

export function buildQueue(items: ReviewItem[], wbs: Map<string, Workbook>, today: number, s: ReviewSettings, exam: Target | null, est: Map<RankedSubject, number>, doneToday = 0): Queue {
  const lastCheck = !!exam && exam.day - today <= LAST_CHECK_DAYS && exam.day > today;
  const windowStart = exam ? exam.day - LAST_CHECK_DAYS : 0;
  const due: QueueItem[] = [];
  for (const i of items) {
    if (i.state !== "active") continue;
    const wb = wbs.get(i.workbook_id);
    if (!wb || wb.archived) continue;
    const dueDay = ymdToDay(i.due);
    const lr = i.last_reviewed ? ymdToDay(i.last_reviewed) : null;
    if (lr === today) continue; // 오늘 이미 푼 것
    const inCheck = lastCheck && (lr === null || lr < windowStart);
    if (dueDay > today && !inCheck) continue;
    due.push({ ...i, wb, subject: wb.subject, est: est.get(wb.subject) ?? DEFAULT_EST_SEC, overdue: Math.max(0, today - dueDay) / Math.max(1, i.ivl), lastCheck: inCheck });
  }
  // 우선순위: 마지막 점검에서 아직 안 나온 것 → 지연 비율 높은 순 → 단계 낮은 순
  due.sort((a, b) => Number(b.lastCheck) - Number(a.lastCheck) || b.overdue - a.overdue || a.step - b.step);
  const budget = s.daily_minutes * 60;
  const picked: QueueItem[] = [];
  let used = 0;
  // 오늘 이미 푼 만큼 예산에서 뺀다
  const spent = doneToday;
  for (const q of due) {
    if (picked.length > 0 && used + q.est + spent > budget) break;
    if (picked.length === 0 && spent >= budget) break;
    picked.push(q);
    used += q.est;
  }
  const dueSec = due.reduce((a, q) => a + q.est, 0);
  const bySubject = SUBJECTS.filter((x): x is RankedSubject => x !== "기타")
    .map((subject) => ({ subject, items: interleave(picked.filter((q) => q.subject === subject)) }))
    .filter((g) => g.items.length > 0);
  return { bySubject, count: picked.length, estSec: used, overflow: due.length - picked.length, dueTotal: due.length, catchUp: dueSec > 3 * budget, lastCheck };
}

/** 같은 묶음(topic_tag, 없으면 단원)이 연달아 나오지 않게 — 설계서 6절 */
export function interleave(items: QueueItem[]): QueueItem[] {
  const keyOf = (q: QueueItem) => {
    const u = q.wb.units.find((x) => q.number >= x.problem_from && q.number <= x.problem_to);
    return u?.topic_tag ? `t:${u.topic_tag}` : `u:${u?.id ?? q.workbook_id}`;
  };
  const groups = new Map<string, QueueItem[]>();
  for (const it of items) {
    const k = keyOf(it);
    groups.set(k, [...(groups.get(k) ?? []), it]);
  }
  const out: QueueItem[] = [];
  let last: string | null = null;
  while (groups.size > 0) {
    const keys = [...groups.keys()].sort((a, b) => groups.get(b)!.length - groups.get(a)!.length);
    const pick = keys.find((k) => k !== last) ?? keys[0];
    const g = groups.get(pick)!;
    out.push(g.shift()!);
    if (g.length === 0) groups.delete(pick);
    last = pick;
  }
  return out;
}

/** 앞으로 days일 동안 날짜별 복습 수 (알림용) — 오늘은 밀린 것 포함, 예산을 넘으면 예산만큼 */
export function forecast(items: ReviewItem[], wbs: Map<string, Workbook>, today: number, s: ReviewSettings, exam: Target | null, est: Map<RankedSubject, number>, days = 14) {
  const out: { day: string; count: number; minutes: number; by: Partial<Record<RankedSubject, number>> }[] = [];
  for (let k = 0; k < days; k++) {
    const d = today + k;
    // 그날 기준으로 다시 계산 (앞날은 지금 예약만 보고)
    const q = buildQueue(
      // 앞날은 지금 예약 그대로 — 그 전까지 안 풀면 밀린 것도 그날 나온다고 보고 (앱을 열면 다시 계산)
      items.filter((i) => k === 0 || ymdToDay(i.due) <= d || (exam && exam.day - d <= LAST_CHECK_DAYS)),
      wbs,
      d,
      s,
      exam,
      est,
    );
    const by: Partial<Record<RankedSubject, number>> = {};
    for (const g of q.bySubject) by[g.subject] = g.items.length;
    out.push({ day: dayToYmd(d), count: q.count, minutes: Math.round(q.estSec / 60), by });
  }
  return out;
}

// ───────────────────────── 서버 ─────────────────────────

const ITEM_COLS = "id, workbook_id, number, unit_id, step, ivl, due, last_reviewed, streak, lapses, state, first_result, cause, created_at";

export async function loadItems(): Promise<ReviewItem[]> {
  const out: ReviewItem[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await supabase().from("review_items").select(ITEM_COLS).order("created_at").range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as ReviewItem[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const ATTEMPT_COLS = "workbook_id, number, kind, result, step, duration_sec, day, cause";
export async function loadAttempts(sinceYmd: string): Promise<Attempt[]> {
  const q = (cols: string) => supabase().from("review_attempts").select(cols).gte("day", sinceYmd).order("id").limit(5000);
  let { data, error } = await q(`${ATTEMPT_COLS}, round`);
  if (isMissingCol(error)) ({ data, error } = await q(ATTEMPT_COLS));
  if (error) throw error;
  return (data ?? []) as unknown as Attempt[];
}

export async function loadSettings(): Promise<ReviewSettings> {
  const cols = "daily_minutes, notify, notify_time, exam_school, exam_suneung";
  let { data, error } = await supabase().from("review_settings").select(`${cols}, intervals, review_times`).maybeSingle();
  // 13을 다시 실행하기 전 DB: 간격·횟수 열 없음 → 기본값
  if (error && (error.code === "42703" || error.code === "PGRST204")) ({ data, error } = await supabase().from("review_settings").select(`${cols}, intervals`).maybeSingle());
  if (error && (error.code === "42703" || error.code === "PGRST204")) ({ data, error } = await supabase().from("review_settings").select(cols).maybeSingle());
  if (error) throw error;
  if (!data) return DEFAULT_SETTINGS;
  const d = data as Partial<ReviewSettings> & ReviewSettings;
  return { ...d, notify_time: String(d.notify_time).slice(0, 5), intervals: cleanIntervals(d.intervals), review_times: cleanTimes(d.review_times ?? 1) };
}

/** 저장. 간격 열이 없는 DB면 간격 없이 저장하고 false (간격은 13을 다시 실행해야 저장됨) */
export async function saveSettings(s: ReviewSettings): Promise<boolean> {
  const row = { ...s, intervals: cleanIntervals(s.intervals), review_times: cleanTimes(s.review_times), updated_at: new Date().toISOString() };
  let { error } = await supabase().from("review_settings").upsert(row, { onConflict: "user_id" });
  let ivSaved = true;
  const old = (e: typeof error) => !!e && (e.code === "42703" || e.code === "PGRST204");
  if (old(error)) {
    const { review_times: _t, ...noTimes } = row;
    void _t;
    ({ error } = await supabase().from("review_settings").upsert(noTimes, { onConflict: "user_id" }));
    ivSaved = false;
    if (old(error)) {
      const { intervals: _i, ...rest } = noTimes;
      void _i;
      ({ error } = await supabase().from("review_settings").upsert(rest, { onConflict: "user_id" }));
    }
  }
  if (error) throw error;
  notifyWorkbooks();
  return ivSaved;
}

export type Graded = { number: number; result: Result; cause: Cause | null };

/**
 * 하루 분량 채점 — 과제를 끝내고 실제로 푼 범위를 남기고, 문제마다 첫 풀이를 기록하고, △·×는 복습 항목을 만든다.
 * graded = 문제별 결과 (빈 배열이면 "채점은 나중에" — 범위만 남김)
 */
export async function finishTask(
  task: { id: string; workbook_id: string; wb_round?: number | null },
  wb: Workbook,
  range: { from: number | null; to: number | null; pageFrom: number | null; pageTo: number | null },
  graded: Graded[] | null,
  today: number,
  exam: Target | null,
  existing: ReviewItem[],
  iv: number[] = DEFAULT_INTERVALS,
): Promise<void> {
  const sb = supabase();
  const row = { done: true, wb_from: range.from, wb_to: range.to, wb_page_from: range.pageFrom, wb_page_to: range.pageTo, wb_graded: !!graded };
  let { error } = await sb.from("tasks").update(row).eq("id", task.id);
  if (error && (error.code === "42703" || error.code === "PGRST204")) {
    const { wb_page_from: _p, ...rest } = row;
    void _p;
    ({ error } = await sb.from("tasks").update(rest).eq("id", task.id));
  }
  if (error) throw error;
  if (graded && graded.length) {
    const round = task.wb_round ?? wb.round ?? 1;
    const unitFor = (n: number) => wb.units.find((u) => n >= u.problem_from && n <= u.problem_to)?.id ?? null;
    // 같은 회독에 이미 채점한 문제를 다시 채점(체크를 풀었다가 다시, 같은 분량을 두 번 기록) → 앞 채점을 바꾼다 (2026-12-23)
    const old = await loadFirsts(wb, graded[0].number, graded[graded.length - 1].number, round);
    const prevWrong = new Set([...old.values()].filter((r) => r.result !== "o").map((r) => r.number));
    const same = (g: Graded) => {
      const p = old.get(g.number);
      return !!p && p.result === g.result && (g.result === "o" || p.cause === g.cause);
    };
    const changed = graded.filter((g) => old.has(g.number) && !same(g)).map((g) => old.get(g.number)!.id);
    for (let i = 0; i < changed.length; i += 200) {
      const r = await sb.from("review_attempts").delete().in("id", changed.slice(i, i + 200));
      if (r.error) throw r.error;
    }
    const mine = existing.filter((i) => i.workbook_id === wb.id);
    const byNo = new Map(mine.map((i) => [i.number, i]));
    const items = graded
      .filter((g) => g.result !== "o" && !byNo.has(g.number))
      .map((g) => ({ workbook_id: wb.id, number: g.number, unit_id: unitFor(g.number), step: 0, ivl: iv[0], due: firstDue(today, exam, iv), first_result: g.result, cause: g.cause }));
    if (items.length) {
      const r = await sb.from("review_items").insert(items);
      if (r.error) throw r.error;
    }
    for (const g of graded) {
      const it = byNo.get(g.number);
      if (!it || same(g)) continue; // 채점이 그대로면 오답도 그대로
      let r;
      if (prevWrong.has(g.number) && it.step === 0 && !it.last_reviewed) {
        // 아직 오답 전인 문제의 채점을 고친 것: 틀림 → 틀림은 표시만 바꾸고, 틀림 → ○는 오답 목록에서 뺀다
        if (g.result !== "o") r = await sb.from("review_items").update({ first_result: g.result, ...(g.cause ? { cause: g.cause } : {}) }).eq("id", it.id);
        else r = await sb.from("review_items").delete().eq("id", it.id);
      } else if (g.result !== "o") {
        // 이미 오답 목록에 있던 문제를 새로 또 틀림(문제집 회독 등) → 끝냈거나 쉬던 것도 오답부터 다시
        r = await sb
          .from("review_items")
          .update({ state: "active", step: 0, streak: 0, ivl: iv[0], due: firstDue(today, exam, iv), last_reviewed: null, lapses: Math.min(1000, it.lapses + 1), first_result: g.result, ...(g.cause ? { cause: g.cause } : {}) })
          .eq("id", it.id);
      } else continue;
      if (r.error) throw r.error;
    }
    const attempts = graded.filter((g) => !same(g)).map((g) => ({ workbook_id: wb.id, number: g.number, kind: "first", result: g.result, cause: g.result === "o" ? null : g.cause, round }));
    for (let i = 0; i < attempts.length; i += 300) {
      let r = await sb.from("review_attempts").insert(attempts.slice(i, i + 300));
      if (isMissingCol(r.error)) r = await sb.from("review_attempts").insert(attempts.slice(i, i + 300).map(({ round: _r, ...x }) => (void _r, x)));
      if (r.error) throw r.error;
    }
  }
  notifyWorkbooks();
}

/** 이번 회독에 이미 채점한 첫 풀이 (문제마다 마지막 것). 회독 열이 비어 있으면 아직 1회독인 문제집에서만 같은 회독으로 본다 */
async function loadFirsts(wb: Workbook, from: number, to: number, round: number) {
  type Row = { id: number; number: number; result: Result; cause: Cause | null; round?: number | null };
  const q = (cols: string) => supabase().from("review_attempts").select(cols).eq("workbook_id", wb.id).eq("kind", "first").gte("number", from).lte("number", to).order("id");
  let { data, error } = await q("id, number, result, cause, round");
  if (isMissingCol(error)) ({ data, error } = await q("id, number, result, cause"));
  if (error) throw error;
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => (r.round ?? ((wb.round ?? 1) <= 1 ? 1 : null)) === round);
  return new Map(rows.map((r) => [r.number, r]));
}

/** 끝낸 과제를 다시 안 끝낸 것으로 (채점한 것은 범위를 남겨 둔다) */
export async function undoTask(task: { id: string; wb_graded: boolean }): Promise<void> {
  const patch = task.wb_graded ? { done: false } : { done: false, wb_from: null, wb_to: null, wb_page_from: null, wb_page_to: null };
  let { error } = await supabase().from("tasks").update(patch).eq("id", task.id);
  if (error && (error.code === "42703" || error.code === "PGRST204")) ({ error } = await supabase().from("tasks").update({ done: false, ...(task.wb_graded ? {} : { wb_from: null, wb_to: null, wb_page_to: null }) }).eq("id", task.id));
  if (error) throw error;
  notifyWorkbooks();
}

/** 재풀이 결과 저장 → 새 상태 (같은 날이면 기록만) */
export async function recordReview(
  item: ReviewItem,
  result: Result,
  cause: Cause | null,
  durationSec: number | null,
  today: number,
  exam: Target | null,
  load: Map<number, number>,
  iv: number[] = DEFAULT_INTERVALS,
  times = 0,
): Promise<ItemPatch | null> {
  const sb = supabase();
  const patch = onReview(item, result, today, exam, load, iv, times);
  const a = await sb.from("review_attempts").insert({
    workbook_id: item.workbook_id,
    item_id: item.id,
    number: item.number,
    kind: "review",
    result,
    cause: result === "o" ? null : cause,
    step: item.step,
    duration_sec: durationSec === null ? null : Math.max(0, Math.min(7200, Math.round(durationSec))),
  });
  if (a.error) throw a.error;
  if (patch) {
    const u = await sb.from("review_items").update({ ...patch, ...(result !== "o" && cause ? { cause } : {}) }).eq("id", item.id);
    if (u.error) throw u.error;
  }
  notifyWorkbooks();
  return patch;
}

/** 잠시 빼기·다시 넣기 (설계서의 suspended) */
export async function setItemState(id: string, state: ReviewItem["state"]): Promise<void> {
  const { error } = await supabase().from("review_items").update({ state }).eq("id", id);
  if (error) throw error;
  notifyWorkbooks();
}

export const UNGRADED_DAYS = 7; // 채점하지 않은 분량은 7일 뒤 한 번 알리고, 그 뒤에는 복습을 만들지 않는다 (설계값)

/** 재풀이 뒤 고른 오답 원인 (선택) */
export async function setItemCause(id: string, cause: Cause | null): Promise<void> {
  const { error } = await supabase().from("review_items").update({ cause }).eq("id", id);
  if (error) throw error;
}

// ───────────────────────── 오답 정리 (2026-12-23) ─────────────────────────
// 사용자: "오답을 눌렀을 때 몇일차에 푼 문제들을 쭉 나열하고 오답한 문제를 클릭해서 고쳤다고 표시",
// 이어서 "1번 오답을 진행한 경우에는 2회독 이상을 원하지 않는 한 알림과 과제에 추가하는 시스템을 빼 줘".
// 고침 = 그 문제를 ○로 다시 푼 것(복습 카드 ○와 같음) → 정해 둔 횟수(review_times, 기본 1)를 채우면 끝(graduated)이라
// 과제·알림에서 빠지고, 아직이면 다음 간격 뒤에 다시 나온다. 첫 풀이 기록은 푼 날(N일차)로 묶는 데만 쓴다.

export type WbAttempt = { id: number; number: number; kind: "first" | "review"; result: Result; cause: Cause | null; day: string; round?: number | null };
export type FirstAttempt = WbAttempt;
export type WrongDay = {
  day: string;
  /** 그 회독 안에서 몇 번째로 푼 날 */
  nth: number;
  round: number;
  from: number;
  to: number;
  solved: number;
  wrong: WbAttempt[];
};

/** 한 문제집의 풀이 기록 전부 (첫 풀이·재풀이) */
export async function loadWbAttempts(wbId: string): Promise<WbAttempt[]> {
  const out: WbAttempt[] = [];
  let withRound = true;
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await supabase()
      .from("review_attempts")
      .select(withRound ? "id, number, kind, result, cause, day, round" : "id, number, kind, result, cause, day")
      .eq("workbook_id", wbId)
      .order("id")
      .range(from, from + 999);
    if (isMissingCol(error) && withRound) {
      withRound = false;
      from -= 1000;
      continue;
    }
    if (error) throw error;
    out.push(...((data ?? []) as unknown as WbAttempt[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** 첫 풀이를 푼 날짜별로 묶기 (최근 날이 먼저). 회독 = 문제집 회독(cleanFirsts), 같은 회독에 다시 채점한 건 마지막 것만 */
export function wrongDays(list: WbAttempt[], wbRound = 1): WrongDay[] {
  const byDay = new Map<string, { round: number; all: WbAttempt[] }>();
  for (const a of cleanFirsts(list.map((x) => ({ ...x, workbook_id: "" })), () => wbRound)) {
    if (a.kind !== "first") continue;
    const round = a.round;
    const g = byDay.get(a.day) ?? { round: 0, all: [] };
    g.round = Math.max(g.round, round);
    g.all.push(a);
    byDay.set(a.day, g);
  }
  const days = [...byDay.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1));
  const nthInRound = new Map<number, number>();
  const out: WrongDay[] = days.map(([day, g]) => {
    const nth = (nthInRound.get(g.round) ?? 0) + 1;
    nthInRound.set(g.round, nth);
    const nums = g.all.map((a) => a.number);
    const wrong = g.all.filter((a) => a.result !== "o").sort((a, b) => a.number - b.number);
    return { day, nth, round: g.round, from: Math.min(...nums), to: Math.max(...nums), solved: new Set(nums).size, wrong };
  });
  return out.reverse();
}

const PATCH_KEYS = ["step", "ivl", "due", "last_reviewed", "streak", "lapses", "state"] as const;
export const patchOf = (i: ReviewItem): ItemPatch => Object.fromEntries(PATCH_KEYS.map((k) => [k, i[k]])) as ItemPatch;

/** 고쳤어요 = ○로 다시 푼 것. 오늘 이미 다시 푼 문제면 아무것도 안 함(patch null) */
export async function fixItem(
  item: ReviewItem,
  today: number,
  exam: Target | null,
  load: Map<number, number>,
  iv: number[],
  times: number,
): Promise<{ patch: ItemPatch | null; attemptId: number | null }> {
  const patch = onReview(item, "o", today, exam, load, iv, times);
  if (!patch) return { patch: null, attemptId: null };
  const sb = supabase();
  const a = await sb
    .from("review_attempts")
    .insert({ workbook_id: item.workbook_id, item_id: item.id, number: item.number, kind: "review", result: "o", cause: null, step: item.step, duration_sec: null })
    .select("id")
    .single();
  if (a.error) throw a.error;
  const u = await sb.from("review_items").update(patch).eq("id", item.id);
  if (u.error) throw u.error;
  notifyWorkbooks();
  return { patch, attemptId: (a.data as { id: number }).id };
}

/** 잘못 누른 고침 되돌리기 — 고치기 전 상태(prev)가 있으면 그대로, 없으면(다른 날 연 화면) 한 단계 되돌려 오늘 다시 풀 문제로 */
export async function unfixItem(item: ReviewItem, prev: ItemPatch | null, attemptId: number | null, today: number): Promise<ItemPatch> {
  const sb = supabase();
  const back: ItemPatch = prev ?? {
    step: Math.max(0, item.step - 1),
    ivl: item.ivl,
    due: dayToYmd(today),
    last_reviewed: null,
    streak: Math.max(0, item.streak - 1),
    lapses: item.lapses,
    state: "active",
  };
  const u = await sb.from("review_items").update(back).eq("id", item.id);
  if (u.error) throw u.error;
  let id = attemptId;
  if (id === null) {
    const r = await sb.from("review_attempts").select("id").eq("item_id", item.id).eq("kind", "review").eq("result", "o").eq("day", dayToYmd(today)).order("id", { ascending: false }).limit(1);
    id = (r.data?.[0] as { id: number } | undefined)?.id ?? null;
  }
  if (id !== null) await sb.from("review_attempts").delete().eq("id", id);
  notifyWorkbooks();
  return back;
}

/** 정한 횟수를 이미 채운 문제(예전 규칙으로 남아 있던 것·횟수를 줄인 경우)를 끝으로 — 과제·알림에서 빠지게 */
export async function settleItems(items: ReviewItem[], times: number): Promise<string[]> {
  if (times <= 0) return [];
  const ids = items.filter((i) => i.state === "active" && i.step >= times).map((i) => i.id);
  for (let k = 0; k < ids.length; k += 200) {
    const { error } = await supabase().from("review_items").update({ state: "graduated" }).in("id", ids.slice(k, k + 200));
    if (error) throw error;
  }
  return ids;
}
