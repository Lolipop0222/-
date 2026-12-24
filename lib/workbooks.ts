"use client";

/**
 * 문제집 (2026-12-10, supabase/parts/13-workbooks.sql) — 목차(단원)·단원별 문제 번호/쪽 범위·해설 쪽.
 * 루틴에 문제집과 하루 분량(문제 수 또는 쪽 수)을 달면 그 루틴의 과제가 "이어서 풀기"로 범위를 정한다:
 *   다음 분량 = 지금까지 끝낸 곳(끝낸 과제의 wb_to·wb_page_to 중 가장 뒤) 다음부터. 덜 풀었으면(30문제 중 20문제) 푼 곳까지만 남기고 나머지는 다음 분량으로.
 *   쪽 분량은 쪽만 — 쪽 안의 문제 번호는 짐작하지 않고 채점할 때 학생이 적는다.
 *   과제를 끝내면 실제로 푼 범위를 과제에 남기고(wb_from~wb_to), 채점(문제별 ○△×)을 하면 복습이 생긴다(lib/review.ts).
 */

import { useEffect, useState } from "react";
import { normalizeSubject, type RankedSubject } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";

/** problems = 하루 N문제 · pages = 하루 N쪽 · review = 그 문제집 오답 복습 (2026-12-23, 범위·채점 없음) */
export type WbMode = "problems" | "pages" | "review";

export type Unit = {
  id?: string;
  ord: number;
  name: string;
  problem_from: number;
  problem_to: number;
  page_from: number | null;
  page_to: number | null;
  /** 이 단원 해설이 시작하는 쪽 */
  answer_page: number | null;
  /** 다른 문제집의 같은 유형을 묶는 태그 (복습 섞기에 씀) */
  topic_tag: string | null;
  /**
   * 단원마다 1번부터 다시 시작하는 문제집(2026-12-23)의 번호 자리 — 1000의 배수, 이어지는 문제집은 0.
   * problem_from·problem_to와 과제·복습에 저장하는 번호 = num_offset + 책에 적힌 번호.
   */
  num_offset?: number;
};

export type Workbook = {
  id: string;
  title: string;
  subject: RankedSubject;
  detail: string | null;
  archived: boolean;
  created_at: string;
  /** 지금 몇 회독째 (13을 다시 실행하기 전 DB는 1) */
  round: number;
  units: Unit[];
};

/** 문제집이 달린 과제 (진도 계산용) */
export type WbTask = {
  id: string;
  task_date: string;
  title: string;
  done: boolean;
  workbook_id: string;
  wb_mode: WbMode;
  wb_amount: number;
  wb_from: number | null;
  wb_to: number | null;
  wb_page_to: number | null;
  /** 실제로 푼 쪽의 시작 (13을 다시 실행하기 전 DB엔 없음) */
  wb_page_from?: number | null;
  /** 몇 회독 분량인지 (null = 1) */
  wb_round?: number | null;
  wb_graded: boolean;
  /** 문제집 화면에서 바로 기록한 분량 — 플래너에 안 보임 (2026-12-21) */
  wb_direct?: boolean;
};

/** 문제집·진도·복습이 바뀌면 알린다 (홈 카드·알림 예약이 다시 읽음) */
export const WORKBOOKS_CHANGED = "dp-workbooks-changed";
export const notifyWorkbooks = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(WORKBOOKS_CHANGED));
};

/** 13을 실행하기 전 DB (표·열 없음) */
export function isWorkbooksMissing(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === "PGRST205" || code === "PGRST202" || code === "42P01" || code === "42703" || code === "PGRST204";
}

