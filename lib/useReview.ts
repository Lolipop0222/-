"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { fetchExams, kstToday, type Exam } from "@/lib/dday";
import { dayToYmd, ymdToDay } from "@/lib/lectures";
import {
  DEFAULT_SETTINGS,
  buildQueue,
  dueLoad,
  estimates,
  loadAttempts,
  loadItems,
  loadSettings,
  settleItems,
  targetOf,
  UNGRADED_DAYS,
  type Attempt,
  type Queue,
  type ReviewItem,
  type ReviewSettings,
  type Target,
} from "@/lib/review";
import { koreanError } from "@/lib/supabase";
import { WORKBOOKS_CHANGED, isWorkbooksMissing, loadWbTasks, loadWorkbooks, type WbTask, type Workbook } from "@/lib/workbooks";
import type { RankedSubject } from "@/lib/subjects";

let examCache: { at: number; exams: Exam[] } | null = null;
async function examsCached(): Promise<Exam[]> {
  if (examCache && Date.now() - examCache.at < 30 * 60_000) return examCache.exams;
  const r = await fetchExams().catch(() => ({ exams: [] as Exam[] }));
  examCache = { at: Date.now(), exams: r.exams };
  return r.exams;
}

export type ReviewData = {
  today: number;
  workbooks: Workbook[];
  wbs: Map<string, Workbook>;
  tasks: WbTask[];
  items: ReviewItem[];
  attempts: Attempt[];
  settings: ReviewSettings;
  exam: Target | null;
  est: Map<RankedSubject, number>;
  load: Map<number, number>;
  queue: Queue;
  /** 끝냈지만 채점 안 한 분량 (7일 안) */
  ungraded: WbTask[];
};

export type ReviewState = { data: ReviewData | null; missing: boolean; error: string | null; reload: () => Promise<void> };

/** 문제집·복습 화면들이 같이 쓰는 데이터 (문제집·과제·복습 항목·최근 60일 풀이·설정·목표 시험) */
export function useReview(): ReviewState {
  const auth = useAuth();
  const grade = auth.status === "ready" ? auth.profile.grade : null;
  const [raw, setRaw] = useState<Omit<ReviewData, "wbs" | "exam" | "est" | "load" | "queue" | "ungraded"> & { exams: Exam[] } | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const today = ymdToDay(kstToday());
    try {
      const [workbooks, tasks, items, attempts, settings, exams] = await Promise.all([
        loadWorkbooks(),
        loadWbTasks(),
        loadItems(),
        loadAttempts(dayToYmd(today - 60)),
        loadSettings().catch(() => DEFAULT_SETTINGS),
        examsCached(),
      ]);
      // 정한 횟수(기본 1번)를 이미 채운 문제는 끝으로 → 오늘의 복습·과제·알림에서 빠진다 (2026-12-23)
      const settled = new Set(await settleItems(items, settings.review_times).catch(() => [] as string[]));
      const fixedItems = settled.size ? items.map((i) => (settled.has(i.id) ? { ...i, state: "graduated" as const } : i)) : items;
      setRaw({ today, workbooks, tasks, items: fixedItems, attempts, settings, exams });
      setError(null);
    } catch (e) {
      if (isWorkbooksMissing(e)) setMissing(true);
      else setError(koreanError(e));
      setRaw((r) => r ?? { today, workbooks: [], tasks: [], items: [], attempts: [], settings: DEFAULT_SETTINGS, exams: [] });
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(reload, 0);
    window.addEventListener(WORKBOOKS_CHANGED, reload);
    return () => {
      clearTimeout(id);
      window.removeEventListener(WORKBOOKS_CHANGED, reload);
    };
  }, [reload]);

  const data = useMemo<ReviewData | null>(() => {
    if (!raw) return null;
    const wbs = new Map(raw.workbooks.map((w) => [w.id, w]));
    const exam = targetOf(raw.settings, raw.exams, grade, raw.today);
    const est = estimates(raw.attempts, wbs);
    const load = dueLoad(raw.items);
    const todayYmd = dayToYmd(raw.today);
    const spent = raw.attempts.filter((a) => a.kind === "review" && a.day === todayYmd).reduce((s, a) => s + (a.duration_sec ?? 0), 0);
    const queue = buildQueue(raw.items, wbs, raw.today, raw.settings, exam, est, spent);
    const ungraded = raw.tasks.filter((t) => t.done && t.wb_mode !== "review" && !t.wb_graded && wbs.has(t.workbook_id) && raw.today - ymdToDay(t.task_date) <= UNGRADED_DAYS);
    return { ...raw, wbs, exam, est, load, queue, ungraded };
  }, [raw, grade]);

  return { data, missing, error, reload };
}
