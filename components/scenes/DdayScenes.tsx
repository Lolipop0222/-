/**
 * 디데이 그림 (2026-12-11, 사용자: "디데이 위젯을 만들어줘. 모래시계가 떨어진다던가 예쁘고 직관적으로 시간이 흐르는 걸 알 수 있도록,
 * 아니면 원 — 행성 공전도 괜찮을 듯").
 *
 * 모래시계·궤도 한 바퀴 = 그 디데이를 담는 기간(ddaySpan — 7일·30일·100일·1년…: 남은 날이 들어가는 가장 짧은 것).
 * D-30이 되면 30일 모래시계가 새로 뒤집히고, 모래가 다 내려오거나 행성이 깃발로 돌아오면 디데이.
 * 학교 시험(NEIS)은 만든 날이 없어서 "언제부터"를 모르니 기간으로 정했다.
 *
 * 우주·밤하늘 그림이라 시간대를 따르지 않는다(night). 날짜가 바뀌면 숫자가 달라지므로 위젯은 앞으로 2주치를 날짜별로 구워 두고
 * APK가 오늘 것을 고른다(dated — WidgetSync, SceneWidget.folderKey).
 */

import { useId, useMemo } from "react";
import type { SceneData, SceneDday } from "@/lib/scenes";
import { PAD, SANS, Sky, TAU, f, flow, hash, outline, wave } from "@/components/scenes/kit";

type P = { d: SceneData; t?: number };
const W = 400;
const H = 190;
const S = 200;
const svgProps = (label: string, w = W, h = H) => ({
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: w === W && h === H ? `${-PAD} 0 ${W + 2 * PAD} ${h}` : `0 0 ${w} ${h}`,
  className: "block h-auto w-full",
  fontFamily: SANS,
  role: "img",
  "aria-label": label,
  // 우주 그림이라 늘 밤색 (바깥 figure의 시간대보다 앞선다)
  "data-ph": "night",
});

const SPANS = [7, 30, 100, 365, 1000, 3650];
/** 남은 날이 들어가는 가장 짧은 기간 — 모래시계 하나·궤도 한 바퀴 */
export const ddaySpan = (days: number) => SPANS.find((s) => days <= s) ?? Math.ceil(days / 365) * 365;
const spanName = (s: number) => (s === 7 ? "일주일" : s === 30 ? "30일" : s === 100 ? "100일" : s % 365 === 0 ? `${s / 365}년` : `${s}일`);
const dLabel = (n: number) => (n === 0 ? "D-DAY" : `D-${n}`);
const trunc = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** 흘러간 몫 (0 = 막 뒤집힘, 1 = 디데이) */
const passed = (x: SceneDday) => 1 - x.days / ddaySpan(x.days);
const PLANET = ["var(--s-math)", "var(--s-kor)", "var(--s-eng)", "var(--s-soc)", "var(--s-his)"];
const list = (d: SceneData) => (d.dd ?? []).filter((x) => x.days >= 0);

/** 비었을 때 */
function Empty({ cx, cy, small }: { cx: number; cy: number; small?: boolean }) {
  return (
    <g textAnchor="middle">
      <text x={cx} y={cy} fontSize={small ? 11 : 13} fontWeight={800} fill="var(--nt-text)" {...outline}>
        디데이를 추가하면
      </text>
      <text x={cx} y={cy + (small ? 15 : 18)} fontSize={small ? 9 : 10} fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
        여기서 시간이 흘러요
      </text>
    </g>
  );
}

