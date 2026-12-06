/**
 * 밤 풍경 공통 부품 — Scenes.tsx(정식 5장)와 Candidates.tsx(후보)가 같이 쓴다.
 * 움직임: 모든 장면은 t(0~1, 한 바퀴 = SCENE_LOOP_MS)를 받아 그 순간을 그린다. t가 끝(1)에서 처음(0)으로 넘어갈 때
 * 이어지도록 움직임은 모두 "한 바퀴에 정수 번" 돈다. 앱은 t를 계속 흘려 보내고(AnimatedScene),
 * 안드로이드 위젯은 t = 0, 1/16, … 으로 16장을 구워 넘겨 ViewFlipper로 넘긴다(lib/sceneRaster.ts).
 * t가 없으면(undefined) 멈춘 그림 — 움직임 줄이기 설정, 미리보기.
 */

export const SCENE_LOOP_MS = 2400;
export const SCENE_FRAMES = 16;

export const SANS = "Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
export const TAU = Math.PI * 2;
export const f = (n: number) => +n.toFixed(2);
export const hash = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};
export const shortH = (sec: number) => (sec <= 0 ? "" : sec < 3600 ? `${Math.round(sec / 60)}m` : `${(sec / 3600).toFixed(sec >= 36000 ? 0 : 1)}h`);
export const topIdx = (by: number[]) => {
  let k = -1;
  by.forEach((v, i) => {
    if (v > 0 && (k < 0 || v > by[k])) k = i;
  });
  return k;
};
/** 한 바퀴에 k번 도는 사인 (-1~1). t가 없으면 0 → 멈춘 그림 */
export const wave = (t: number | undefined, k: number, phase = 0) => (t === undefined ? 0 : Math.sin(TAU * (t * k + phase)));
/** 0~1로 흐르는 값 (한 바퀴에 k번, phase만큼 어긋나게). t가 없으면 phase 그대로 */
export const flow = (t: number | undefined, k = 1, phase = 0) => {
  const v = ((t ?? 0) * k + phase) % 1;
  return v < 0 ? v + 1 : v;
};

export type Phase = "night" | "dawn" | "day" | "dusk";
export const phaseOf = (h: number): Phase => (h >= 4 && h < 7 ? "dawn" : h >= 7 && h < 17 ? "day" : h >= 17 && h < 20 ? "dusk" : "night");

/** 하늘 그라데이션 + 별(반짝임) + 달 (모든 장면 공통) */
export function Sky({ id, hour, w, h, moon, starsTo, t }: { id: string; hour: number; w: number; h: number; moon?: { x: number; y: number; r: number }; starsTo: number; t?: number }) {
  const p = phaseOf(hour);
  const starN = p === "night" ? 34 : p === "dawn" ? 14 : p === "dusk" ? 8 : 0;
  return (
    <>
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={`var(--nt-${p}-1)`} />
          <stop offset="1" stopColor={`var(--nt-${p}-2)`} />
        </linearGradient>
        {moon && (
          <mask id={`${id}moon`}>
            <circle cx={moon.x} cy={moon.y} r={moon.r} fill="white" />
            <circle cx={f(moon.x + moon.r * 0.45)} cy={f(moon.y - moon.r * 0.35)} r={f(moon.r * 0.92)} fill="black" />
          </mask>
        )}
        <radialGradient id={`${id}halo`}>
          <stop offset="0" stopColor="var(--nt-moon)" stopOpacity={0.35} />
          <stop offset="1" stopColor="var(--nt-moon)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={w} height={h} fill={`url(#${id}sky)`} />
      {Array.from({ length: starN }, (_, i) => {
        const r = 0.35 + hash(i * 1.7 + 3) * 0.95;
        const base = 0.35 + hash(i * 5.9) * 0.6;
        // 셋 중 하나는 반짝인다
        const tw = i % 3 === 0 ? 0.55 + 0.45 * wave(t, 1 + (i % 2), hash(i * 2.2)) : 1;
        return <circle key={i} cx={f(4 + hash(i * 3.1) * (w - 8))} cy={f(4 + hash(i * 7.3) * starsTo)} r={f(r)} fill="var(--nt-star)" opacity={f(base * tw)} />;
      })}
      {moon && (
        <g opacity={p === "day" ? 0.55 : 1}>
          <circle cx={moon.x} cy={moon.y} r={moon.r * 3} fill={`url(#${id}halo)`} />
          <circle cx={moon.x} cy={moon.y} r={moon.r} fill="var(--nt-moon)" mask={`url(#${id}moon)`} />
        </g>
      )}
    </>
  );
}

/** 글자 뒤에 어두운 테두리 — 어떤 하늘 위에서도 읽히게 */
export const outline = { stroke: "var(--nt-ink)", strokeWidth: 3, strokeLinejoin: "round" as const, paintOrder: "stroke" as const, strokeOpacity: 0.55 };

export function Header({ x, y, title, sub, running, anchor }: { x: number; y: number; title: string; sub: string; running?: string | null; anchor?: "end" }) {
  return (
    <g textAnchor={anchor}>
      <text x={x} y={y} fontSize="15" fontWeight={800} fill="var(--nt-text)" {...outline}>
        {title}
      </text>
      <text x={x} y={y + 14} fontSize="8.5" fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
        {sub}
      </text>
      {running && (
        <g>
          <circle cx={anchor === "end" ? x - 3 : x + 3} cy={y + 25} r={2.6} fill="var(--s-eng)" />
          <text x={anchor === "end" ? x - 9 : x + 9} y={y + 28} fontSize="8.5" fontWeight={700} fill="var(--nt-glow)" {...outline} strokeWidth={2.4}>
            {running} 공부 중
          </text>
        </g>
      )}
    </g>
  );
}