const WB_COLS = "id, title, subject, detail, archived, created_at";
const UNIT_COLS_OLD: string = "id, workbook_id, ord, name, problem_from, problem_to, page_from, page_to, answer_page, topic_tag";
const UNIT_COLS: string = `${UNIT_COLS_OLD}, num_offset`;
export const WB_TASK_COLS = "id, task_date, title, done, workbook_id, wb_mode, wb_amount, wb_from, wb_to, wb_page_from, wb_page_to, wb_round, wb_graded, wb_direct";
/** wb_direct를 더하기 전 DB */
const WB_TASK_COLS_V2 = "id, task_date, title, done, workbook_id, wb_mode, wb_amount, wb_from, wb_to, wb_page_from, wb_page_to, wb_round, wb_graded";
/** wb_page_from·wb_round 열을 더하기 전(13 첫 버전) DB */
const WB_TASK_COLS_V1 = "id, task_date, title, done, workbook_id, wb_mode, wb_amount, wb_from, wb_to, wb_page_to, wb_graded";

export async function loadWorkbooks(): Promise<Workbook[]> {
  const sb = supabase();
  const cols: string = `${WB_COLS}, round`;
  const old: string = WB_COLS;
  const [w0, u0] = await Promise.all([sb.from("workbooks").select(cols).order("created_at"), sb.from("workbook_units").select(UNIT_COLS).order("ord")]);
  let w = w0;
  let u = u0;
  // num_offset 열이 없는 DB(13을 다시 실행하기 전) — 모두 이어지는 번호
  if (u.error && (u.error.code === "42703" || u.error.code === "PGRST204")) u = await sb.from("workbook_units").select(UNIT_COLS_OLD).order("ord");
  if (w.error && (w.error.code === "42703" || w.error.code === "PGRST204")) w = await sb.from("workbooks").select(old).order("created_at");
  if (w.error) throw w.error;
  if (u.error) throw u.error;
  const units = (u.data ?? []) as unknown as (Unit & { workbook_id: string })[];
  return ((w.data ?? []) as unknown as Omit<Workbook, "units">[]).map((b) => ({
    ...b,
    round: b.round ?? 1,
    subject: (normalizeSubject(b.subject) ?? "수학") as RankedSubject,
    units: units.filter((x) => x.workbook_id === b.id).map(({ workbook_id: _w, ...x }) => (void _w, { ...x, num_offset: x.num_offset ?? 0 })),
  }));
}

/** 문제집이 달린 모든 과제 (진도·채점할 분량) */
export async function loadWbTasks(): Promise<WbTask[]> {
  const q = (cols: string) => supabase().from("tasks").select(cols).not("workbook_id", "is", null).eq("skipped", false).order("task_date").order("created_at");
  let { data, error } = await q(WB_TASK_COLS);
  if (error && (error.code === "42703" || error.code === "PGRST204")) ({ data, error } = await q(WB_TASK_COLS_V2));
  if (error && (error.code === "42703" || error.code === "PGRST204")) ({ data, error } = await q(WB_TASK_COLS_V1));
  if (error) throw error;
  return (data ?? []) as unknown as WbTask[];
}

const NEED_DB = "단원마다 1번부터 시작하는 문제집은 데이터베이스 업데이트(13-workbooks 다시 실행)가 필요해요";

export type WorkbookInput = { title: string; subject: RankedSubject; detail: string | null; units: Unit[] };

