"use client";

/**
 * 안드로이드 홈 화면 위젯으로 정보 넘기기 (2026-12-06, 갤럭시 탭 위젯).
 * APK 안에서만 있는 네이티브 플러그인 WidgetBridge(android/…/WidgetBridgePlugin.java)를 부른다 — 웹·아이폰에서는 아무 일도 안 함.
 * 위젯이 그리는 칸은 android/app/src/main/java/com/daegoilpumta/app/StudyWidget.java (이름을 바꾸면 둘 다).
 */

export type WidgetData = {
  v: 1;
  date: string; // 한국 날짜 "2026-12-06"
  weekStart: string; // 이번 주 월요일
  updatedAt: number;
  todaySec: number;
  weekSec: number;
  todayLectureSec: number;
  bySubject: Record<string, number>;
  running: { subject: string; lecture: boolean; startedAt: number } | null;
  dday: { label: string } | null;
  tasks: { done: number; total: number } | null;
  lectures: { label: string } | null;
};

type Bridge = { update: (d: WidgetData) => Promise<void> };

function bridge(): Bridge | null {
  if (typeof window === "undefined") return null;
  const cap = (window as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
  const b = cap?.Plugins?.WidgetBridge as Bridge | undefined;
  return b && typeof b.update === "function" ? b : null;
}

/** 이 기기(APK)에 위젯 플러그인이 있나 */
export const hasWidget = () => bridge() !== null;

export async function pushWidget(d: WidgetData): Promise<void> {
  const b = bridge();
  if (!b) return;
  try {
    await b.update(d);
  } catch {
    // 위젯이 없거나 예전 APK — 조용히 넘어감
  }
}
