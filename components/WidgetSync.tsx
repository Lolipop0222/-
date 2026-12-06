"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useStudy } from "@/components/StudyProvider";
import { daysUntil, ddayLabel, kstToday } from "@/lib/dday";
import { dayToYmd } from "@/lib/lectures";
import { kstDayNo } from "@/lib/stats";
import { RANKED_SUBJECTS } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";
import { useDdays } from "@/lib/useDdays";
import { hasWidget, pushWidget } from "@/lib/widget";

/**
 * 안드로이드 홈 화면 위젯에 오늘 공부 정보를 넘긴다 (layout). APK(위젯 플러그인이 있는 앱)에서 로그인했을 때만 움직인다.
 * 넘기는 때: 처음·공부 기록이 바뀔 때(시작·정지)·앱을 벗어날 때·5분마다.
 */
export default function WidgetSync() {
  const auth = useAuth();
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setOn(hasWidget()), 1500);
    return () => clearTimeout(id);
  }, []);
  if (!on || auth.status !== "ready") return null;
  return <Sync />;
}

function Sync() {
  const study = useStudy();
  const dd = useDdays();
  const latest = useRef<() => void>(() => {});

  useEffect(() => {
    latest.current = async () => {
      const now = Date.now();
      const today = kstToday(now);
      const dayNo = kstDayNo(now);
      const monday = dayNo - ((dayNo + 3) % 7);
      const s = study.summary;
      const bySubject: Record<string, number> = {};
      for (const x of RANKED_SUBJECTS) bySubject[x] = Math.round(s.todayBySubject[x] ?? 0);
      // 오늘 과제·오늘 들은 강 (없으면 건너뜀)
      let tasks: { done: number; total: number } | null = null;
      let lectures: { label: string } | null = null;
      try {
        const t = await supabase().from("tasks").select("done").eq("task_date", today).eq("skipped", false);
        if (!t.error && t.data) tasks = { done: t.data.filter((x) => (x as { done: boolean }).done).length, total: t.data.length };
        const l = await supabase().from("lecture_logs").select("count").eq("day", today);
        if (!l.error && l.data) {
          const n = l.data.reduce((a, x) => a + Number((x as { count: number }).count), 0);
          lectures = n > 0 ? { label: `인강 ${n}강` } : null;
        }
      } catch {
        // 인터넷이 끊겼으면 있는 것만
      }
      const next = dd.ready ? dd.items.map((i) => ({ i, d: daysUntil(i.date, today) })).find((x) => x.d >= 0) : undefined;
      const running = study.running;
      await pushWidget({
        v: 1,
        date: today,
        weekStart: dayToYmd(monday),
        updatedAt: now,
        todaySec: Math.round(s.todaySec),
        weekSec: Math.round(s.weekSec),
        todayLectureSec: Math.round(s.todayLectureSec),
        bySubject,
        running: running && running.subject !== "기타" ? { subject: running.subject, lecture: !!running.lecture, startedAt: now - study.elapsed * 1000 } : null,
        dday: next ? { label: `${next.i.title} ${ddayLabel(next.d)}` } : null,
        tasks,
        lectures,
      });
    };
  });

  // 공부 기록이 바뀌거나 시작·정지, 디데이를 다 불러오면
  const runningId = study.running?.id ?? null;
  useEffect(() => {
    const id = setTimeout(() => latest.current(), 800);
    return () => clearTimeout(id);
  }, [study.version, runningId, dd.ready]);

  // 앱을 벗어날 때·5분마다
  useEffect(() => {
    const onVis = () => document.hidden && latest.current();
    document.addEventListener("visibilitychange", onVis);
    const id = setInterval(() => latest.current(), 5 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(id);
    };
  }, []);

  return null;
}
