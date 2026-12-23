/**
 * 틀린 문제 분석 (2026-12-10, 사용자: "어디 단원에서 많이 틀리고, 어떤 요인으로 많이 틀리고, 회독마다 정답률은 어떻게 변하고").
 * 풀이 기록(review_attempts)과 복습 항목(review_items)만으로 계산한다 — 문제 본문은 없다.
 *   · 회독 = 같은 문제의 k번째 '처음 풀이'(kind first) — 문제집을 처음부터 다시 풀면 2회독
 *   · 복습 회차 = 같은 문제의 k번째 재풀이(kind review)
 */

import { dayToYmd, ymdToDay } from "@/lib/lectures";
import { CAUSES, cleanFirsts, isMissingCol, type Attempt, type Cause, type Result, type ReviewItem } from "@/lib/review";
import { NO_UNIT, isRealUnit, unitOf, type Workbook } from "@/lib/workbooks";

export type Tally = { o: number; tri: number; x: number };
const zero = (): Tally => ({ o: 0, tri: 0, x: 0 });
export const tallyN = (t: Tally) => t.o + t.tri + t.x;
/** ○ 비율 (0~1), 없으면 null */
export const okRate = (t: Tally) => (tallyN(t) ? t.o / tallyN(t) : null);

export type UnitRow = { key: string; name: string; wb: Workbook; t: Tally; rate: number; causes: Record<Cause, number> };
export type RoundRow = {
  round: number;
  t: Tally;
  avgSec: number | null;
  /** 회독만: 지난 회독에 △·×였던 문제 중 이번 회독에 다시 푼 것(prev)과 ○로 바뀐 것(ok), ○였다가 이번에 틀린 것(slip / of) */
  carry?: { prev: number; ok: number; was: number; slip: number };
};
export type WeekRow = { start: number; t: Tally };
export type HardRow = { wb: Workbook; number: number; unit: string | null; x: number; tri: number; tries: number; item: ReviewItem | null };
export type CauseRow = { key: Cause | "none"; label: string; n: number; again: number; items: number };

export type Analysis = {
  /** 채점한 문제 수(서로 다른 문제) */
  problems: number;
  firstTally: Tally;
  reviewTally: Tally;
  passes: RoundRow[];
  reviews: RoundRow[];
  units: UnitRow[];
  causes: CauseRow[];
  weeks: WeekRow[];
  funnel: { wrong: number; reviewed: number; fixed: number; graduated: number };
  hard: HardRow[];
  active: number;
  graduated: number;
};

/** 월요일 시작 주 (날짜 번호) */
const weekStart = (d: number) => d - ((((d + 4) % 7) + 6) % 7);