/** 새로 만들거나(id 없음) 고친다. 단원은 통째로 바꾼다(지운 단원의 복습 항목은 단원 연결만 풀림) */
export async function saveWorkbook(input: WorkbookInput, id?: string): Promise<string> {
  const sb = supabase();
  const row = { title: input.title.trim().slice(0, 40), subject: input.subject, detail: input.detail || null };
  let wbId = id;
  if (wbId) {
    const { error } = await sb.from("workbooks").update(row).eq("id", wbId);
    if (error) throw error;
  } else {
    const { data, error } = await sb.from("workbooks").insert(row).select("id").single();
    if (error) throw error;
    wbId = (data as { id: string }).id;
  }
  const units = input.units.map((u, i) => ({
    ...(u.id ? { id: u.id } : {}),
    workbook_id: wbId,
    ord: i,
    name: u.name.trim().slice(0, 40) || `${i + 1}단원`,
    problem_from: u.problem_from,
    problem_to: u.problem_to,
    page_from: u.page_from || null,
    page_to: u.page_to || null,
    answer_page: u.answer_page || null,
    topic_tag: u.topic_tag?.trim() ? u.topic_tag.trim().slice(0, 20) : null,
    // 이어지는 번호면 열을 아예 안 보낸다 (num_offset이 없는 예전 DB에서도 저장되게)
    ...(u.num_offset ? { num_offset: u.num_offset } : {}),
  }));
  const needNew = units.some((u) => "num_offset" in u);
  const dbOld = (e: { code?: string } | null) => needNew && !!e && (e.code === "42703" || e.code === "PGRST204" || e.code === "23514");
  if (id) {
    const keep = units.filter((u) => "id" in u).map((u) => (u as { id: string }).id);
    const del = sb.from("workbook_units").delete().eq("workbook_id", wbId);
    const { error } = keep.length ? await del.not("id", "in", `(${keep.join(",")})`) : await del;
    if (error) throw error;
  }
  const withId = units.filter((u) => "id" in u);
  const without = units.filter((u) => !("id" in u));
  if (withId.length) {
    const { error } = await sb.from("workbook_units").upsert(withId);
    if (dbOld(error)) throw new Error(NEED_DB);
    if (error) throw error;
  }
  if (without.length) {
    const { error } = await sb.from("workbook_units").insert(without);
    if (error && !id) await sb.from("workbooks").delete().eq("id", wbId!); // 새로 등록하다 실패하면 빈 문제집을 남기지 않는다
    if (dbOld(error)) throw new Error(NEED_DB);
    if (error) throw error;
  }
  notifyWorkbooks();
  return wbId!;
}

export async function setWorkbookArchived(id: string, archived: boolean): Promise<void> {
  const { error } = await supabase().from("workbooks").update({ archived }).eq("id", id);
  if (error) throw error;
  notifyWorkbooks();
}

/** 다음 회독 시작 — 처음부터 다시 (안 끝낸 과제는 DB 트리거가 새 회독으로 옮김). 13을 다시 실행하기 전이면 false */
export async function startNextRound(wb: Workbook): Promise<boolean> {
  const { error } = await supabase()
    .from("workbooks")
    .update({ round: Math.min(20, wb.round + 1) })
    .eq("id", wb.id);
  if (error && (error.code === "42703" || error.code === "PGRST204")) return false;
  if (error) throw error;
  notifyWorkbooks();
  return true;
}

/** 지우면 복습 항목·풀이 기록도 지워지고, 루틴·과제는 문제집 연결만 풀린다 */
export async function deleteWorkbook(id: string): Promise<void> {
  // 문제집 화면에서 바로 기록한 분량은 플래너에 안 보이니 같이 지운다 (13 전 열이 없으면 건너뜀)
  await supabase().from("tasks").delete().eq("workbook_id", id).eq("wb_direct", true);
  const { error } = await supabase().from("workbooks").delete().eq("id", id);
  if (error) throw error;
  notifyWorkbooks();
}

/** 문제집을 단 과제 하나 추가 (오늘 할 분량) */
export async function addWbTask(date: string, wb: Workbook, mode: WbMode, amount: number): Promise<void> {
  const { error } = await supabase()
    .from("tasks")
    .insert({ task_date: date, title: wb.title.slice(0, 60), subject: wb.subject, workbook_id: wb.id, wb_mode: mode, wb_amount: amount });
  if (error) throw error;
  notifyWorkbooks();
}

/**
 * 문제집 화면에서 바로 기록 (2026-12-21, 사용자: "굳이 task에서 추가하지 않더라도 문제집 항목에서 풀었다고 기록, 인강 +1처럼").
 * 플래너에 안 보이는 끝낸 과제(wb_direct) 한 줄을 만들고 id를 돌려준다 — 범위·채점은 finishTask가 넣는다.
 * wb_direct 열이 없는 DB(13을 다시 실행하기 전)면 보통 과제로 만든다(플래너에 보임) → hidden false.
 */
