"use client";

import { useCallback, useEffect, useState } from "react";
import { notifyPlugin } from "@/lib/reviewNotify";

/** 복습 설정 — 이 기기에서 알림이 켜져 있는지 (APK만). 꺼져 있으면 허용 단추 */
export default function ReviewNotifyStatus() {
  const [st, setSt] = useState<{ native: boolean; enabled: boolean; asked: boolean } | null>(null);
  const check = useCallback(async () => {
    const p = notifyPlugin();
    if (!p) return setSt({ native: false, enabled: false, asked: false });
    try {
      const r = await p.status();
      setSt({ native: true, enabled: r.enabled, asked: r.asked });
    } catch {
      setSt({ native: false, enabled: false, asked: false });
    }
  }, []);
  useEffect(() => {
    const id = setTimeout(check, 0);
    const onVis = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [check]);
  if (!st) return null;
  if (!st.native) return <p className="mt-3 text-[12px] text-faint">이 기기에서는 알림을 보낼 수 없어요. 새 안드로이드 앱(APK)에서 받을 수 있어요.</p>;
  if (st.enabled) return <p className="mt-3 text-[12px] font-semibold text-live">이 기기에서 알림을 받을 수 있어요.</p>;
  return (
    <div className="mt-3 rounded-xl bg-warn-soft px-3 py-2">
      <p className="text-[12px] font-semibold text-warn">이 기기에서 대품타 알림이 꺼져 있어요.</p>
      <button
        onClick={async () => {
          await notifyPlugin()?.request().catch(() => null);
          setTimeout(check, 1500);
        }}
        className="mt-1.5 h-9 w-full rounded-lg bg-warn text-[13px] font-bold text-bg"
      >
        알림 허용하기
      </button>
      {st.asked && <p className="mt-1 text-[11px] text-muted">허용 창이 안 뜨면 설정 → 애플리케이션 → 대품타 → 알림에서 켜 주세요.</p>}
    </div>
  );
}