export function analyze(wbs: Map<string, Workbook>, items: ReviewItem[], attempts: Attempt[], only: string | null, today: number): Analysis {
  const pick = (id: string) => (only ? id === only : true) && wbs.has(id);
  // 같은 회독에 다시 채점한 첫 풀이는 마지막 것만, 회독은 기록의 round로 (2026-12-23)
  const A = cleanFirsts(attempts.filter((a) => pick(a.workbook_id)), (id) => wbs.get(id)?.round ?? 1);
  const I = items.filter((i) => pick(i.workbook_id));

  const firstCount = new Map<string, number>();
  const reviewCount = new Map<string, number>();
  const passes = new Map<number, { t: Tally; sec: number[] }>();
  const reviews = new Map<number, { t: Tally; sec: number[] }>();
  const units = new Map<string, UnitRow>();
  const causeN = new Map<Cause | "none", number>();
  const weeks = new Map<number, Tally>();
  const perProblem = new Map<string, { x: number; tri: number; tries: number; reviewed: boolean; fixed: boolean; firsts: Result[] }>();
  const firstTally = zero();
  const reviewTally = zero();

  for (const a of A) {
    const wb = wbs.get(a.workbook_id)!;
    const key = `${a.workbook_id}:${a.number}`;
    const p = perProblem.get(key) ?? { x: 0, tri: 0, tries: 0, reviewed: false, fixed: false, firsts: [] as Result[] };
    p.tries += 1;
    if (a.result === "x") p.x += 1;
    if (a.result === "tri") p.tri += 1;
    const r = a.result as Result;
    if (a.kind === "first") {
      const k = a.round;
      firstCount.set(key, Math.max(k, firstCount.get(key) ?? 0));
      const row = passes.get(k) ?? { t: zero(), sec: [] };
      row.t[r] += 1;
      passes.set(k, row);
      firstTally[r] += 1;
      p.firsts.push(r);
      // 단원
      const u = unitOf(wb, a.number);
      const uk = `${wb.id}:${!isRealUnit(u) || !u ? "-" : u.id}`;
      const ur = units.get(uk) ?? { key: uk, name: u && isRealUnit(u) ? u.name : NO_UNIT, wb, t: zero(), rate: 0, causes: { concept: 0, idea: 0, calc: 0, time: 0 } };
      ur.t[r] += 1;
      if (r !== "o" && a.cause) ur.causes[a.cause] += 1;
      units.set(uk, ur);
      // 주별 첫 정답률
      const w = weekStart(ymdToDay(a.day));
      const wt = weeks.get(w) ?? zero();
      wt[r] += 1;
      weeks.set(w, wt);
    } else {
      const k = (reviewCount.get(key) ?? 0) + 1;
      reviewCount.set(key, k);
      const row = reviews.get(k) ?? { t: zero(), sec: [] };
      row.t[r] += 1;
      if (a.duration_sec && a.duration_sec >= 10) row.sec.push(a.duration_sec);
      reviews.set(k, row);
      reviewTally[r] += 1;
      p.reviewed = true;
      if (r === "o") p.fixed = true;
    }
    if (r !== "o") causeN.set(a.cause ?? "none", (causeN.get(a.cause ?? "none") ?? 0) + 1);
    perProblem.set(key, p);
  }

  const avg = (l: number[]) => (l.length ? Math.round(l.reduce((s, x) => s + x, 0) / l.length) : null);
  const rows = (m: Map<number, { t: Tally; sec: number[] }>) =>
    [...m.entries()].sort((a, b) => a[0] - b[0]).map(([round, v]) => ({ round, t: v.t, avgSec: avg(v.sec) }));

  for (const u of units.values()) u.rate = tallyN(u.t) ? (u.t.x + u.t.tri) / tallyN(u.t) : 0;

  // 원인별: 몇 번 나왔나 + 그 원인으로 남은 복습 문제 중 다시 틀린(lapses ≥ 1) 비율
  const causes: CauseRow[] = [...CAUSES.map((c) => ({ key: c.key as Cause | "none", label: c.label })), { key: "none" as const, label: "안 고름" }].map((c) => {
    const its = I.filter((i) => (c.key === "none" ? !i.cause : i.cause === c.key));
    return { ...c, n: causeN.get(c.key) ?? 0, items: its.length, again: its.filter((i) => i.lapses > 0).length };
  });

  // 최근 12주
  const nowW = weekStart(today);
  const weekRows: WeekRow[] = [];
  for (let k = 11; k >= 0; k--) {
    const s = nowW - k * 7;
    weekRows.push({ start: s, t: weeks.get(s) ?? zero() });
  }
  while (weekRows.length > 1 && tallyN(weekRows[0].t) === 0) weekRows.shift();

  const hard: HardRow[] = [...perProblem.entries()]
    .filter(([, p]) => p.x + p.tri >= 2)
    .map(([k, p]) => {
      const [wid, n] = k.split(":");
      const wb = wbs.get(wid)!;
      const number = Number(n);
      return { wb, number, unit: unitOf(wb, number)?.name ?? null, x: p.x, tri: p.tri, tries: p.tries, item: I.find((i) => i.workbook_id === wid && i.number === number) ?? null };
    })
    .sort((a, b) => b.x - a.x || b.tri - a.tri || a.number - b.number)
    .slice(0, 8);

  const probs = [...perProblem.entries()];
  const passRows: RoundRow[] = rows(passes).map((row) => {
    if (row.round < 2) return row;
    const k = row.round - 1;
    let prev = 0, ok = 0, was = 0, slip = 0;
    for (const [, p] of probs) {
      if (p.firsts.length <= k) continue;
      if (p.firsts[k - 1] !== "o") {
        prev += 1;
        if (p.firsts[k] === "o") ok += 1;
      } else {
        was += 1;
        if (p.firsts[k] !== "o") slip += 1;
      }
    }
    return { ...row, carry: { prev, ok, was, slip } };
  });
  return {
    problems: firstCount.size,
    firstTally,
    reviewTally,
    passes: passRows,
    reviews: rows(reviews),
    units: [...units.values()].filter((u) => tallyN(u.t) > 0).sort((a, b) => b.rate - a.rate || tallyN(b.t) - tallyN(a.t)),
    causes,
    weeks: weekRows,
    funnel: {
      wrong: I.length,
      reviewed: probs.filter(([k, p]) => p.reviewed && I.some((i) => `${i.workbook_id}:${i.number}` === k)).length,
      fixed: probs.filter(([k, p]) => p.fixed && I.some((i) => `${i.workbook_id}:${i.number}` === k)).length,
      graduated: I.filter((i) => i.state === "graduated").length,
    },
    hard,
    active: I.filter((i) => i.state === "active").length,
    graduated: I.filter((i) => i.state === "graduated").length,
  };
}

/** 원인별 한 줄 처방 */
export const CAUSE_TIP: Record<Cause | "none", string> = {
  concept: "개념서에서 그 단원 정의·공식을 먼저 다시 보고, 예제부터 풀어 보세요.",
  idea: "해설의 첫 줄(풀이 방향)만 보고 다시 시도해 보세요. 같은 유형을 모아 풀면 실마리가 익숙해져요.",
  calc: "식을 한 줄에 하나씩 쓰고, 답을 내기 전에 단위·부호를 검산하는 습관을 들여 보세요.",
  time: "문제마다 제한 시간을 정해 두고 풀어 보세요. 막히면 표시만 하고 넘어갔다 돌아오기.",
  none: "틀린 이유를 고르면 어떤 약점인지 더 정확히 보여 드려요.",
};

export const weekLabel = (start: number) => {
  const d = dayToYmd(start);
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
};

/** 모든 풀이 기록 (1000줄씩, 2만 줄까지) */
export async function loadAllAttempts(): Promise<Attempt[]> {
  const { supabase } = await import("@/lib/supabase");
  const out: Attempt[] = [];
  let withRound = true;
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await supabase()
      .from("review_attempts")
      .select(`workbook_id, number, kind, result, step, duration_sec, day, cause${withRound ? ", round" : ""}`)
      .order("id")
      .range(from, from + 999);
    if (isMissingCol(error) && withRound) {
      withRound = false;
      from -= 1000;
      continue;
    }
    if (error) throw error;
    out.push(...((data ?? []) as unknown as Attempt[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}