export async function addDirectRecord(date: string, wb: Workbook, mode: WbMode, amount: number): Promise<{ id: string; hidden: boolean }> {
  const sb = supabase();
  const row = { task_date: date, title: wb.title.slice(0, 60), subject: wb.subject, workbook_id: wb.id, wb_mode: mode, wb_amount: Math.max(1, Math.min(300, amount)) };
  let r = await sb.from("tasks").insert({ ...row, wb_direct: true }).select("id").single();
  let hidden = true;
  if (r.error && (r.error.code === "42703" || r.error.code === "PGRST204")) {
    r = await sb.from("tasks").insert(row).select("id").single();
    hidden = false;
  }
  if (r.error) throw r.error;
  return { id: (r.data as { id: string }).id, hidden };
}

/** 바로 기록을 저장하다 실패하면 만든 줄을 지운다 */
export async function removeTask(id: string): Promise<void> {
  await supabase().from("tasks").delete().eq("id", id);
}

// ───────────────────────── 범위 계산 ─────────────────────────

/** 단원 순서대로 문제 번호 (단원 사이 빈 번호는 빼고, 겹치면 한 번만) */
export function problemNumbers(units: Unit[]): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const u of [...units].sort((a, b) => a.ord - b.ord)) {
    for (let n = u.problem_from; n <= u.problem_to && out.length < 20000; n++) {
      if (!seen.has(n)) {
        seen.add(n);
        out.push(n);
      }
    }
  }
  return out;
}

export const totalProblems = (wb: Workbook) => problemNumbers(wb.units).length;
/** 단원에 적힌 쪽 (모든 단원에 적었을 때만 쪽 진도 %를 낸다) */
export const hasPages = (wb: Workbook) => wb.units.length > 0 && wb.units.every((u) => u.page_from && u.page_to);
export const firstPage = (wb: Workbook) => Math.min(...wb.units.map((u) => u.page_from ?? Infinity).filter(Number.isFinite), Infinity);
export const lastPageOf = (wb: Workbook) => Math.max(0, ...wb.units.map((u) => u.page_to ?? 0));
export const unitOf = (wb: Workbook, n: number) => wb.units.find((u) => n >= u.problem_from && n <= u.problem_to) ?? null;

// ───── 단원마다 1번부터 다시 시작하는 문제집 (2026-12-23, 사용자: "1단원 1~20번, 2단원 1~37번처럼 뚝뚝 끊어져") ─────
// 단원마다 1000칸짜리 번호 자리(num_offset)를 주고, 저장하는 번호 = 자리 + 책에 적힌 번호. 화면에는 「단원 · 책 번호」로.

/** 단원 하나에 들어가는 번호 자리 크기 (단원마다 999문제까지) */
export const UNIT_SPAN = 1000;
/** 이어지는 번호 문제집에서 단원으로 안 나눈 부분의 이름 (2026-12-23) — 단원 목록·"현재 단원"에는 안 보인다 */
export const WHOLE_UNIT = "전체";
export const NO_UNIT = "단원 없음";
export const isRealUnit = (u: { name: string } | null | undefined): boolean => !!u && u.name !== WHOLE_UNIT && u.name !== NO_UNIT;
/** 단원마다 1번부터 다시 시작하는 문제집인지 */
export const perUnit = (wb: Pick<Workbook, "units">) => wb.units.length > 0 && wb.units.every((u) => (u.num_offset ?? 0) > 0);
/** 저장된 번호 → 책에 적힌 번호와 단원 */
export function bookNo(wb: Workbook, n: number): { no: number; unit: Unit | null } {
  if (!perUnit(wb)) return { no: n, unit: unitOf(wb, n) };
  const u = unitOf(wb, n);
  return { no: u ? n - (u.num_offset ?? 0) : n % UNIT_SPAN, unit: u };
}
/** 「12번」 · 단원마다 다시 시작하면 「테마 1-6 12번」 (bare = 번호만, 단원 이름은 다른 곳에 있을 때) */
export function numLabel(wb: Workbook, n: number, bare = false): string {
  if (!perUnit(wb)) return `${n}번`;
  const b = bookNo(wb, n);
  return bare || !b.unit ? `${b.no}번` : `${b.unit.name} ${b.no}번`;
}
/** 「61~80번」 · 단원마다 다시 시작하면 「테마 1-6 3~12번」, 단원을 넘으면 「테마 1-6 25번 ~ 테마 7-11 4번」 */
export function rangeLabel(wb: Workbook, from: number, to: number): string {
  if (!perUnit(wb)) return from === to ? `${from}번` : `${from}~${to}번`;
  const a = bookNo(wb, from);
  const b = bookNo(wb, to);
  if (from === to) return numLabel(wb, from);
  if (a.unit && a.unit === b.unit) return `${a.unit.name} ${a.no}~${b.no}번`;
  return `${numLabel(wb, from)} ~ ${numLabel(wb, to)}`;
}

