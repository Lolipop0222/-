"use client";

/**
 * 안드로이드 홈 화면 위젯으로 정보 넘기기 (2026-12-06, 갤럭시 탭 위젯).
 * APK 안에서만 있는 네이티브 플러그인 WidgetBridge(android/…/WidgetBridgePlugin.java)를 부른다 — 웹·아이폰에서는 아무 일도 안 함.
 * 위젯이 그리는 칸은 android/app/src/main/java/com/daegoilpumta/app/StudyWidget.java·WeekWidget.java 등 (이름을 바꾸면 둘 다).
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
  // 그래프 위젯용 (2026-12-06 추가 — WeekWidget·RingWidget·GrassWidget·DdayWidget, WidgetArt.java)
  days7?: { label: string; by: number[]; total: number }[]; // 최근 7일, 마지막이 오늘, by = 국영수사과역 순서 초
  heat?: { secs: number[] }; // 16주 전 월요일부터 오늘까지 날마다 초
  streak?: number; // 하루 30분 이상 연속 일수
  avg14?: number; // 지난 14일(오늘 빼고) 공부한 날 평균 초
  ddays?: { title: string; days: number }[]; // 다가오는 디데이 3개까지
};

type Bridge = {
  update: (d: WidgetData) => Promise<void>;
  // 밤 풍경 위젯 (2026-12-06 추가 — 예전 APK엔 없음)
  installed?: () => Promise<Record<string, number>>;
  scenes?: (d: { images: Record<string, string> }) => Promise<void>;
};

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

/** 홈 화면에 놓인 밤 풍경 위젯 종류 (city·desk·jars·train·moon → 개수). 예전 APK면 빈 값 */
export async function installedScenes(): Promise<string[]> {
  const b = bridge();
  if (!b?.installed) return [];
  try {
    const r = await b.installed();
    return Object.entries(r ?? {})
      .filter(([, n]) => Number(n) > 0)
      .map(([k]) => k);
  } catch {
    return [];
  }
}

/** 구운 PNG(base64)들을 위젯에 넘긴다 */
export async function pushScenes(images: Record<string, string>): Promise<void> {
  const b = bridge();
  if (!b?.scenes) return;
  try {
    await b.scenes({ images });
  } catch {
    // 조용히
  }
}