// ───────────────────────── 모래시계 한 개 ─────────────────────────
/** 위 모래 = 남은 날, 아래 모래 = 지난 날. 모래가 늘 떨어진다(디데이엔 멈추고 반짝) */
function Glass({ id, cx, top, bot, hw, x, t }: { id: string; cx: number; top: number; bot: number; hw: number; x: SceneDday; t?: number }) {
  const mid = (top + bot) / 2;
  const p = passed(x);
  const done = x.days === 0;
  const neck = 2.6;
  const bulge = (bot - top) * 0.2;
  // 위 모래는 목 쪽에 남고(남은 만큼 높이), 아래 모래는 쌓인 만큼 봉긋
  const room = mid - top - 5;
  const upH = room * (1 - p);
  const lowH = (bot - mid - 5) * p;
  const surf = mid - 3 - upH;
  const glass = `M${cx - hw} ${top}H${cx + hw}Q${cx + hw} ${f(mid - bulge)} ${cx + neck} ${mid}Q${cx + hw} ${f(mid + bulge)} ${cx + hw} ${bot}H${cx - hw}Q${cx - hw} ${f(mid + bulge)} ${cx - neck} ${mid}Q${cx - hw} ${f(mid - bulge)} ${cx - hw} ${top}Z`;
  const shine = 0.6 + 0.4 * wave(t, 1);
  return (
    <g>
      <defs>
        <clipPath id={`${id}up`}>
          <path d={`M${cx - hw} ${top}H${cx + hw}Q${cx + hw} ${f(mid - bulge)} ${cx + neck} ${mid}H${cx - neck}Q${cx - hw} ${f(mid - bulge)} ${cx - hw} ${top}Z`} />
        </clipPath>
        <clipPath id={`${id}lo`}>
          <path d={`M${cx - neck} ${mid}H${cx + neck}Q${cx + hw} ${f(mid + bulge)} ${cx + hw} ${bot}H${cx - hw}Q${cx - hw} ${f(mid + bulge)} ${cx - neck} ${mid}Z`} />
        </clipPath>
        <linearGradient id={`${id}sand`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-glow)" />
          <stop offset="1" stopColor="var(--nt-glow-deep)" />
        </linearGradient>
        <radialGradient id={`${id}halo`}>
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={0.32} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <ellipse cx={cx} cy={mid} rx={hw * 1.9} ry={(bot - top) * 0.62} fill={`url(#${id}halo)`} opacity={f(done ? 0.9 + 0.1 * shine : 0.55)} />
      {/* 위 모래: 가운데가 살짝 꺼져 흘러내리는 중 */}
      {!done && (
        <g clipPath={`url(#${id}up)`}>
          <path d={`M${cx - hw} ${f(surf)}Q${cx} ${f(surf + Math.min(7, upH * 0.5))} ${cx + hw} ${f(surf)}V${mid + 1}H${cx - hw}Z`} fill={`url(#${id}sand)`} />
        </g>
      )}
      <g clipPath={`url(#${id}lo)`}>
        <path d={`M${cx - hw} ${bot}V${f(bot - lowH + 3)}Q${cx} ${f(bot - lowH - Math.min(10, lowH * 0.6 + 2))} ${cx + hw} ${f(bot - lowH + 3)}V${bot}Z`} fill={`url(#${id}sand)`} />
      </g>
      {/* 떨어지는 모래 줄기 + 알갱이 */}
      {!done && (
        <g>
          <rect x={cx - 0.7} y={mid - 1} width={1.4} height={f(Math.max(0, bot - mid - lowH - 2))} fill="var(--nt-glow)" opacity={0.85} />
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const u = flow(t, 2, i / 6);
            const yy = mid + u * Math.max(0, bot - mid - lowH - 3);
            return <circle key={i} cx={f(cx + (i % 2 ? 0.8 : -0.8) * (0.4 + u))} cy={f(yy)} r={0.85} fill="var(--nt-star)" opacity={f(0.5 + 0.5 * (1 - u))} />;
          })}
          {/* 쌓이는 자리에 튀는 알갱이 */}
          {[0, 1].map((i) => {
            const u = flow(t, 2, i / 2 + 0.25);
            const by = bot - lowH - 3 + (i ? 0 : 1);
            return <circle key={`s${i}`} cx={f(cx + (i ? 1 : -1) * u * 5)} cy={f(by - Math.sin(u * Math.PI) * 3)} r={0.7} fill="var(--nt-glow)" opacity={f(1 - u)} />;
          })}
        </g>
      )}
      <path d={glass} fill="var(--nt-glass)" fillOpacity={0.07} stroke="var(--nt-glass)" strokeOpacity={0.6} strokeWidth={1.2} />
      {/* 유리 반사 */}
      <path d={`M${f(cx - hw * 0.62)} ${f(top + 5)}Q${f(cx - hw * 0.55)} ${f(mid - bulge * 0.9)} ${f(cx - hw * 0.2)} ${f(mid - 6)}`} fill="none" stroke="var(--nt-star)" strokeOpacity={0.35} strokeWidth={1.4} strokeLinecap="round" />
      <rect x={f(cx - hw - 6)} y={top - 6} width={f(hw * 2 + 12)} height={6} rx={2} fill="var(--nt-wood)" />
      <rect x={f(cx - hw - 6)} y={bot} width={f(hw * 2 + 12)} height={6} rx={2} fill="var(--nt-wood)" />
      <path d={`M${f(cx - hw - 3)} ${top}V${bot}M${f(cx + hw + 3)} ${top}V${bot}`} stroke="var(--nt-wood-2)" strokeWidth={2.2} />
      {/* 디데이: 반짝이 */}
      {done &&
        [0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i / 6) * TAU + 0.4;
          const r = hw * 1.3 + 6 * wave(t, 1, i / 6);
          const op = 0.5 + 0.5 * wave(t, 2, i / 3);
          return <Sparkle key={i} x={f(cx + Math.cos(a) * r)} y={f(mid + Math.sin(a) * r * 1.2)} s={2.6} op={op} />;
        })}
    </g>
  );
}

