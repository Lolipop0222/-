"use client";

/**
 * 문제집 (2026-12-10, supabase/parts/13-workbooks.sql) — 목차(단원)·단원별 문제 번호/쪽 범위·해설 쪽.
 * 루틴에 문제집과 하루 분량(문제 수 또는 쪽 수)을 달면 그 루틴의 과제가 "이어서 풀기"로 범위를 정한다:
 *   다음 분량 = 지금까지 끝낸 곳(끝낸 과제의 wb_to·wb_page_to 중 가장 뒤) 다음부터.
 *   과제를 끝내면 실제로 푼 범위를 과제에 남기고(wb_from~wb_to), 채점(문제별 ○△×)을 하면 복습이 생긴다(lib/review.ts).
 */

import { useEffect, useState } from "react";
import { normalizeSubject, type RankedSubject } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";

export type WbMode = "problems" | "pages";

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
};

export type Workbook = {
  id: string;
  title: string;
  subject: RankedSubject;
  detail: string | null;
  archived: boolean;
  created_at: string;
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
  wb_graded: boolean;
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
const UNIT_COLS = "id, workbook_id, ord, name, problem_from, problem_to, page_from, page_to, answer_page, topic_tag";
export const WB_TASK_COLS = "id, task_date, title, done, workbook_id, wb_mode, wb_amount, wb_from, wb_to, wb_page_to, wb_graded";

export async function loadWorkbooks(): Promise<Workbook[]> {
  const sb = supabase();
  const [w, u] = await Promise.all([sb.from("workbooks").select(WB_COLS).order("created_at"), sb.from("workbook_units").select(UNIT_COLS).order("ord")]);
  if (w.error) throw w.error;
  if (u.error) throw u.error;
  const units = (u.data ?? []) as (Unit & { workbook_id: string })[];
  return ((w.data ?? []) as Omit<Workbook, "units">[]).map((b) => ({
    ...b,
    subject: (normalizeSubject(b.subject) ?? "수학") as RankedSubject,
    units: units.filter((x) => x.workbook_id === b.id).map(({ workbook_id: _w, ...x }) => (void _w, x)),
  }));
}

/** 문제집이 달린 모든 과제 (진도·채점할 분량) */
export async function loadWbTasks(): Promise<WbTask[]> {
  const { data, error } = await supabase().from("tasks").select(WB_TASK_COLS).not("workbook_id", "is", null).eq("skipped", false).order("task_date");
  if (error) throw error;
  return (data ?? []) as WbTask[];
}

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
  }));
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
    if (error) throw error;
  }
  if (without.length) {
    const { error } = await sb.from("workbook_units").insert(without);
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

/** 지우면 복습 항목·풀이 기록도 지워지고, 루틴·과제는 문제집 연결만 풀린다 */
export async function deleteWorkbook(id: string): Promise<void> {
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
export const hasPages = (wb: Workbook) => wb.units.length > 0 && wb.units.every((u) => u.page_from && u.page_to);
export const unitOf = (wb: Workbook, n: number) => wb.units.find((u) => n >= u.problem_from && n <= u.problem_to) ?? null;

/** 문제가 있는 쪽 (단원의 쪽 범위에 문제를 고르게 나눠 짐작) */
export function pageOf(wb: Workbook, n: number): number | null {
  const u = unitOf(wb, n);
  if (!u || !u.page_from || !u.page_to) return null;
  const span = u.problem_to - u.problem_from + 1;
  const pages = u.page_to - u.page_from + 1;
  return u.page_from + Math.min(pages - 1, Math.floor(((n - u.problem_from) * pages) / span));
}

/** 그 쪽들에 있는 문제 (짐작) */
function problemsOnPages(wb: Workbook, from: number, to: number): number[] {
  return problemNumbers(wb.units).filter((n) => {
    const p = pageOf(wb, n);
    return p !== null && p >= from && p <= to;
  });
}

export type Progress = { lastNo: number; lastPage: number | null; doneCount: number };

/** 끝낸 곳 — 끝낸 과제 중 가장 뒤 번호·쪽 (except = 계산에서 뺄 과제) */
export function progressOf(wb: Workbook, tasks: WbTask[], except?: string): Progress {
  let lastNo = 0;
  let lastPage: number | null = null;
  for (const t of tasks) {
    if (t.workbook_id !== wb.id || !t.done || t.id === except) continue;
    if (t.wb_to && t.wb_to > lastNo) lastNo = t.wb_to;
    if (t.wb_page_to && (lastPage === null || t.wb_page_to > lastPage)) lastPage = t.wb_page_to;
  }
  const nums = problemNumbers(wb.units);
  const doneCount = nums.filter((n) => n <= lastNo).length;
  if (lastPage === null && lastNo > 0) lastPage = pageOf(wb, lastNo);
  return { lastNo, lastPage, doneCount };
}

export type Plan = { from: number; to: number; numbers: number[]; pageFrom: number | null; pageTo: number | null; finished: boolean };

/** 이 과제가 풀 범위. 끝낸 과제는 남겨 둔 범위, 아니면 지금 진도 다음부터 분량만큼 */
export function planOf(wb: Workbook, task: Pick<WbTask, "id" | "done" | "wb_mode" | "wb_amount" | "wb_from" | "wb_to" | "wb_page_to">, tasks: WbTask[]): Plan {
  const nums = problemNumbers(wb.units);
  if (task.done && task.wb_from && task.wb_to) {
    const numbers = nums.filter((n) => n >= task.wb_from! && n <= task.wb_to!);
    return { from: task.wb_from, to: task.wb_to, numbers, pageFrom: pageOf(wb, task.wb_from), pageTo: task.wb_page_to ?? pageOf(wb, task.wb_to), finished: false };
  }
  const pr = progressOf(wb, tasks, task.id);
  const rest = nums.filter((n) => n > pr.lastNo);
  if (rest.length === 0) return { from: 0, to: 0, numbers: [], pageFrom: null, pageTo: null, finished: true };
  const amount = Math.max(1, task.wb_amount || 10);
  if (task.wb_mode === "pages" && hasPages(wb)) {
    const startPage = Math.max((pr.lastPage ?? 0) + 1, pageOf(wb, rest[0]) ?? 1);
    const endPage = startPage + amount - 1;
    const numbers = problemsOnPages(wb, startPage, endPage).filter((n) => n > pr.lastNo);
    const list = numbers.length ? numbers : rest.slice(0, 1);
    return { from: list[0], to: list[list.length - 1], numbers: list, pageFrom: startPage, pageTo: endPage, finished: false };
  }
  const list = rest.slice(0, amount);
  return { from: list[0], to: list[list.length - 1], numbers: list, pageFrom: pageOf(wb, list[0]), pageTo: pageOf(wb, list[list.length - 1]), finished: false };
}

/** "123~142번" · "p.34~37 · 123~142번" */
export function planText(p: Plan, mode: WbMode): string {
  if (p.finished) return "다 풀었어요";
  const nums = p.from === p.to ? `${p.from}번` : `${p.from}~${p.to}번`;
  if (mode === "pages" && p.pageFrom && p.pageTo) return `p.${p.pageFrom}${p.pageTo !== p.pageFrom ? `~${p.pageTo}` : ""} · ${nums}`;
  return nums;
}

export const amountText = (mode: WbMode, amount: number) => (mode === "pages" ? `하루 ${amount}쪽` : `하루 ${amount}문제`);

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
  const list = tasks.filter((t) => t.task_date === todayYmd && !t.done && t.wb_amount > 1);
  for (const t of list) {
    const { error } = await supabase().from("tasks").update({ wb_amount: Math.ceil(t.wb_amount / 2) }).eq("id", t.id);
    if (error) throw error;
  }
  notifyWorkbooks();
  return list.length;
}