// 쪽 ↔ 문제 번호는 짐작하지 않는다 (2026-12-10 사용자: "개념 문제들이 있어서 함부로 짐작 못 해").
// 쪽 분량은 쪽만, 문제 번호는 학생이 채점할 때 직접 적는다.

export type Progress = { lastNo: number; lastPage: number | null; doneCount: number };

/** 끝낸 곳 — 끝낸 과제 중 가장 뒤 번호·쪽 (except = 계산에서 뺄 과제) */
export function progressOf(wb: Workbook, tasks: WbTask[], except?: string): Progress {
  let lastNo = 0;
  let lastPage: number | null = null;
  for (const t of tasks) {
    if (t.workbook_id !== wb.id || !t.done || t.id === except || (t.wb_round ?? 1) !== wb.round) continue;
    if (t.wb_to && t.wb_to > lastNo) lastNo = t.wb_to;
    if (t.wb_page_to && (lastPage === null || t.wb_page_to > lastPage)) lastPage = t.wb_page_to;
  }
  const nums = problemNumbers(wb.units);
  const doneCount = nums.filter((n) => n <= lastNo).length;
  return { lastNo, lastPage, doneCount };
}

/** 진도 % — 쪽 분량으로 푸는 문제집(쪽 분량 과제가 있고 단원마다 쪽을 적음)은 쪽으로, 아니면 문제 수로 */
export function bookProgress(wb: Workbook, tasks: WbTask[]): { pct: number; text: string; pr: Progress } {
  const pr = progressOf(wb, tasks);
  const byPage = tasks.some((t) => t.workbook_id === wb.id && t.wb_mode === "pages") && hasPages(wb);
  if (byPage) {
    const p0 = firstPage(wb);
    const total = lastPageOf(wb) - p0 + 1;
    const done = pr.lastPage ? Math.max(0, Math.min(total, pr.lastPage - p0 + 1)) : 0;
    return { pct: Math.round((done / Math.max(1, total)) * 100), text: `${done}/${total}쪽`, pr };
  }
  const total = totalProblems(wb);
  return { pct: total ? Math.round((pr.doneCount / total) * 100) : 0, text: `${pr.doneCount}/${total}문제`, pr };
}

export type Plan = {
  /** 문제 분량: 풀 문제 번호 (쪽 분량은 채점 전엔 비어 있음) */
  from: number;
  to: number;
  numbers: number[];
  pageFrom: number | null;
  pageTo: number | null;
  finished: boolean;
};

const EMPTY: Plan = { from: 0, to: 0, numbers: [], pageFrom: null, pageTo: null, finished: false };

