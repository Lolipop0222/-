/**
 * 새벽 풍경 — 창가 새싹 (2026-12-06, 새벽·낮·노을 후보 20장 중 사용자가 고른 것. 해돋이·빵집·호수·철새는 뺌).
 * 규칙은 밤 풍경과 같다 — 가로 400×190·정사각 200×200, 색은 .night-scene의 --dy-*·--nt-*·--s-*만, 움직임은 t(kit.tsx).
 */

import { useId } from "react";
import type { SceneData } from "@/lib/scenes";
import { BrightSky, SQ, f, subjColor, svgAttrs, todayRatio, topIdx, wave } from "@/components/scenes/kit";

type P = { d: SceneData; t?: number };

// ───────────────────────── 새벽. 창가 새싹 (2×2) ─────────────────────────
/** 연속 공부한 날만큼 잎이 난다(14장까지). 오늘 12시간을 채우면 꽃이 활짝 핀다. 아침 햇살이 창으로 들어온다 */
function Sprout({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const leaves = Math.min(14, d.streak);
  const bloom = todayRatio(d);
  const k = topIdx(d.todayBy);
  const stemTop = 128 - Math.min(14, Math.max(1, leaves)) * 5.2;
  const sway = wave(t, 1) * 2;
  return (
    <svg {...svgAttrs("창가 새싹", SQ, SQ)}>
      <defs>
        <clipPath id={`${id}win`}>
          <rect x={30} y={22} width={140} height={112} rx={4} />
        </clipPath>
        <linearGradient id={`${id}beam`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--dy-sun)" stopOpacity={0.4} />
          <stop offset="1" stopColor="var(--dy-sun)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={SQ} height={SQ} fill="var(--dy-wall-2)" />
      <g clipPath={`url(#${id}win)`}>
        <BrightSky id={id} light="dawn" w={SQ} h={140} sun={{ x: 140, y: 108, r: 11 }} clouds={1} t={t} />
        <path d="M0 140V112Q40 100 90 110T200 104V140Z" fill="var(--dy-mtn-2)" />
      </g>
      <rect x={30} y={22} width={140} height={112} rx={4} fill="none" stroke="var(--dy-cream)" strokeWidth={5} />
      <line x1={100} y1={22} x2={100} y2={134} stroke="var(--dy-cream)" strokeWidth={3} />
      <line x1={30} y1={78} x2={170} y2={78} stroke="var(--dy-cream)" strokeWidth={3} />
      <polygon points="40,40 170,40 196,200 70,200" fill={`url(#${id}beam)`} opacity={f(0.8 + 0.2 * wave(t, 1))} />
      {/* 창턱 */}
      <rect x={18} y={134} width={164} height={10} rx={2} fill="var(--dy-wood)" />
      {/* 화분 */}
      <path d="M84 134L88 160H112L116 134Z" fill="var(--dy-track)" />
      <rect x={81} y={128} width={38} height={8} rx={2} fill="var(--dy-track)" />
      <ellipse cx={100} cy={129} rx={16} ry={2.4} fill="var(--dy-wood-2)" />
      {/* 줄기와 잎 */}
      <g transform={`rotate(${f(sway)} 100 129)`}>
        <path d={`M100 129Q96 ${f((129 + stemTop) / 2)} 100 ${f(stemTop)}`} stroke="var(--dy-leaf)" strokeWidth={2.2} fill="none" />
        {Array.from({ length: leaves }, (_, i) => {
          const y = 124 - i * 5.2;
          const side = i % 2 ? 1 : -1;
          const s = 0.7 + Math.min(1, (leaves - i) / 4) * 0.5;
          const flap = wave(t, 2, i * 0.13) * 4;
          return <path key={i} d={`M100 ${f(y)}q${f(side * 9 * s)} ${f(-6 * s + flap * 0.3)} ${f(side * 17 * s)} ${f(-2 + flap * 0.4)}q${f(-side * 9 * s)} ${f(5 * s)} ${f(-side * 17 * s)} ${f(2 - flap * 0.4)}Z`} fill={i % 3 === 0 ? "var(--dy-grass-2)" : "var(--dy-grass)"} />;
        })}
        {leaves === 0 && <path d="M100 129q-5 -6 -9 -5q3 5 9 5ZM100 129q5 -7 10 -6q-4 6 -10 6Z" fill="var(--dy-grass)" />}
        {bloom >= 1 &&
          Array.from({ length: 6 }, (_, i) => (
            <ellipse key={i} cx={100} cy={f(stemTop - 6)} rx={3.2} ry={6.4} fill={k >= 0 ? subjColor(k) : "var(--dy-pink)"} transform={`rotate(${i * 60 + wave(t, 1) * 4} 100 ${f(stemTop)})`} />
          ))}
        {bloom > 0 && bloom < 1 && <ellipse cx={100} cy={f(stemTop - 4)} rx={3.4} ry={f(3 + bloom * 4)} fill={k >= 0 ? subjColor(k) : "var(--dy-pink)"} />}
        {bloom >= 1 && <circle cx={100} cy={f(stemTop)} r={3.2} fill="var(--dy-sun)" />}
      </g>
      <text x={100} y={178} textAnchor="middle" fontSize="14" fontWeight={800} fill="var(--dy-text)">
        {leaves > 0 ? `잎 ${leaves}장` : "새싹"}
      </text>
      <text x={100} y={191} textAnchor="middle" fontSize="8" fill="var(--dy-text-2)">
        {bloom >= 1 ? "오늘 꽃이 피었어요" : `연속 ${d.streak}일 · 오늘 ${Math.round(bloom * 100)}%`}
      </text>
    </svg>
  );
}

export const DAWN_SCENES = [
  { key: "sprout", title: "창가 새싹", note: "연속 공부한 날만큼 잎이 나고, 오늘 12시간을 채우면 꽃이 활짝 펴요", wide: false, path: "/stats", mood: "dawn" as const, C: Sprout },
];
