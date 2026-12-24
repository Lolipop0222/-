"use client";

import { useEffect, useState } from "react";

/**
 * 지금 시각(ms). 20초마다, 그리고 앱으로 돌아올 때 새로 잰다. 처음 그릴 때는 null.
 * 화면을 연 순간의 시각을 계속 쓰면 켜 둔 채 자정을 넘겼을 때 "오늘"과 "아직 오지 않은 시간"이 틀린다 (2026-12-25).
 */
export function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 20_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}