/** 이 과제가 풀 범위. 끝낸 과제는 남겨 둔 범위, 아니면 지금 진도 다음부터 분량만큼 (이어서 풀기) */
export function planOf(
  wb: Workbook,
  task: Pick<WbTask, "id" | "done" | "wb_mode" | "wb_amount" | "wb_from" | "wb_to" | "wb_page_to"> & { wb_page_from?: number | null; task_date?: string },
  tasks: WbTask[],
): Plan {
  if (task.wb_mode === "review") return EMPTY; // 오답 복습 과제는 범위가 없다
  const nums = problemNumbers(wb.units);
  // 같은 날 같은 문제집 과제가 여럿이면(루틴 분량 + 플래너에서 더 넣은 분량) 앞 과제 범위 다음부터 (2026-12-21)
  const idx = tasks.findIndex((t) => t.id === task.id);
  const before = task.done || !task.task_date
    ? []
    : tasks.filter((t, i) => t.id !== task.id && t.workbook_id === wb.id && !t.done && t.task_date === task.task_date && t.wb_mode === task.wb_mode && (idx < 0 || i < idx));
  const skip = before.reduce((n, t) => n + Math.max(1, t.wb_amount || 10), 0);
  if (task.done && (task.wb_to || task.wb_page_to)) {
    const numbers = task.wb_from && task.wb_to ? nums.filter((n) => n >= task.wb_from! && n <= task.wb_to!) : [];
    return { from: task.wb_from ?? 0, to: task.wb_to ?? 0, numbers, pageFrom: task.wb_page_from ?? null, pageTo: task.wb_page_to ?? null, finished: false };
  }
  const pr = progressOf(wb, tasks, task.id);
  const amount = Math.max(1, task.wb_amount || 10);
  if (task.wb_mode === "pages") {
    const start = (pr.lastPage !== null ? pr.lastPage + 1 : Number.isFinite(firstPage(wb)) ? firstPage(wb) : 1) + skip;
    const last = lastPageOf(wb);
    if (last && start > last) return { ...EMPTY, finished: true };
    const end = last ? Math.min(last, start + amount - 1) : start + amount - 1;
    return { ...EMPTY, pageFrom: start, pageTo: end };
  }
  const rest = nums.filter((n) => n > pr.lastNo).slice(skip);
  if (rest.length === 0) return { ...EMPTY, finished: true };
  const list = rest.slice(0, amount);
  return { ...EMPTY, from: list[0], to: list[list.length - 1], numbers: list };
}

/** "123~142번" · "p.34~37" · 끝낸 쪽 분량은 "p.34~37 · 123~142번" (wb가 단원마다 다시 시작하면 「단원 3~12번」) */
export function planText(p: Plan, mode: WbMode, wb?: Workbook): string {
  if (mode === "review") return "오답";
  if (p.finished) return "다 풀었어요";
  const nums = p.from ? (wb ? rangeLabel(wb, p.from, p.to) : p.from === p.to ? `${p.from}번` : `${p.from}~${p.to}번`) : "";
  const pages = p.pageFrom && p.pageTo ? `p.${p.pageFrom}${p.pageTo !== p.pageFrom ? `~${p.pageTo}` : ""}` : p.pageTo ? `p.${p.pageTo}까지` : "";
  if (mode === "pages") return [pages, nums].filter(Boolean).join(" · ") || "쪽 분량";
  return nums || pages;
}

/** 끝낸 과제가 목표만큼 했는지 — 문제 분량은 푼 문제 수, 쪽 분량은 푼 쪽 수 */
export function achieved(wb: Workbook, t: Pick<WbTask, "done" | "wb_mode" | "wb_amount" | "wb_from" | "wb_to" | "wb_page_to"> & { wb_page_from?: number | null }): { done: number; goal: number; unit: string } | null {
  if (!t.done || t.wb_mode === "review") return null;
  if (t.wb_mode === "pages") {
    if (!t.wb_page_to) return null;
    const n = t.wb_page_from ? t.wb_page_to - t.wb_page_from + 1 : null;
    return n === null ? null : { done: n, goal: t.wb_amount, unit: "쪽" };
  }
  if (!t.wb_from || !t.wb_to) return null;
  const n = problemNumbers(wb.units).filter((x) => x >= t.wb_from! && x <= t.wb_to!).length;
  return { done: n, goal: t.wb_amount, unit: "문제" };
}

/** "20/30문제" — 목표에 못 미치면 short */
export function achievedText(a: { done: number; goal: number; unit: string } | null): { text: string; short: boolean } | null {
  if (!a) return null;
  return { text: `${a.done}/${a.goal}${a.unit}`, short: a.done < a.goal };
}

export const amountText = (mode: WbMode, amount: number) => (mode === "review" ? "오답" : mode === "pages" ? `하루 ${amount}쪽` : `하루 ${amount}문제`);

