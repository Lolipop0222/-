"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

type W = Window & { __dpNav?: (path: string) => void; __dpPendingStart?: string | null };

/**
 * 안드로이드 앱(APK)이 켜져 있을 때 홈 화면 위젯을 누르면 MainActivity가 window.__dpNav(path)를 부른다 (2026-12-06).
 * 예전엔 페이지를 통째로 다시 불러와 로딩이 보였다 → 이제 화면만 바꾼다 (Next 라우터).
 * 「빠른 시작」 위젯의 /timer?start=과목 은 과목을 맡겨 두고(__dpPendingStart) 타이머로 — StudyTimer가 받아 바로 시작한다.
 * 웹·아이폰에서는 아무도 부르지 않는다.
 */
export default function NativeBridge() {
  const router = useRouter();
  useEffect(() => {
    const w = window as W;
    w.__dpNav = (path: string) => {
      if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return;
      const url = new URL(path, location.origin);
      const start = url.pathname === "/timer" ? url.searchParams.get("start") : null;
      if (start) {
        w.__dpPendingStart = start;
        window.dispatchEvent(new Event("dp-quick-start"));
        if (location.pathname !== "/timer") router.push("/timer");
        return;
      }
      if (url.pathname + url.search !== location.pathname + location.search) router.push(url.pathname + url.search);
    };
    return () => {
      delete w.__dpNav;
    };
  }, [router]);
  return null;
}
