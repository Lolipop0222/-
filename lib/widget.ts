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
  // 놓인 위젯이 보여 줄 그림 key → 개수. 새 APK(2026-12-06 이어서)는 "_v": 2 를 같이 준다 = 움직임(frames)·그림 고르기 지원
  // "_v": 3 (2026-12-06 화질) = 24장·200ms, "_px": { key: [가로, 세로] } = 그 그림을 띄운 위젯의 실제 화소 크기
  // "_v": 4 (2026-12-07) = "_px" 값에 세 번째 1(정확한 크기)·지금 화면 방향 기준, "_dbg": { key: "650×275dp" }
  installed?: () => Promise<Record<string, unknown>>;
  scenes?: (d: { images?: Record<string, string>; frames?: Record<string, string[]> }) => Promise<void>;
  // 위젯 설정 화면(그림 고르기)에 보일 목록
  catalog?: (d: { items: { key: string; title: string; wide: boolean; candidate: boolean; path: string }[] }) => Promise<void>;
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

/** 홈 화면에 놓인 밤 풍경 위젯들이 보여 줄 그림 key. version 2 = 움직임·그림 고르기를 아는 APK. 예전 APK면 version 1 */
export type InstalledScenes = {
  keys: string[];
  version: number;
  /** key → [가로, 세로] 화소, 세 번째 값 1 = 런처가 알려 준 정확한 크기(APK _v 4, Android 12+) */
  px: Record<string, [number, number, number?]>;
  /** key → "650×275dp" 같은 사람이 읽는 크기 (APK _v 4) */
  dbg: Record<string, string>;
};

export async function installedScenes(): Promise<InstalledScenes> {
  const b = bridge();
  if (!b?.installed) return { keys: [], version: 0, px: {}, dbg: {} };
  try {
    const r = (await b.installed()) ?? {};
    const version = Number(r._v ?? 1);
    const keys = Object.entries(r)
      .filter(([k, n]) => !k.startsWith("_") && Number(n) > 0)
      .map(([k]) => k);
    const px: InstalledScenes["px"] = {};
    const raw = r._px;
    if (raw && typeof raw === "object") {
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (Array.isArray(v) && v.length >= 2 && [v[0], v[1]].every((x) => Number.isFinite(Number(x)) && Number(x) > 0)) px[k] = [Number(v[0]), Number(v[1]), Number(v[2]) === 1 ? 1 : 0];
      }
    }
    const dbg: Record<string, string> = {};
    if (r._dbg && typeof r._dbg === "object") {
      for (const [k, v] of Object.entries(r._dbg as Record<string, unknown>)) if (typeof v === "string") dbg[k] = v.slice(0, 40);
    }
    return { keys, version, px, dbg };
  } catch {
    return { keys: [], version: 0, px: {}, dbg: {} };
  }
}

/** 구운 PNG(base64)들을 위젯에 넘긴다 — images: 한 장씩(예전 APK), frames: 움직임 여러 장 */
export async function pushScenes(d: { images?: Record<string, string>; frames?: Record<string, string[]> }): Promise<void> {
  const b = bridge();
  if (!b?.scenes) return;
  try {
    await b.scenes(d);
  } catch {
    // 조용히
  }
}

/** 위젯 설정 화면에 보일 그림 목록을 넘긴다 (새 APK만) */
export async function pushSceneCatalog(items: { key: string; title: string; wide: boolean; candidate: boolean; path: string }[]): Promise<void> {
  const b = bridge();
  if (!b?.catalog) return;
  try {
    await b.catalog({ items });
  } catch {
    // 조용히
  }
}