/** 진도 한 줄 — 「p.12까지 · 테마 1-6 20번까지」 */
export const progressText = (wb: Workbook, pr: Progress) =>
  [pr.lastPage ? `p.${pr.lastPage}까지` : null, pr.lastNo ? `${numLabel(wb, pr.lastNo)}까지` : null].filter(Boolean).join(" · ");


/**
 * 오답·회독 (2026-12-23 다시 정함, 사용자: "틀린 걸 한번 더 푸는 건 오답, 오답 후 문제집을 n번 더 풀거나 틀린 걸 오답 후 n번 더 푸는 건 회독").
 *   step 0 = 아직 오답 전 → 틀린 날부터 언제든(같은 날도) 오답할 수 있다. 자동 과제·알림만 틀리고 며칠 뒤(첫 간격)에.
 *   step k ≥ 1 = 오답 + 회독 k−1번 함 → 다음 회독은 간격 뒤. 정한 횟수(오답 1 + 회독 n)를 채우면 끝(graduated).
 */
export type WrongStage = "wrong" | "round" | "wait" | "done" | "paused";
export function stageOf(i: { state: string; step: number; due: string }, todayYmd: string): WrongStage {
  if (i.state === "graduated") return "done";
  if (i.state === "suspended") return "paused";
  if (i.step === 0) return "wrong";
  return i.due <= todayYmd ? "round" : "wait";
}
/** 지금 할 오답·회독 (오늘 이미 다시 푼 건 빼고) */
export const todoItemsOf = <T extends { workbook_id: string; state: string; step: number; due: string; last_reviewed: string | null }>(wbId: string, items: T[], todayYmd: string): T[] =>
  items.filter((i) => i.workbook_id === wbId && i.last_reviewed !== todayYmd && (stageOf(i, todayYmd) === "wrong" || stageOf(i, todayYmd) === "round"));
/** 회독 이름 — step 1이면 첫 회독 */
export const roundName = (step: number) => `회독 ${step}`;

/** 문제집 목록 (보관한 것 빼고) — 루틴·플래너 고르기 칩용 */
export function useActiveWorkbooks(): Workbook[] {
  const [list, setList] = useState<Workbook[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      loadWorkbooks().then(
        (w) => alive && setList(w.filter((x) => !x.archived)),
        () => {},
      );
    load();
    window.addEventListener(WORKBOOKS_CHANGED, load);
    return () => {
      alive = false;
      window.removeEventListener(WORKBOOKS_CHANGED, load);
    };
  }, []);
  return list;
}

/** 밀린 복습이 많을 때 — 오늘 아직 안 끝낸 문제집 과제의 분량을 절반으로 (설계서 5절 따라잡기) */
export async function halveToday(tasks: WbTask[], todayYmd: string): Promise<number> {
  const list = tasks.filter((t) => t.task_date === todayYmd && !t.done && t.wb_mode !== "review" && t.wb_amount > 1);
  for (const t of list) {
    const { error } = await supabase().from("tasks").update({ wb_amount: Math.ceil(t.wb_amount / 2) }).eq("id", t.id);
    if (error) throw error;
  }
  notifyWorkbooks();
  return list.length;
}

/**
 * 오답 복습 과제 끝내기 (2026-12-23) — 복습을 마쳤을 때, 오늘 복습 목록에 그 문제집 문제가 더 안 남았으면 오늘 「오답 복습」 과제를 완료로.
 * leftOf(문제집 id) = 오늘 복습 목록(하루 예산 안)에서 아직 안 푼 그 문제집 문제 수
 */
export async function finishReviewTasks(tasks: WbTask[], leftOf: (wbId: string) => number, todayYmd: string): Promise<number> {
  const open = tasks.filter((t) => t.wb_mode === "review" && !t.done && t.task_date === todayYmd && leftOf(t.workbook_id) === 0);
  let n = 0;
  for (const t of open) {
    const { error } = await supabase().from("tasks").update({ done: true }).eq("id", t.id);
    if (!error) n++;
  }
  if (n) notifyWorkbooks();
  return n;
}
