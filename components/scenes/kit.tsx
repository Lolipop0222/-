/**
 * 풍경 공통 부품 — Scenes.tsx(처음 5장)·MoreScenes.tsx·Bright*.tsx가 같이 쓴다.
 * 움직임: 모든 장면은 t(0~1, 한 바퀴 = SCENE_LOOP_MS)를 받아 그 순간을 그린다. t가 끝(1)에서 처음(0)으로 넘어갈 때
 * 이어지도록 움직임은 모두 "한 바퀴에 정수 번" 돈다. 앱은 t를 계속 흘려 보내고(AnimatedScene),
 * 안드로이드 위젯은 t = 0, 1/24, … 으로 24장을 구워 넘겨 ViewFlipper로 200ms마다 넘긴다(lib/sceneRaster.ts, 예전 APK는 32장·150ms).
 * 2026-12-06 사용자 "너무 빨라서 어지러워" → 한 바퀴 2.4초·16장에서 4.8초·32장으로 늦춤(위젯 넘김 간격은 그대로라 APK와 상관없이 느려짐).
 * t가 없으면(undefined) 멈춘 그림 — 움직임 줄이기 설정, 미리보기.
 */

export const SCENE_LOOP_MS = 4800;
/** 위젯 한 바퀴 장 수 (새 APK: 24장 × 200ms = 4.8초. 그 전 APK는 WidgetSync가 32장 × 150ms로) */
export const SCENE_FRAMES = 24;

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
/** 시간대마다 대표 시각 — 위젯 그림을 시간대마다 구울 때 이 시각으로 그린다 (안드로이드 SceneWidget.phaseNow와 경계 4·7·17·20시를 같게) */
export const PHASE_HOUR: Record<Phase, number> = { night: 23, dawn: 5, day: 12, dusk: 18 };
export const PHASES: Phase[] = ["night", "dawn", "day", "dusk"];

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
      <rect x={-PAD} y={0} width={w + 2 * PAD} height={h} fill={`url(#${id}sky)`} />
      {Array.from({ length: starN }, (_, i) => {
        const r = 0.35 + hash(i * 1.7 + 3) * 0.95;
        const base = 0.35 + hash(i * 5.9) * 0.6;
        // 셋 중 하나는 반짝인다
        const tw = i % 3 === 0 ? 0.55 + 0.45 * wave(t, 1 + (i % 2), hash(i * 2.2)) : 1;
        return <circle key={i} cx={f(4 - PAD + hash(i * 3.1) * (w + 2 * PAD - 8))} cy={f(4 + hash(i * 7.3) * starsTo)} r={f(r)} fill="var(--nt-star)" opacity={f(base * tw)} />;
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

/** 밝은 하늘 위 글자 — 짙은 글자에 흰 테두리 */
export const outlineDay = { stroke: "var(--dy-text-line)", strokeWidth: 3, strokeLinejoin: "round" as const, paintOrder: "stroke" as const, strokeOpacity: 0.8 };

export function Header({ x, y, title, sub, running, anchor, tone }: { x: number; y: number; title: string; sub: string; running?: string | null; anchor?: "end"; tone?: "day" }) {
  const day = tone === "day";
  const o = day ? outlineDay : outline;
  return (
    <g textAnchor={anchor}>
      <text x={x} y={y} fontSize="15" fontWeight={800} fill={day ? "var(--dy-text)" : "var(--nt-text)"} {...o}>
        {title}
      </text>
      <text x={x} y={y + 14} fontSize="8.5" fill={day ? "var(--dy-text-2)" : "var(--nt-muted)"} {...o} strokeWidth={2.4}>
        {sub}
      </text>
      {running && (
        <g>
          <circle cx={anchor === "end" ? x - 3 : x + 3} cy={y + 25} r={2.6} fill="var(--s-eng)" />
          <text x={anchor === "end" ? x - 9 : x + 9} y={y + 28} fontSize="8.5" fontWeight={700} fill={day ? "var(--dy-text)" : "var(--nt-glow)"} {...o} strokeWidth={2.4}>
            {running} 공부 중
          </text>
        </g>
      )}
    </g>
  );
}

// ───────────────────────── 새벽·낮·노을 풍경 공통 (Bright*.tsx) ─────────────────────────

export type Light = "dawn" | "day" | "dusk";

/** 밝은 하늘: 낮(파랑), 새벽(보라 → 복숭아), 노을(보라 → 주홍 → 금빛) + 해 + 흘러가는 구름 */
export function BrightSky({ id, light, w, h, sun, clouds = 3, t }: { id: string; light: Light; w: number; h: number; sun?: { x: number; y: number; r: number }; clouds?: number; t?: number }) {
  const stops = light === "day" ? ["--dy-sky-1", "--dy-sky-2", "--dy-sky-2"] : light === "dawn" ? ["--dy-dawn-1", "--dy-dawn-2", "--dy-dawn-3"] : ["--dy-dusk-1", "--dy-dusk-2", "--dy-dusk-3"];
  return (
    <>
      <defs>
        <linearGradient id={`${id}bsky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={`var(${stops[0]})`} />
          <stop offset="0.6" stopColor={`var(${stops[1]})`} />
          <stop offset="1" stopColor={`var(${stops[2]})`} />
        </linearGradient>
        <radialGradient id={`${id}bsun`}>
          <stop offset="0.3" stopColor={light === "dusk" ? "var(--dy-sun-2)" : "var(--dy-sun)"} stopOpacity={0.55} />
          <stop offset="1" stopColor={light === "dusk" ? "var(--dy-sun-2)" : "var(--dy-sun)"} stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect x={-PAD} y={0} width={w + 2 * PAD} height={h} fill={`url(#${id}bsky)`} />
      {/* 별 — 시간대 토큰 --dy-star-op(밤 1·새벽 0.55·노을 0.2·낮 0, globals.css data-ph)만큼 보인다 */}
      <g style={{ opacity: "var(--dy-star-op)" }}>
        {Array.from({ length: 22 }, (_, i) => (
          <circle key={i} cx={f(10 - PAD + hash(i * 3.1) * (w + 2 * PAD - 20))} cy={f(4 + hash(i * 7.3) * Math.min(70, h * 0.45))} r={f(0.5 + hash(i * 1.9) * 0.7)} fill="var(--nt-star)" opacity={f(0.45 + 0.35 * wave(t, 1, hash(i)))} />
        ))}
      </g>
      {sun && (
        <g>
          <circle cx={sun.x} cy={sun.y} r={f(sun.r * (3.2 + 0.15 * wave(t, 1)))} fill={`url(#${id}bsun)`} />
          <circle cx={sun.x} cy={sun.y} r={sun.r} fill={light === "dusk" ? "var(--dy-sun-2)" : "var(--dy-sun)"} />
        </g>
      )}
      {Array.from({ length: clouds }, (_, i) => (
        <Cloud key={i} x={f(30 + i * (w / Math.max(1, clouds)) + hash(i * 5.5) * 40 + wave(t, 1, i * 0.3) * 6)} y={f(18 + hash(i * 2.9) * 34)} s={0.7 + hash(i * 1.3) * 0.6} op={light === "day" ? 0.95 : 0.55} />
      ))}
    </>
  );
}

export function Cloud({ x, y, s, op = 0.95 }: { x: number; y: number; s: number; op?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${f(s)})`} fill="var(--dy-cloud)" opacity={op}>
      <ellipse cx={0} cy={6} rx={22} ry={7} />
      <circle cx={-8} cy={2} r={8} />
      <circle cx={5} cy={-1} r={10} />
      <circle cx={15} cy={4} r={6} />
    </g>
  );
}

/** n개를 과목 비율대로 나눈 색 목록 (가장 큰 나머지 방식) — 반딧불·물고기·사과처럼 "20분마다 하나" 그릴 때 */
export function unitColors(by: number[], n: number, color: (k: number) => string): string[] {
  const total = by.reduce((a, b) => a + b, 0);
  if (n <= 0 || total <= 0) return [];
  const parts = by.map((v) => (v / total) * n);
  const base = parts.map(Math.floor);
  const rest = parts.map((p, k) => ({ k, r: p - base[k] })).sort((a, b) => b.r - a.r);
  for (let j = 0, left = n - base.reduce((a, b) => a + b, 0); j < rest.length && left > 0; j++, left--) base[rest[j].k]++;
  const out: string[] = [];
  base.forEach((c, k) => {
    for (let j = 0; j < c; j++) out.push(color(k));
  });
  // 섞어서 늘어놓는다 (같은 색끼리 뭉치지 않게, 고정 순서)
  return out.map((c, i) => ({ c, o: hash(i * 7.77 + n) })).sort((a, b) => a.o - b.o).map((x) => x.c);
}

// ───────────────────────── 장면 공통 상수 (Bright*.tsx) ─────────────────────────

/** 가로 4×2 위젯 그림 크기와 정사각 2×2 크기 */
export const SW = 400;
export const SH = 190;
export const SQ = 200;
/**
 * 가로 그림의 양옆 여유 (2026-12-07, 사용자: "가로 기준으로, 내 탭(갤럭시 탭 S9 FE+) 기준"):
 * 탭을 가로로 놓은 홈 화면의 4×2 위젯은 약 416×176dp = 2.36:1 인데 그림은 400×190(2.1:1)이었다.
 * 그래서 그림 자리는 그대로(0~400) 두고 보이는 틀을 양옆 24씩 넓혀 448×190(2.36:1)으로 — 하늘·땅·물 같은 배경은 -PAD~SW+PAD까지 그린다.
 */
export const PAD = 24;
/** 가로 그림의 실제 틀 너비 (448) */
export const FW = SW + 2 * PAD;
/** 과목 순서(국영수사과역) k번째 색 */
export const subjColor = (k: number) => `var(--s-${["kor", "eng", "math", "soc", "sci", "his"][k]})`;
/**
 * 그림이 "끝까지" 차는 공부 시간 (2026-12-07 사용자: "공부 별로 안 했는데 다 채워지니까 동기부여가 안 돼, 12시간 이상을 해야지 뭐든지 끝까지").
 * 하루짜리(오늘·그날) 그림은 그날 12시간, 과목별 이번 주 그림은 그 과목 12시간이면 끝까지 — 예전처럼 내 최고·평균에 맞추거나 공부 중이면 최대로 올리지 않는다.
 */
export const FULL_SEC = 12 * 3600;
/** sec ÷ 12시간 (0~1) */
export const fullness = (sec: number) => Math.min(1, Math.max(0, sec / FULL_SEC));
/** 오늘 정도 (0~1) = 오늘 ÷ 12시간 (빛·밝기용) */
export const todayLevel = (d: { todaySec: number }) => fullness(d.todaySec);
export const svgAttrs = (label: string, w = SW, h = SH) => ({
  xmlns: "http://www.w3.org/2000/svg",
  // 가로 그림은 양옆 PAD만큼 넓게 보인다 (위 PAD 설명)
  viewBox: w === SW && h === SH ? `${-PAD} 0 ${FW} ${h}` : `0 0 ${w} ${h}`,
  className: "block h-auto w-full",
  fontFamily: SANS,
  role: "img",
  "aria-label": label,
});
/** 오늘 ÷ 12시간 (0~1) — "몇 %"로 보여 주는 그림용 (todayLevel과 같다) */
export const todayRatio = (d: { todaySec: number }) => fullness(d.todaySec);
