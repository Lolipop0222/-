/**
 * 노을 풍경 후보 4장 (2026-12-06, 사용자: "너무 밤만 있으니까 우울하다. 낮도 하고 새벽도 하고 더욱 다양한 테마로").
 * 규칙은 밤 풍경과 같다 — 가로 400×190, 색은 .night-scene의 --dy-*·--nt-*·--s-*만, 움직임은 t(kit.tsx).
 */

import { useId, useMemo, type ComponentType } from "react";
import { clockHm, type SceneData } from "@/lib/scenes";
import { BrightSky, Header, SH, SW, TAU, f, flow, hash, subjColor, svgAttrs, todayRatio, topIdx, unitColors, wave } from "@/components/scenes/kit";

type P = { d: SceneData; t?: number };

// ───────────────────────── 노을 1. 노을 요트 ─────────────────────────
/** 최근 7일이 요트 7척 — 돛 높이 = 그날 공부, 돛 색 = 그날 가장 많이 한 과목. 해가 바다에 길게 비친다 */
function Yachts({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const sea = 118;
  const days = d.days.slice(-7);
  const max = Math.max(3600, ...days.map((x) => x.total));
  return (
    <svg {...svgAttrs("노을 요트")}>
      <defs>
        <linearGradient id={`${id}sea`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--dy-dusk-2)" />
          <stop offset="1" stopColor="var(--dy-dusk-sea)" />
        </linearGradient>
      </defs>
      <BrightSky id={id} light="dusk" w={SW} h={SH} sun={{ x: 300, y: sea - 4, r: 18 }} clouds={3} t={t} />
      <path d={`M0 ${sea}V${sea - 10}Q40 ${sea - 22} 90 ${sea - 8}L110 ${sea}Z`} fill="var(--dy-dusk-ink)" opacity={0.7} />
      <rect x={0} y={sea} width={SW} height={SH - sea} fill={`url(#${id}sea)`} />
      {/* 해 그림자 */}
      {Array.from({ length: 10 }, (_, i) => (
        <line
          key={i}
          x1={f(300 - 22 + i * 1.6)}
          x2={f(300 + 22 - i * 1.6)}
          y1={sea + 4 + i * 6.5}
          y2={sea + 4 + i * 6.5}
          stroke="var(--dy-dusk-3)"
          strokeWidth={1.6}
          strokeDasharray="8 5"
          strokeDashoffset={f(flow(t, 1, i * 0.1) * 13 * (i % 2 ? 1 : -1))}
          opacity={0.8 - i * 0.06}
        />
      ))}
      {days.map((day, i) => {
        const x = 30 + i * 52;
        const y = sea + 22 + (i % 2) * 18 + wave(t, 2, i * 0.13) * 1.5;
        const v = day.total / max;
        const k = topIdx(day.by);
        const mast = day.total > 0 ? 14 + v * 46 : 6;
        const tilt = wave(t, 1, i * 0.13) * 3;
        return (
          <g key={i}>
            <g transform={`rotate(${f(tilt)} ${x} ${f(y)})`}>
              <line x1={x} y1={f(y)} x2={x} y2={f(y - mast)} stroke="var(--dy-dusk-ink)" strokeWidth={1.2} />
              {day.total > 0 && (
                <>
                  <path d={`M${x + 1} ${f(y - mast)}Q${f(x + 6 + v * 14 + wave(t, 2, i * 0.2) * 1.5)} ${f(y - mast * 0.5)} ${x + 1} ${f(y - 4)}Z`} fill={k >= 0 ? subjColor(k) : "var(--dy-cream)"} />
                  <path d={`M${x - 1} ${f(y - mast * 0.8)}L${f(x - 6 - v * 8)} ${f(y - 4)}H${x - 1}Z`} fill="var(--dy-cream)" />
                </>
              )}
              <path d={`M${x - 14} ${f(y - 3)}H${x + 14}L${x + 9} ${f(y + 3)}H${x - 10}Z`} fill="var(--dy-dusk-ink)" />
            </g>
            <path d={`M${x - 12} ${f(y + 5)}h24`} stroke="var(--dy-dusk-3)" strokeWidth={0.8} opacity={0.5} strokeDasharray="3 3" strokeDashoffset={f(flow(t, 1, i * 0.2) * 6)} />
            <text x={x} y={f(y + 14)} textAnchor="middle" fontSize="7" fill="var(--dy-cream)" opacity={0.9}>
              {day.label}
            </text>
          </g>
        );
      })}
      {[0, 1].map((i) => {
        const x = 200 + i * 22 + wave(t, 1, i * 0.3) * 6;
        const y = 58 + i * 9;
        const w = wave(t, 3, i * 0.3) * 4;
        return <path key={i} d={`M${f(x - 7)} ${f(y - w)}Q${f(x - 3)} ${y - 3} ${f(x)} ${y}Q${f(x + 3)} ${y - 3} ${f(x + 7)} ${f(y - w)}`} stroke="var(--dy-dusk-ink)" strokeWidth={1.3} fill="none" />;
      })}
      <Header x={20} y={28} title={`이번 주 ${clockHm(d.weekSec)}`} sub="요트 7척 = 최근 7일 · 돛 = 그날 공부" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 노을 2. 노을 관람차 ─────────────────────────
/** 관람차 칸 14개 = 최근 14일 (불 켜진 칸 = 공부한 날, 색 = 그날 가장 많이 한 과목). 테두리 전구가 돌며 반짝인다 */
function Ferris({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const cx = 280;
  const cy = 88;
  const R = 66;
  const days = d.days;
  const max = Math.max(3600, ...days.map((x) => x.total));
  const bulbs = 28;
  const chase = Math.floor(flow(t, 1) * bulbs);
  const lit = days.filter((x) => x.total > 0).length;
  return (
    <svg {...svgAttrs("노을 관람차")}>
      <BrightSky id={id} light="dusk" w={SW} h={SH} sun={{ x: 120, y: 150, r: 16 }} clouds={2} t={t} />
      {/* 먼 도시 */}
      {Array.from({ length: 18 }, (_, i) => (
        <rect key={i} x={i * 23} y={f(150 - 10 - hash(i * 3.3) * 26)} width={20} height={60} fill="var(--dy-dusk-ink)" opacity={0.55} />
      ))}
      {/* 지지대 */}
      <path d={`M${cx - 44} 170L${cx} ${cy}L${cx + 44} 170`} stroke="var(--dy-dusk-ink)" strokeWidth={4} fill="none" />
      {/* 바퀴 */}
      <circle cx={cx} cy={cy} r={R} fill="none" stroke="var(--dy-dusk-ink)" strokeWidth={2.6} />
      <circle cx={cx} cy={cy} r={R - 10} fill="none" stroke="var(--dy-dusk-ink)" strokeWidth={1} />
      {days.map((_, i) => {
        const a = (i / days.length) * TAU - Math.PI / 2;
        return <line key={i} x1={cx} y1={cy} x2={f(cx + R * Math.cos(a))} y2={f(cy + R * Math.sin(a))} stroke="var(--dy-dusk-ink)" strokeWidth={0.9} />;
      })}
      {Array.from({ length: bulbs }, (_, i) => {
        const a = (i / bulbs) * TAU;
        const on = t === undefined ? i % 2 === 0 : (i - chase + bulbs) % bulbs < 3 || (i - chase + bulbs) % 7 === 0;
        return <circle key={i} cx={f(cx + R * Math.cos(a))} cy={f(cy + R * Math.sin(a))} r={1.6} fill="var(--nt-glow)" opacity={on ? 1 : 0.3} />;
      })}
      <circle cx={cx} cy={cy} r={6} fill="var(--dy-dusk-ink)" />
      {/* 칸: 오늘이 맨 위, 시계 방향으로 지난날 */}
      {days.map((day, i) => {
        const j = days.length - 1 - i;
        const a = -Math.PI / 2 - (j / days.length) * TAU;
        const x = cx + R * Math.cos(a);
        const y = cy + R * Math.sin(a);
        const k = topIdx(day.by);
        const v = day.total / max;
        const sw = wave(t, 1, i * 0.07) * 4;
        return (
          <g key={i} transform={`rotate(${f(sw)} ${f(x)} ${f(y)})`}>
            <line x1={f(x)} y1={f(y)} x2={f(x)} y2={f(y + 5)} stroke="var(--dy-dusk-ink)" strokeWidth={1} />
            <rect x={f(x - 6)} y={f(y + 4)} width={12} height={11} rx={3} fill="var(--dy-dusk-ink)" />
            {day.total > 0 && <rect x={f(x - 4)} y={f(y + 6)} width={8} height={5} rx={1.4} fill={k >= 0 ? subjColor(k) : "var(--nt-glow)"} opacity={f(0.55 + v * 0.45)} />}
            {i === days.length - 1 && <circle cx={f(x)} cy={f(y + 9.5)} r={9} fill="none" stroke="var(--nt-glow)" strokeWidth={1} opacity={f(0.5 + 0.5 * wave(t, 2))} />}
          </g>
        );
      })}
      {/* 앞쪽 줄 전구 */}
      <path d="M0 150Q100 166 200 152" stroke="var(--dy-dusk-ink)" strokeWidth={0.6} fill="none" />
      {Array.from({ length: 12 }, (_, i) => {
        const x = 8 + i * 16.5;
        const y = 150 + Math.sin((x / 200) * Math.PI) * 9;
        return <circle key={i} cx={f(x)} cy={f(y + 2)} r={1.8} fill={subjColor(i % 6)} opacity={f(0.65 + 0.35 * wave(t, 2, i * 0.09))} />;
      })}
      <rect x={0} y={170} width={SW} height={20} fill="var(--dy-dusk-ink)" />
      <Header x={20} y={28} title={`불 켜진 칸 ${lit}개`} sub="관람차 14칸 = 최근 14일 · 맨 위가 오늘" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 노을 3. 노을 자전거길 ─────────────────────────
/** 강변을 달리는 자전거 — 뒤에 날리는 리본 = 오늘 공부한 과목(길이 = 시간). 가로수와 강물이 뒤로 흐른다 */
function Bike({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const lv = todayRatio(d);
  const road = 152;
  const bx = 250;
  const go = flow(t, 1);
  const ribbon = d.todayBy.map((v, k) => ({ v, k })).filter((x) => x.v > 0);
  const tot = Math.max(1, d.todaySec);
  const len = 30 + lv * 170;
  const segs = ribbon.map((r) => (r.v / tot) * len);
  const starts = segs.map((_, i) => segs.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <svg {...svgAttrs("노을 자전거길")}>
      <defs>
        <linearGradient id={`${id}river`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--dy-dusk-2)" />
          <stop offset="1" stopColor="var(--dy-dusk-sea)" />
        </linearGradient>
      </defs>
      <BrightSky id={id} light="dusk" w={SW} h={SH} sun={{ x: 92, y: 98, r: 17 }} clouds={2} t={t} />
      {/* 건너편 도시 + 다리 */}
      {Array.from({ length: 16 }, (_, i) => (
        <rect key={i} x={i * 26} y={f(112 - hash(i * 2.1) * 30)} width={22} height={40} fill="var(--dy-dusk-ink)" opacity={0.5} />
      ))}
      <path d="M0 112H400" stroke="var(--dy-dusk-ink)" strokeWidth={2} opacity={0.6} />
      <rect x={0} y={112} width={SW} height={30} fill={`url(#${id}river)`} />
      {Array.from({ length: 5 }, (_, i) => (
        <line key={i} x1={0} x2={SW} y1={116 + i * 5} y2={116 + i * 5} stroke="var(--dy-dusk-3)" strokeWidth={0.8} strokeDasharray={`${10 + i * 3} ${20 + i * 5}`} strokeDashoffset={f(go * (30 + i * 8))} opacity={0.5} />
      ))}
      {/* 가로수 (50마다 되풀이 → 한 바퀴에 한 칸 뒤로) */}
      <g transform={`translate(${f(go * 100)} 0)`}>
        {Array.from({ length: 7 }, (_, i) => {
          const x = (i - 1) * 100 - 20;
          return (
            <g key={i}>
              <line x1={x} y1={road} x2={x} y2={road - 26} stroke="var(--dy-dusk-ink)" strokeWidth={2.2} />
              <circle cx={x} cy={road - 34} r={13} fill="var(--dy-dusk-ink)" />
              <circle cx={x + 8} cy={road - 28} r={9} fill="var(--dy-dusk-ink)" />
            </g>
          );
        })}
      </g>
      <rect x={0} y={road} width={SW} height={SH - road} fill="var(--dy-dusk-ink)" />
      <g transform={`translate(${f(go * 40)} 0)`}>
        {Array.from({ length: 12 }, (_, i) => (
          <rect key={i} x={(i - 1) * 40} y={road + 10} width={20} height={2} fill="var(--dy-dusk-3)" opacity={0.6} />
        ))}
      </g>
      {/* 리본 = 오늘 과목 */}
      {ribbon.map((r, i) => {
        const seg = segs[i];
        const x0 = bx - 18 - starts[i];
        const pts = Array.from({ length: 9 }, (_, j) => {
          const x = x0 - (seg * j) / 8;
          const y = road - 26 + wave(t, 2, (bx - x) / 120) * 4 + ((bx - x) / 200) * 6;
          return `${f(x)},${f(y)}`;
        });
        return <polyline key={r.k} points={pts.join(" ")} stroke={subjColor(r.k)} strokeWidth={4} fill="none" strokeLinecap="round" />;
      })}
      {/* 자전거 + 사람 */}
      <g transform={`translate(${bx} ${f(road - 11 + Math.abs(wave(t, 4)) * -0.8)})`}>
        {[-14, 14].map((wx) => (
          <g key={wx} transform={`translate(${wx} 0)`}>
            <circle r={10} fill="none" stroke="var(--dy-cream)" strokeWidth={1.6} />
            {[0, 1, 2].map((s) => {
              const a = go * TAU * 3 + (s * Math.PI) / 3;
              return <line key={s} x1={f(-9 * Math.cos(a))} y1={f(-9 * Math.sin(a))} x2={f(9 * Math.cos(a))} y2={f(9 * Math.sin(a))} stroke="var(--dy-cream)" strokeWidth={0.6} />;
            })}
          </g>
        ))}
        <path d="M-14 0L-2 0L8 -14H-6ZM-2 0L-8 -16M14 0L8 -14L10 -18" stroke="var(--dy-red)" strokeWidth={1.8} fill="none" strokeLinejoin="round" />
        <path d="M-11 -17h6" stroke="var(--dy-cream)" strokeWidth={2} />
        {/* 다리 (페달) */}
        {(() => {
          const a = go * TAU * 3;
          const px = -2 + 4 * Math.cos(a);
          const py = 4 * Math.sin(a);
          return <path d={`M-6 -24L${f(px - 2)} ${f(py - 8)}L${f(px)} ${f(py)}`} stroke="var(--dy-hair)" strokeWidth={2} fill="none" strokeLinecap="round" />;
        })()}
        <path d="M-7 -24L1 -34L9 -18" stroke="var(--dy-cream)" strokeWidth={4} fill="none" strokeLinecap="round" />
        <circle cx={2} cy={-39} r={4} fill="var(--dy-skin)" />
        <path d="M-2 -40q4 -8 9 -1" fill="var(--dy-hair)" />
        {d.running && <path d="M18 -16l40 -6v14Z" fill="var(--nt-glow)" opacity={0.35} />}
      </g>
      <Header x={20} y={28} title={d.todaySec > 0 ? `오늘 ${clockHm(d.todaySec)} 달렸어요` : "출발 준비"} sub="리본 = 오늘 공부한 과목 · 길이 = 시간" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 노을 4. 한옥 마을 노을 ─────────────────────────
/** 처마 밑 청사초롱 7개 = 최근 7일(공부한 만큼 밝게). 감나무 감 = 오늘 20분마다 하나. 굴뚝 연기가 오른다 */
function Hanok({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const days = d.days.slice(-7);
  const max = Math.max(3600, ...days.map((x) => x.total));
  const n = Math.min(24, Math.round(d.todaySec / 1200));
  const colors = useMemo(() => unitColors(d.todayBy, n, subjColor), [d.todayBy, n]);
  const persim = useMemo(() => Array.from({ length: n }, (_, i) => ({ x: 58 + (hash(i * 3.3) - 0.5) * 70, y: 70 + hash(i * 5.7) * 50 })), [n]);
  return (
    <svg {...svgAttrs("한옥 마을 노을")}>
      <defs>
        <radialGradient id={`${id}lan`}>
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={0.8} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <BrightSky id={id} light="dusk" w={SW} h={SH} sun={{ x: 330, y: 70, r: 16 }} clouds={2} t={t} />
      {/* 먼 산 */}
      <path d="M0 120Q60 84 130 108T260 96T400 104V190H0Z" fill="var(--dy-mtn-2)" opacity={0.8} />
      {/* 굴뚝 연기 */}
      {Array.from({ length: 6 }, (_, i) => {
        const u = flow(t, 1, i / 6);
        return <circle key={i} cx={f(372 - u * 18 + wave(t, 2, i / 6) * 3)} cy={f(92 - u * 34)} r={f(3 + u * 6)} fill="var(--dy-cloud)" opacity={f(0.55 * (1 - u))} />;
      })}
      <rect x={366} y={90} width={10} height={20} fill="var(--dy-dusk-ink)" />
      {/* 감나무 */}
      <path d="M58 170Q54 140 60 120M60 130Q40 110 30 92M60 124Q80 104 92 86M58 112Q56 90 62 70" stroke="var(--dy-dusk-ink)" strokeWidth={4} fill="none" strokeLinecap="round" />
      {[
        [30, 90],
        [92, 84],
        [62, 68],
        [44, 104],
        [80, 102],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={16} fill="var(--dy-dusk-ink)" opacity={0.55} />
      ))}
      {persim.map((p, i) => (
        <g key={i}>
          <circle cx={f(p.x)} cy={f(p.y + wave(t, 1, i * 0.1) * 0.8)} r={3.6} fill="var(--dy-persimmon)" />
          <circle cx={f(p.x)} cy={f(p.y - 3)} r={1.1} fill={colors[i]} />
        </g>
      ))}
      {/* 한옥 지붕 (곡선 처마) */}
      {[
        [110, 108, 170],
        [232, 112, 168],
      ].map(([x, y, w], i) => (
        <g key={i}>
          <rect x={x + 14} y={y + 8} width={w - 28} height={190 - y} fill="var(--dy-wall)" />
          {Array.from({ length: Math.floor((w - 28) / 22) }, (_, j) => (
            <rect key={j} x={x + 20 + j * 22} y={y + 22} width={16} height={22} fill="var(--nt-glow)" opacity={0.8} stroke="var(--dy-wood-2)" strokeWidth={1.2} />
          ))}
          <path d={`M${x - 8} ${y + 4}Q${x + w / 2} ${y + 14} ${x + w + 8} ${y + 4}L${x + w - 12} ${y - 18}Q${x + w / 2} ${y - 12} ${x + 12} ${y - 18}Z`} fill="var(--dy-dusk-ink)" />
          <path d={`M${x + 12} ${y - 18}Q${x + w / 2} ${y - 12} ${x + w - 12} ${y - 18}`} stroke="var(--dy-roof)" strokeWidth={2} fill="none" />
          {Array.from({ length: 12 }, (_, j) => (
            <line key={j} x1={x + 4 + (j * (w - 8)) / 11} y1={y - 12} x2={x + 2 + (j * (w - 4)) / 11} y2={y + 6} stroke="var(--dy-roof)" strokeWidth={0.6} opacity={0.7} />
          ))}
        </g>
      ))}
      <rect x={100} y={176} width={300} height={14} fill="var(--dy-dusk-ink)" />
      {/* 청사초롱 = 최근 7일 */}
      <path d="M110 94Q252 108 400 96" stroke="var(--dy-dusk-ink)" strokeWidth={0.8} fill="none" />
      {days.map((day, i) => {
        const x = 128 + i * 40;
        const y = 98 + Math.sin(((x - 110) / 290) * Math.PI) * 8;
        const v = day.total / max;
        const sw = wave(t, 1, i * 0.12) * 5;
        const k = topIdx(day.by);
        return (
          <g key={i} transform={`rotate(${f(sw)} ${x} ${f(y)})`}>
            {day.total > 0 && <circle cx={x} cy={f(y + 14)} r={f(10 + v * 12)} fill={`url(#${id}lan)`} opacity={f(0.5 + v * 0.5)} />}
            <line x1={x} y1={f(y)} x2={x} y2={f(y + 5)} stroke="var(--dy-dusk-ink)" strokeWidth={0.8} />
            <rect x={x - 5} y={f(y + 5)} width={10} height={6} rx={2} fill={day.total > 0 ? "var(--dy-red)" : "var(--dy-roof)"} />
            <rect x={x - 5} y={f(y + 11)} width={10} height={7} rx={2} fill={day.total > 0 ? "var(--s-math)" : "var(--dy-roof)"} />
            {day.total > 0 && <rect x={x - 3} y={f(y + 8)} width={6} height={7} rx={1.5} fill="var(--nt-glow)" opacity={f(0.4 + v * 0.6)} />}
            <path d={`M${x} ${f(y + 18)}v5`} stroke={k >= 0 ? subjColor(k) : "var(--dy-roof)"} strokeWidth={1.4} />
            <text x={x} y={f(y + 33)} textAnchor="middle" fontSize="7" fill="var(--dy-cream)" stroke="var(--dy-dusk-ink)" strokeWidth={2} paintOrder="stroke">
              {day.label}
            </text>
          </g>
        );
      })}
      <Header x={20} y={28} title={`감 ${n}개 열렸어요`} sub="감 = 오늘 20분마다 · 초롱 = 최근 7일" running={d.running} />
    </svg>
  );
}

export const DUSK_SCENES: { key: string; title: string; note: string; wide: boolean; path: string; mood: "dusk"; C: ComponentType<P> }[] = [
  { key: "yachts", title: "노을 요트", note: "최근 7일이 요트 7척 — 돛 높이 = 그날 공부, 돛 색 = 가장 많이 한 과목", wide: true, path: "/stats", mood: "dusk", C: Yachts },
  { key: "ferris", title: "노을 관람차", note: "관람차 14칸 = 최근 14일, 공부한 날마다 불이 켜져요 (맨 위가 오늘)", wide: true, path: "/stats", mood: "dusk", C: Ferris },
  { key: "bike", title: "노을 자전거길", note: "강변을 달리는 자전거 — 뒤에 날리는 리본 = 오늘 공부한 과목", wide: true, path: "/timer", mood: "dusk", C: Bike },
  { key: "hanok", title: "한옥 마을 노을", note: "감 = 오늘 20분마다 하나, 처마 밑 초롱 7개 = 최근 7일", wide: true, path: "/stats", mood: "dusk", C: Hanok },
];