function Sparkle({ x, y, s, op }: { x: number; y: number; s: number; op: number }) {
  return <path d={`M${x} ${f(y - s * 2)}L${f(x + s * 0.5)} ${f(y - s * 0.5)}L${f(x + s * 2)} ${y}L${f(x + s * 0.5)} ${f(y + s * 0.5)}L${x} ${f(y + s * 2)}L${f(x - s * 0.5)} ${f(y + s * 0.5)}L${f(x - s * 2)} ${y}L${f(x - s * 0.5)} ${f(y - s * 0.5)}Z`} fill="var(--nt-star)" opacity={f(Math.max(0, op))} />;
}

/** 은은한 성운 */
function Nebula({ id, cx, cy, r }: { id: string; cx: number; cy: number; r: number }) {
  return (
    <>
      <defs>
        <radialGradient id={`${id}neb`}>
          <stop offset="0" stopColor="var(--nt-night-2)" stopOpacity={0.9} />
          <stop offset="1" stopColor="var(--nt-night-2)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <ellipse cx={cx} cy={cy} rx={r} ry={r * 0.7} fill={`url(#${id}neb)`} />
    </>
  );
}

// ───────────────────────── 1. 디데이 모래시계 (2×2) ─────────────────────────
function DdaySand({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const xs = list(d);
  const x = xs[0];
  const next = xs[1];
  return (
    <svg {...svgProps("디데이 모래시계", S, S)}>
      <Sky id={id} hour={23} w={S} h={S} starsTo={190} t={t} />
      <Nebula id={id} cx={60} cy={100} r={80} />
      {!x ? (
        <>
          <g opacity={0.35}>
            <Glass id={`${id}g`} cx={100} top={36} bot={136} hw={30} x={{ title: "", days: 7 }} />
          </g>
          <Empty cx={100} cy={164} small />
        </>
      ) : (
        <>
          <Glass id={`${id}g`} cx={54} top={32} bot={168} hw={33} x={x} t={t} />
          <g>
            <text x={108} y={60} fontSize="11" fontWeight={700} fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
              {trunc(x.title, 7)}
            </text>
            <text x={106} y={98} fontSize={x.days === 0 ? 24 : x.days >= 1000 ? 25 : 32} fontWeight={900} fill="var(--nt-text)" letterSpacing={-1} {...outline}>
              {dLabel(x.days)}
            </text>
            <text x={108} y={117} fontSize="8.5" fill="var(--nt-glow)" {...outline} strokeWidth={2.4}>
              {x.days === 0 ? "모래가 다 내려왔어요" : `${spanName(ddaySpan(x.days))} 모래시계`}
            </text>
            {x.days > 0 && (
              <>
                <rect x={108} y={126} width={78} height={4} rx={2} fill="var(--nt-star)" opacity={0.15} />
                <rect x={108} y={126} width={f(Math.max(3, 78 * passed(x)))} height={4} rx={2} fill="var(--nt-glow)" />
                <text x={108} y={142} fontSize="8" fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
                  {Math.round(passed(x) * 100)}% 흘렀어요
                </text>
              </>
            )}
            {next && (
              <text x={108} y={176} fontSize="8" fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
                다음 · {trunc(next.title, 5)} {dLabel(next.days)}
              </text>
            )}
          </g>
        </>
      )}
    </svg>
  );
}

// ───────────────────────── 2. 디데이 공전 (2×2) ─────────────────────────
/** 궤도 한 바퀴 = 기간. 행성이 깃발(맨 위)에서 출발해 시계 방향으로 돌고, 다시 깃발에 닿으면 디데이 */
function DdayOrbit({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const xs = list(d);
  const x = xs[0];
  const next = xs[1];
  const cx = 100;
  const cy = 102;
  const R = 66;
  const span = x ? ddaySpan(x.days) : 30;
  const p = x ? passed(x) : 0;
  const ang = -Math.PI / 2 + p * TAU;
  const pt = (a: number, r = R) => [f(cx + Math.cos(a) * r), f(cy + Math.sin(a) * r)] as const;
  const arc = (a0: number, a1: number, r = R) => {
    const [x0, y0] = pt(a0, r);
    const [x1, y1] = pt(a1, r);
    return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const top = -Math.PI / 2;
  const ticks = span <= 30 ? span : 10;
  const [px, py] = pt(ang);
  const moonA = TAU * (t ?? 0);
  const done = x?.days === 0;
  return (
    <svg {...svgProps("디데이 공전", S, S)}>
      <defs>
        <radialGradient id={`${id}core`}>
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={0.22} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${id}pl`} cx="0.35" cy="0.35">
          <stop offset="0" stopColor="var(--nt-star)" />
          <stop offset="0.45" stopColor={PLANET[0]} />
          <stop offset="1" stopColor="var(--nt-ink)" />
        </radialGradient>
      </defs>
      <Sky id={id} hour={23} w={S} h={S} starsTo={190} t={t} />
      <Nebula id={id} cx={cx} cy={cy} r={95} />
      <circle cx={cx} cy={cy} r={R - 10} fill={`url(#${id}core)`} />
      {/* 궤도와 날 눈금 */}
      <circle cx={cx} cy={cy} r={R} fill="none" stroke="var(--nt-glass)" strokeOpacity={0.2} strokeWidth={1} strokeDasharray="2 3" />
      {Array.from({ length: ticks }, (_, i) => {
        const a = top + (i / ticks) * TAU;
        const lit = i / ticks <= p + 1e-9;
        const [x0, y0] = pt(a, R + 4);
        const [x1, y1] = pt(a, R + (i % (ticks >= 30 ? 5 : ticks >= 10 ? 5 : 1) === 0 ? 9 : 7));
        return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={lit ? "var(--nt-glow)" : "var(--nt-glass)"} strokeOpacity={lit ? 0.85 : 0.3} strokeWidth={1} strokeLinecap="round" />;
      })}
      {x && p > 0.002 && (
        <>
          <path d={arc(top, ang)} fill="none" stroke="var(--nt-glow)" strokeOpacity={0.4} strokeWidth={2} strokeLinecap="round" />
          {/* 혜성 꼬리: 행성 바로 뒤가 가장 밝다 */}
          {[0.5, 0.32, 0.18].map((w, i) => {
            const a0 = Math.max(top, ang - w);
            return a0 < ang ? <path key={i} d={arc(a0, ang)} fill="none" stroke="var(--nt-glow)" strokeOpacity={f(0.25 + i * 0.25)} strokeWidth={2.5 + i} strokeLinecap="round" /> : null;
          })}
        </>
      )}
      {/* 도착 깃발 (맨 위) */}
      <g>
        <line x1={cx} y1={cy - R} x2={cx} y2={cy - R - 15} stroke="var(--nt-star)" strokeWidth={1.2} />
        <path d={`M${cx} ${cy - R - 15}L${f(cx + 11 + 1.5 * wave(t, 2))} ${cy - R - 11.5}L${cx} ${cy - R - 8}Z`} fill="var(--nt-red)" />
        <circle cx={cx} cy={cy - R} r={2.4} fill="var(--nt-star)" />
      </g>
      {x && (
        <g>
          <circle cx={px} cy={py} r={13} fill="var(--nt-glow)" opacity={f(0.12 + 0.06 * wave(t, 2))} />
          <circle cx={px} cy={py} r={7} fill={`url(#${id}pl)`} />
          <ellipse cx={px} cy={py} rx={11.5} ry={3.2} fill="none" stroke="var(--nt-star)" strokeOpacity={0.7} strokeWidth={1} transform={`rotate(-20 ${px} ${py})`} />
          <circle cx={f(px + Math.cos(moonA) * 14)} cy={f(py + Math.sin(moonA) * 14 * 0.55)} r={1.8} fill="var(--nt-moon)" />
        </g>
      )}
      {done &&
        [0, 1, 2, 3, 4].map((i) => (
          <Sparkle key={i} x={f(cx + Math.cos(top + (i - 2) * 0.5) * (R + 18))} y={f(cy + Math.sin(top + (i - 2) * 0.5) * (R + 18) + 6)} s={2.4} op={0.5 + 0.5 * wave(t, 2, i / 5)} />
        ))}
      <g textAnchor="middle">
        {x ? (
          <>
            <text x={cx} y={cy - 16} fontSize="10" fontWeight={700} fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
              {trunc(x.title, 8)}
            </text>
            <text x={cx} y={cy + 13} fontSize={x.days === 0 ? 22 : x.days >= 1000 ? 22 : 29} fontWeight={900} fill="var(--nt-text)" letterSpacing={-1} {...outline}>
              {dLabel(x.days)}
            </text>
            <text x={cx} y={cy + 28} fontSize="8" fill="var(--nt-glow)" {...outline} strokeWidth={2.4}>
              {done ? "한 바퀴 다 돌았어요" : `${spanName(span)} 궤도 · ${Math.round(p * 100)}%`}
            </text>
          </>
        ) : (
          <Empty cx={cx} cy={cy} small />
        )}
        {next && (
          <text x={cx} y={193} fontSize="8" fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
            다음 · {trunc(next.title, 6)} {dLabel(next.days)}
          </text>
        )}
      </g>
    </svg>
  );
}

// ───────────────────────── 3. 디데이 행성계 (4×2) ─────────────────────────
/** 왼쪽 해 = 오늘. 디데이마다 행성 하나, 해에서 멀수록 남은 날이 많다 — 하루 지날 때마다 해 쪽으로 다가온다 */
function DdaySolar({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const xs = list(d).slice(0, 5);
  const sx = -6;
  const sy = 100;
  const maxD = Math.max(30, ...xs.map((x) => x.days));
  const L = Math.log(1 + maxD);
  const xOf = (days: number) => 58 + 290 * (Math.log(1 + days) / L);
  const n = xs.length;
  const ys = xs.map((_, i) => (n === 1 ? sy : 46 + (i * (150 - 46)) / (n - 1)));
  const rings = [7, 30, 100, 365].filter((v) => v <= maxD * 1.05);
  const stars = useMemo(() => Array.from({ length: 3 }, (_, i) => ({ x: 60 + hash(i * 5.1) * 330, y: 20 + hash(i * 8.3) * 150 })), []);
  return (
    <svg {...svgProps("디데이 행성계")}>
      <defs>
        <radialGradient id={`${id}sun`}>
          <stop offset="0" stopColor="var(--nt-star)" />
          <stop offset="0.35" stopColor="var(--nt-glow)" />
          <stop offset="1" stopColor="var(--nt-glow-deep)" stopOpacity={0} />
        </radialGradient>
        {xs.map((_, i) => (
          <radialGradient key={i} id={`${id}p${i}`} cx="0.35" cy="0.35">
            <stop offset="0" stopColor="var(--nt-star)" />
            <stop offset="0.45" stopColor={PLANET[i]} />
            <stop offset="1" stopColor="var(--nt-ink)" />
          </radialGradient>
        ))}
      </defs>
      <Sky id={id} hour={23} w={W} h={H} starsTo={185} t={t} />
      <Nebula id={id} cx={200} cy={100} r={200} />
      {/* 별똥별 하나 */}
      {(() => {
        const u = flow(t, 1);
        const s = stars[0];
        return u < 0.35 ? <line x1={f(s.x + u * 120)} y1={f(s.y + u * 40)} x2={f(s.x + u * 120 - 16)} y2={f(s.y + u * 40 - 5)} stroke="var(--nt-star)" strokeOpacity={f(1 - u / 0.35)} strokeWidth={1.2} strokeLinecap="round" /> : null;
      })()}
      {/* 기간 눈금 궤도 (1주·30일·100일·1년) */}
      {rings.map((v) => {
        const r = xOf(v) - sx;
        return (
          <g key={v}>
            <circle cx={sx} cy={sy} r={f(r)} fill="none" stroke="var(--nt-glass)" strokeOpacity={0.13} strokeDasharray="1.5 4" />
            <text x={f(sx + r)} y={186} textAnchor="middle" fontSize="7" fill="var(--nt-muted)" opacity={0.8}>
              {v === 7 ? "1주" : v === 365 ? "1년" : `${v}일`}
            </text>
          </g>
        );
      })}
      {/* 해 = 오늘 */}
      <circle cx={sx} cy={sy} r={f(46 + 3 * wave(t, 1))} fill={`url(#${id}sun)`} opacity={0.55} />
      <circle cx={sx} cy={sy} r={24} fill={`url(#${id}sun)`} />
      <text x={sx} y={sy + 3.5} textAnchor="middle" fontSize="10" fontWeight={900} fill="var(--nt-note-ink)">
        오늘
      </text>
      {!n ? (
        <Empty cx={215} cy={96} />
      ) : (
        xs.map((x, i) => {
          const px0 = xOf(x.days);
          const py0 = ys[i];
          const r = Math.hypot(px0 - sx, py0 - sy);
          const a0 = Math.atan2(py0 - sy, px0 - sx);
          // 제 궤도를 따라 살짝 흔들리며 돈다
          const a = a0 + (0.9 * wave(t, 1, i / 5)) / r;
          const px = f(sx + Math.cos(a) * r);
          const py = f(sy + Math.sin(a) * r);
          const rad = i === 0 ? 8.5 : 6.5;
          const done = x.days === 0;
          return (
            <g key={`${x.title}${i}`}>
              <path d={`M${f(sx + Math.cos(a0 - 0.32) * r)} ${f(sy + Math.sin(a0 - 0.32) * r)}A${f(r)} ${f(r)} 0 0 1 ${f(sx + Math.cos(a0 + 0.32) * r)} ${f(sy + Math.sin(a0 + 0.32) * r)}`} fill="none" stroke={PLANET[i]} strokeOpacity={0.4} strokeWidth={1} />
              <circle cx={px} cy={py} r={rad + 5} fill={PLANET[i]} opacity={f(0.16 + 0.06 * wave(t, 2, i / 5))} />
              <circle cx={px} cy={py} r={rad} fill={`url(#${id}p${i})`} />
              {i === 0 && <ellipse cx={px} cy={py} rx={rad + 5} ry={2.8} fill="none" stroke="var(--nt-star)" strokeOpacity={0.6} transform={`rotate(-18 ${px} ${py})`} />}
              {done && <Sparkle x={f(px + 12)} y={f(py - 10)} s={2.4} op={0.5 + 0.5 * wave(t, 2)} />}
              <text x={f(px + rad + 6)} y={f(py - 2)} fontSize={i === 0 ? 15 : 12} fontWeight={900} fill="var(--nt-text)" {...outline}>
                {dLabel(x.days)}
              </text>
              <text x={f(px + rad + 6)} y={f(py + 9)} fontSize="8.5" fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
                {trunc(x.title, 9)}
              </text>
            </g>
          );
        })
      )}
      <text x={404} y={18} textAnchor="end" fontSize="8" fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
        해에 가까울수록 곧 · 하루마다 다가와요
      </text>
    </svg>
  );
}

// ───────────────────────── 4. 디데이 모래시계들 (4×2) ─────────────────────────
function DdaySands({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const xs = list(d).slice(0, 3);
  const n = xs.length;
  const centers = n === 1 ? [200] : n === 2 ? [120, 280] : [62, 200, 338];
  return (
    <svg {...svgProps("디데이 모래시계들")}>
      <Sky id={id} hour={23} w={W} h={H} starsTo={185} t={t} />
      <Nebula id={id} cx={200} cy={90} r={190} />
      {!n ? (
        <>
          <g opacity={0.35}>
            <Glass id={`${id}e`} cx={200} top={30} bot={110} hw={26} x={{ title: "", days: 7 }} />
          </g>
          <Empty cx={200} cy={146} />
        </>
      ) : (
        xs.map((x, i) => {
          const cx = centers[i];
          return (
            <g key={`${x.title}${i}`}>
              <Glass id={`${id}g${i}`} cx={cx} top={22} bot={118} hw={i === 0 ? 27 : 24} x={x} t={t} />
              <g textAnchor="middle">
                <text x={cx} y={146} fontSize={i === 0 ? 22 : 19} fontWeight={900} fill="var(--nt-text)" letterSpacing={-0.5} {...outline}>
                  {dLabel(x.days)}
                </text>
                <text x={cx} y={161} fontSize="9.5" fontWeight={700} fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
                  {trunc(x.title, 10)}
                </text>
                <text x={cx} y={175} fontSize="7.5" fill="var(--nt-glow)" {...outline} strokeWidth={2.2}>
                  {x.days === 0 ? "오늘이에요!" : `${spanName(ddaySpan(x.days))} 모래시계 · ${Math.round(passed(x) * 100)}%`}
                </text>
              </g>
            </g>
          );
        })
      )}
    </svg>
  );
}

export const DDAY_SCENES = [
  { key: "dday-orbit", title: "디데이 공전", note: "궤도 한 바퀴 = 디데이까지의 기간. 행성이 깃발에서 출발해 한 바퀴 돌아오면 디데이", wide: false, path: "/dday", C: DdayOrbit, mood: "dday" as const, night: true, dated: true },
  { key: "dday-sand", title: "디데이 모래시계", note: "위 모래 = 남은 날, 아래 모래 = 지난 날. D-30이 되면 30일 모래시계가 새로 뒤집혀요", wide: false, path: "/dday", C: DdaySand, mood: "dday" as const, night: true, dated: true },
  { key: "dday-solar", title: "디데이 행성계", note: "해 = 오늘, 디데이마다 행성 하나 — 해에 가까울수록 곧. 하루마다 한 걸음씩 다가와요", wide: true, path: "/dday", C: DdaySolar, mood: "dday" as const, night: true, dated: true },
  { key: "dday-sands", title: "디데이 모래시계들", note: "가까운 디데이 3개를 모래시계 3개로", wide: true, path: "/dday", C: DdaySands, mood: "dday" as const, night: true, dated: true },
];
