/**
 * 화면 꺼짐 ↔ 다른 앱 가리기 (2026-12-11, 사용자: "공부 중에 화면을 꺼도 시간이 흐르게, 다른 앱을 켜면 꺼지게").
 * 웹에서는 화면을 끈 것도 다른 앱으로 간 것도 똑같이 visibilitychange(hidden)라 구분이 안 된다.
 * 안드로이드 APK는 ScreenStatePlugin(android/…/ScreenStatePlugin.java)이 앱이 멈출 때 화면이 켜져 있었는지와
 * 화면 꺼짐·켜짐·잠금 해제 시각을 기억해 두고, 앱으로 돌아오면 그걸로 "진짜로 앱을 벗어난 순간"을 정한다.
 * 아이폰·웹·예전 APK(플러그인 없음)는 예전처럼 숨겨진 순간부터 센다.
 */

export type ScreenInfo = {
  v: number;
  pausedAt: number;
  /** 앱이 멈출 때 화면이 켜져 있었는지 (false = 화면이 꺼지면서 멈춤) */
  interactive: boolean;
  offAt: number;
  onAt: number;
  presentAt: number;
};

type Plugin = { away: () => Promise<ScreenInfo> };

function plugin(): Plugin | null {
  if (typeof window === "undefined") return null;
  const p = (window as unknown as { Capacitor?: { Plugins?: { ScreenState?: Plugin } } }).Capacitor?.Plugins?.ScreenState;
  return p && typeof p.away === "function" ? p : null;
}

/** 이 기기에서 화면 꺼짐을 가릴 수 있는지 (안드로이드 APK 새 버전) — 화면 문구용, 브라우저에서만 부른다 */
export function canTellScreenOff(): boolean {
  return plugin() !== null;
}

/** 앱으로 돌아왔을 때 부른다. 플러그인이 없거나 실패하면 null */
export async function readScreenInfo(): Promise<ScreenInfo | null> {
  const p = plugin();
  if (!p) return null;
  try {
    const r = await Promise.race([p.away(), new Promise<null>((ok) => setTimeout(() => ok(null), 1500))]);
    return r && typeof r.pausedAt === "number" ? r : null;
  } catch {
    return null;
  }
}

/** 화면이 꺼지면서 앱이 멈춘 것인지 — 멈출 때 화면이 이미 꺼져 있었거나, 멈춘 때와 화면 꺼짐이 거의 같은 때 */
export function pausedByScreenOff(leftAt: number, info: ScreenInfo): boolean {
  // 이번에 숨겨진 때의 기록이 아니면(앱이 다시 시작돼 기록이 없음 등) 쓰지 않는다
  if (!info.pausedAt || Math.abs(info.pausedAt - leftAt) > 5_000) return false;
  if (!info.interactive) return true;
  return info.offAt > 0 && Math.abs(info.offAt - info.pausedAt) < 3_000;
}

/**
 * 셈을 시작할 "벗어난 순간"과 이탈로 셀지.
 * - 다른 앱으로 감: 숨겨진 순간부터 (예전과 같음), 이탈 1번
 * - 화면을 끔: 화면이 꺼져 있던 동안은 공부로 친다. 다시 켜고 잠금을 푼 순간부터 센다
 *   (켠 뒤 잠금 화면에서 다른 앱으로 갔다가 늦게 돌아오면 그때부터 30초를 넘겨 멈춤). 잠깐이면 이탈로도 안 셈
 */
export function judgeAway(leftAt: number, now: number, info: ScreenInfo | null): { from: number; counted: boolean } {
  if (!info || !pausedByScreenOff(leftAt, info)) return { from: leftAt, counted: true };
  const back = Math.max(info.onAt > leftAt ? info.onAt : 0, info.presentAt > leftAt ? info.presentAt : 0);
  const from = back > 0 ? Math.min(back, now) : now;
  return { from, counted: now - from > 5_000 };
}
