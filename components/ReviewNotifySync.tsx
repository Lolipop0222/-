"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ROUTINES_CHANGED, listRoutines } from "@/lib/planner";
import { buildEvents, notifyPlugin, sendEvents, type WbRoutine } from "@/lib/reviewNotify";
import { useReview } from "@/lib/useReview";

/** layout — APK이고 로그인했으면 복습 알림 목록을 계산해 네이티브에 넘긴다 (lib/reviewNotify.ts) */
export default function ReviewNotifySync() {
  const auth = useAuth();
  const [native, setNative] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setNative(!!notifyPlugin()), 0);
    return () => clearTimeout(id);
  }, []);
  if (!native || auth.status !== "ready") return null;
  return <Inner />;
}

const ASKED_KEY = "daepumta-notify-asked";

function Inner() {
  const { data, missing } = useReview();
  const [routines, setRoutines] = useState<WbRoutine[]>([]);
  // 문제집 루틴 (요일별 분량) — 아직 플래너를 안 연 날의 문제집 분량도 알리려고
  useEffect(() => {
    let alive = true;
    const load = () =>
      listRoutines().then(
        (rs) => alive && setRoutines(rs.filter((r) => r.workbook_id).map((r) => ({ workbook_id: r.workbook_id!, weekdays: r.weekdays, active: r.active, wb_mode: r.wb_mode, wb_amount: r.wb_amount }))),
        () => {},
      );
    load();
    window.addEventListener(ROUTINES_CHANGED, load);
    return () => {
      alive = false;
      window.removeEventListener(ROUTINES_CHANGED, load);
    };
  }, []);
  useEffect(() => {
    if (missing) return;
    if (!data) return;
    sendEvents(buildEvents(data, Date.now(), routines));
  }, [data, missing, routines]);
  // 문제집이 있고 알림을 켜 뒀는데 이 기기 알림 권한이 꺼져 있으면 한 번만 묻는다 (Android 13+는 처음에 꺼져 있다)
  const want = !!data && data.settings.notify && data.workbooks.some((w) => !w.archived);
  useEffect(() => {
    if (!want) return;
    let asked = false;
    try {
      asked = localStorage.getItem(ASKED_KEY) === "1";
    } catch {}
    if (asked) return;
    const p = notifyPlugin();
    if (!p) return;
    const id = setTimeout(async () => {
      try {
        const st = await p.status();
        try {
          localStorage.setItem(ASKED_KEY, "1");
        } catch {}
        if (!st.enabled && !st.asked) await p.request();
      } catch {}
    }, 4000);
    return () => clearTimeout(id);
  }, [want]);
  return null;
}
