/**
 * 밤 풍경 후보 12장 (2026-12-06, 사용자: "공부시간 통계 디자인 진짜 마음에 들어. 최소 10가지 창의적이고 아름다운 후보를 만들고 검토받아").
 * 정식 5장(Scenes.tsx)과 같은 규칙: 가로 400×190(위젯 4×2)·정사각 200×200(2×2), 색은 .night-scene의 --nt-*·--s-*만,
 * 움직임은 t(0~1, kit.tsx — 한 바퀴에 정수 번)로. 사용자가 고른 것만 남기고 나머지는 지운다.
 * 통계 화면 「새 풍경 후보」(SceneGallery)와 위젯 설정(그림 고르기)에 「후보」로 보인다.
 */

import { useId, useMemo, type ComponentType } from "react";
import { clockHm, type SceneData } from "@/lib/scenes";
import { RANKED_SUBJECTS, SUBJECT_COLOR } from "@/lib/subjects";
import { Header, SANS, Sky, TAU, f, flow, hash, outline, phaseOf, shortH, topIdx, wave } from "@/components/scenes/kit";

type P = { d: SceneData; t?: number };
const W = 400;
const H = 190;
const S = 200;
const col = (k: number) => SUBJECT_COLOR[RANKED_SUBJECTS[k]];
/** 오늘 정도 (0~1): 공부 중이면 1, 아니면 오늘 ÷ max(최근 평균, 2시간) */
const todayLevel = (d: SceneData) => (d.running ? 1 : Math.min(1, d.todaySec / Math.max(d.avg14, 7200)));
const svgProps = (label: string, w = W, h = H) => ({
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: `0 0 ${w} ${h}`,
  className: "block h-auto w-full",
  fontFamily: SANS,
  role: "img",
  "aria-label": label,
});

// ───────────────────────── 1. 등대와 밤바다 ─────────────────────────
/** 등대 빛줄기 길이 = 오늘, 바다 위 배 7척 = 최근 7일(불빛 = 그날 공부). 빛이 바다를 훑고 배가 흔들린다 */
function Lighthouse({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const sea = 128;
  const lv = todayLevel(d);
  const days = d.days.slice(-7);
  const max = Math.max(1, ...days.map((x) => x.total));
  const lx = 336;
  const ly = 62;
  // 빛줄기: 위에서 내려다본 회전을 옆에서 본 모양 — 왼쪽(바다)으로 향할 때 길고 밝다
  const a = flow(t, 1, 0.15) * TAU;
  const reach = (90 + 230 * lv) * Math.cos(a);
  const spread = 7 + 10 * Math.abs(Math.sin(a));
  const beamOp = t === undefined ? 0.5 : 0.25 + 0.35 * Math.abs(Math.cos(a));
  return (
    <svg {...svgProps("등대와 밤바다")}>
      <defs>
        <linearGradient id={`${id}sea`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-sea-2)" />
          <stop offset="1" stopColor="var(--nt-ink)" />
        </linearGradient>
        <linearGradient id={`${id}beam`} x1={reach < 0 ? "1" : "0"} y1="0" x2={reach < 0 ? "0" : "1"} y2="0">
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={0.9} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </linearGradient>
        <radialGradient id={`${id}lamp`}>
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={0.9} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <Sky id={id} hour={d.hour} w={W} h={H} starsTo={100} t={t} />
      <path d={`M0 ${sea}L0 ${sea - 8}Q40 ${sea - 20} 80 ${sea - 10}T150 ${sea - 6}L170 ${sea}Z`} fill="var(--nt-far)" />
      <rect x={0} y={sea} width={W} height={H - sea} fill={`url(#${id}sea)`} />
      {/* 물결 */}
      {Array.from({ length: 7 }, (_, i) => (
        <path
          key={i}
          d={`M-80 ${sea + 6 + i * 8}H${W}`}
          stroke="var(--nt-glass)"
          strokeOpacity={0.12 + i * 0.015}
          strokeWidth={0.8}
          strokeDasharray={`${10 + i * 4} ${18 + i * 6}`}
          strokeDashoffset={f(flow(t, 1) * (28 + i * 10) * (i % 2 ? 1 : -1))}
        />
      ))}
      {/* 빛줄기 */}
      <polygon points={`${lx},${ly - 2} ${f(lx + reach)},${f(ly - spread)} ${f(lx + reach)},${f(ly + spread + 6)} ${lx},${ly + 3}`} fill={`url(#${id}beam)`} opacity={f(beamOp)} />
      {reach < 0 && <ellipse cx={f(lx + reach * 0.85)} cy={sea + 4} rx={f(Math.abs(reach) * 0.18)} ry={2} fill="var(--nt-glow)" opacity={f(0.12 * Math.abs(Math.cos(a)))} />}
      {/* 배 7척 (오른쪽 = 오늘) */}
      {days.map((day, i) => {
        const x = 26 + i * 40;
        const y = sea + 10 + (i % 2) * 14 + f(wave(t, 1, i * 0.17) * 1.4);
        const p = day.total / max;
        const tilt = wave(t, 1, i * 0.17 + 0.25) * 4;
        const today = i === days.length - 1;
        return (
          <g key={day.day}>
            {p > 0 && <ellipse cx={x - 5} cy={f(y + 12 + 6 * p)} rx={f(2 + 1.2 * wave(t, 2, i * 0.3))} ry={f(4 + 8 * p)} fill="var(--nt-glow)" opacity={f(0.1 + 0.22 * p)} />}
            <g transform={`rotate(${f(tilt)} ${x} ${y + 4})`}>
              <path d={`M${x - 11} ${y + 1}H${x + 12}L${x + 8} ${y + 6}H${x - 7}Z`} fill="var(--nt-near)" stroke="var(--nt-building-edge)" strokeWidth={0.6} />
              <path d={`M${x} ${y + 1}V${y - 15}`} stroke="var(--nt-muted)" strokeWidth={0.7} />
              <path d={`M${x + 1} ${y - 14}L${x + 9} ${y - 1}H${x + 1}Z`} fill="var(--nt-building-edge)" opacity={0.8} />
              {p > 0 && <circle cx={x - 5} cy={y - 2} r={f(5 + 9 * p)} fill={`url(#${id}lamp)`} opacity={f(0.5 + 0.5 * p)} />}
              <circle cx={x - 5} cy={y - 2} r={1.5} fill={p > 0 ? "var(--nt-glow)" : "var(--nt-window-off)"} />
            </g>
            <text x={x} y={H - 6} textAnchor="middle" fontSize="7.5" fontWeight={today ? 800 : 500} fill={today ? "var(--nt-text)" : "var(--nt-muted)"} {...outline} strokeWidth={2}>
              {day.label} {shortH(day.total)}
            </text>
          </g>
        );
      })}
      {/* 등대와 바위 */}
      <path d={`M300 ${sea + 6}Q312 ${sea - 18} 336 ${sea - 16}Q362 ${sea - 18} 376 ${sea + 6}Z`} fill="var(--nt-near)" />
      <path d={`M${lx - 9} ${sea - 14}L${lx - 6} ${ly + 8}H${lx + 6}L${lx + 9} ${sea - 14}Z`} fill="var(--nt-snow)" opacity={0.85} />
      {[0, 1, 2].map((j) => (
        <path key={j} d={`M${f(lx - 8.4 + j * 0.9)} ${sea - 22 - j * 18}H${f(lx + 8.4 - j * 0.9)}L${f(lx + 8 - j * 0.9)} ${sea - 30 - j * 18}H${f(lx - 8 + j * 0.9)}Z`} fill="var(--nt-red)" opacity={0.85} />
      ))}
      <rect x={lx - 7} y={ly + 6} width={14} height={3} fill="var(--nt-ink)" />
      <rect x={lx - 5} y={ly - 5} width={10} height={11} rx={1} fill="var(--nt-glow)" />
      <path d={`M${lx - 7} ${ly - 5}L${lx} ${ly - 13}L${lx + 7} ${ly - 5}Z`} fill="var(--nt-ink)" />
      <circle cx={lx} cy={ly} r={f(14 + 10 * lv)} fill={`url(#${id}lamp)`} opacity={0.6} />
      <Header x={22} y={30} title={`오늘 ${clockHm(d.todaySec)}`} sub="빛줄기 = 오늘 · 배의 불빛 = 최근 7일" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 2. 풍등 축제 ─────────────────────────
/** 최근 14일 = 풍등 14개. 많이 공부한 날일수록 높이 날아오른다(쉰 날은 아직 땅에). 바람에 살랑인다 */
function SkyLanterns({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const ground = 160;
  const days = d.days;
  const max = Math.max(1, ...days.map((x) => x.total));
  const flown = days.filter((x) => x.total > 0).length;
  return (
    <svg {...svgProps("풍등 축제")}>
      <defs>
        <radialGradient id={`${id}glow`}>
          <stop offset="0" stopColor="var(--nt-glow-deep)" stopOpacity={0.55} />
          <stop offset="1" stopColor="var(--nt-glow-deep)" stopOpacity={0} />
        </radialGradient>
        <linearGradient id={`${id}paper`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-glow-deep)" />
          <stop offset="1" stopColor="var(--nt-glow)" />
        </linearGradient>
      </defs>
      <Sky id={id} hour={d.hour} w={W} h={H} moon={{ x: 372, y: 26, r: 9 }} starsTo={110} t={t} />
      <path d={`M0 ${ground}Q90 ${ground - 22} 190 ${ground - 8}T400 ${ground - 14}V${H}H0Z`} fill="var(--nt-far)" />
      <path d={`M0 ${ground + 8}Q120 ${ground - 4} 240 ${ground + 6}T400 ${ground + 2}V${H}H0Z`} fill="var(--nt-near)" />
      {/* 풍등 날리는 사람 둘 */}
      {[318, 330].map((x, i) => (
        <g key={i} fill="var(--nt-ink)">
          <circle cx={x} cy={ground - 9 - i} r={2.6} />
          <path d={`M${x - 3} ${ground + 4}L${x - 2} ${ground - 6 - i}H${x + 2}L${x + 3} ${ground + 4}Z`} />
          <path d={`M${x} ${ground - 4 - i}L${x + (i ? -4 : 4)} ${ground - 12 - i}`} stroke="var(--nt-ink)" strokeWidth={1.3} />
        </g>
      ))}
      {days.map((day, i) => {
        const p = day.total / max;
        const today = i === days.length - 1;
        const baseX = 30 + i * 25 + hash(i * 3.1) * 8;
        const sway = wave(t, 1, hash(i * 7.7)) * 2.4;
        const bob = wave(t, 2, hash(i * 1.9)) * 1.4;
        const x = baseX + sway;
        // 왼쪽 위 글자와 겹치지 않게
        const y = day.total > 0 ? Math.max(baseX < 230 ? 74 : 24, ground - 26 - p * 108) + bob : ground - 2;
        const s = day.total > 0 ? 0.75 + 0.45 * p : 0.6;
        const flick = 0.75 + 0.25 * wave(t, 2, hash(i));
        const k = topIdx(day.by);
        return (
          <g key={day.day}>
            {day.total > 0 && <circle cx={f(x)} cy={f(y + 4)} r={f(14 * s)} fill={`url(#${id}glow)`} opacity={f(flick)} />}
            <g transform={`translate(${f(x)} ${f(y)}) scale(${f(s)})`}>
              <path d="M-6 -9L6 -9L8 8L-8 8Z" fill={day.total > 0 ? `url(#${id}paper)` : "var(--nt-window-off)"} opacity={day.total > 0 ? 0.95 : 0.7} />
              <path d="M-6 -9L6 -9" stroke={k >= 0 ? col(k) : "var(--nt-muted)"} strokeWidth={2} />
              {day.total > 0 && <ellipse cx={0} cy={6} rx={2.2} ry={f(1.6 + flick)} fill="var(--nt-star)" />}
            </g>
            {today && (
              <text x={f(x)} y={f(y - 12 * s - 3)} textAnchor="middle" fontSize="7.5" fontWeight={800} fill="var(--nt-text)" {...outline} strokeWidth={2}>
                오늘
              </text>
            )}
          </g>
        );
      })}
      <Header x={22} y={30} title={`풍등 ${flown}개`} sub="최근 14일 · 높이 날수록 많이 공부한 날" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 3. 모닥불 캠핑 ─────────────────────────
/** 모닥불 크기 = 오늘, 옆에 쌓인 장작 = 연속 공부한 날. 불티가 하늘로 올라간다 */
function Campfire({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const ground = 150;
  const lv = todayLevel(d);
  const fx = 214;
  const logs = Math.min(12, d.streak);
  const fh = 10 + 30 * lv;
  const flame = (k: number, w: number, h: number, c: string, ph: number) => {
    const s = 1 + 0.08 * wave(t, 2 + k, ph);
    const lean = wave(t, 1 + k, ph + 0.3) * 2.5;
    return <path d={`M${f(fx - w)} ${ground - 4}Q${f(fx - w * 0.9)} ${f(ground - 4 - h * 0.6 * s)} ${f(fx + lean)} ${f(ground - 4 - h * s)}Q${f(fx + w * 0.9)} ${f(ground - 4 - h * 0.6 * s)} ${f(fx + w)} ${ground - 4}Z`} fill={c} />;
  };
  return (
    <svg {...svgProps("모닥불 캠핑")}>
      <defs>
        <radialGradient id={`${id}warm`} cx={fx / W} cy={(ground - 10) / H} r="0.55">
          <stop offset="0" stopColor="var(--nt-fire)" stopOpacity={f(0.12 + 0.3 * lv)} />
          <stop offset="1" stopColor="var(--nt-fire)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <Sky id={id} hour={d.hour} w={W} h={H} moon={{ x: 348, y: 30, r: 11 }} starsTo={90} t={t} />
      {Array.from({ length: 26 }, (_, i) => {
        const x = i * 16 - 6 + hash(i * 1.3) * 6;
        const h = 34 + hash(i * 5.3) * 46;
        return <path key={i} d={`M${f(x)} ${ground}L${f(x + 9)} ${f(ground - h)}L${f(x + 18)} ${ground}Z`} fill={i % 2 ? "var(--nt-far)" : "var(--nt-near)"} />;
      })}
      <rect x={0} y={ground} width={W} height={H - ground} fill="var(--nt-near)" />
      <rect x={0} y={0} width={W} height={H} fill={`url(#${id}warm)`} opacity={f(0.85 + 0.15 * wave(t, 3))} />
      {/* 텐트 */}
      <path d={`M88 ${ground}L128 ${ground - 46}L168 ${ground}Z`} fill="var(--nt-curtain)" />
      <path d={`M120 ${ground}L128 ${ground - 30}L136 ${ground}Z`} fill="var(--nt-glow)" opacity={f(0.25 + 0.45 * lv)} />
      <path d={`M128 ${ground - 46}V${ground}`} stroke="var(--nt-ink)" strokeWidth={0.8} opacity={0.6} />
      {/* 장작 더미 = 연속 */}
      {Array.from({ length: logs }, (_, i) => {
        const row = i < 5 ? 0 : i < 9 ? 1 : i < 12 ? 2 : 3;
        const inRow = i < 5 ? i : i < 9 ? i - 5 : i - 9;
        const x = 282 + inRow * 9 + row * 4.5;
        const y = ground - 4 - row * 7.5;
        return (
          <g key={i}>
            <rect x={x - 4} y={y - 3.5} width={9} height={7} rx={3.5} fill="var(--nt-wood)" />
            <circle cx={x} cy={y} r={2.4} fill="var(--nt-wood-2)" stroke="var(--nt-glow)" strokeOpacity={0.3} strokeWidth={0.5} />
          </g>
        );
      })}
      {/* 모닥불 */}
      <path d={`M${fx - 16} ${ground}L${fx + 14} ${ground - 7}M${fx + 16} ${ground}L${fx - 14} ${ground - 7}`} stroke="var(--nt-wood)" strokeWidth={4} strokeLinecap="round" />
      {d.todaySec > 0 || d.running ? (
        <g>
          {flame(0, 11 + 6 * lv, fh, "var(--nt-fire)", 0)}
          {flame(1, 7 + 4 * lv, fh * 0.72, "var(--nt-glow-deep)", 0.4)}
          {flame(2, 4 + 2 * lv, fh * 0.45, "var(--nt-glow)", 0.7)}
          {/* 불티 */}
          {Array.from({ length: 4 + Math.round(8 * lv) }, (_, i) => {
            const u = flow(t, 1, hash(i * 3.7));
            return <circle key={i} cx={f(fx + (hash(i) - 0.5) * 14 + wave(t, 2, hash(i * 2.1)) * 5)} cy={f(ground - fh * 0.6 - u * (60 + 40 * lv))} r={f(1.1 * (1 - u) + 0.3)} fill="var(--nt-glow)" opacity={f(Math.sin(Math.PI * u))} />;
          })}
        </g>
      ) : (
        <text x={fx} y={ground - 12} textAnchor="middle" fontSize="8" fill="var(--nt-muted)" {...outline} strokeWidth={2}>
          공부를 시작하면 불이 붙어요
        </text>
      )}
      <rect x={0} y={ground} width={W} height={1} fill="var(--nt-building-edge)" />
      <text x={300} y={H - 12} textAnchor="middle" fontSize="8" fill="var(--nt-muted)" {...outline} strokeWidth={2}>
        {logs > 0 ? `장작 ${d.streak}일 연속` : "하루 30분 공부하면 장작이 쌓여요"}
      </text>
      <Header x={22} y={30} title={`모닥불 ${clockHm(d.todaySec)}`} sub="불 크기 = 오늘 · 장작 = 연속 공부한 날" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 4. 새벽 열기구 ─────────────────────────
/** 과목 6개 = 열기구 6개, 높이 = 최근 7일 그 과목 시간. 지금 공부 중인 과목은 버너가 불을 뿜는다 */
function Balloons({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const ground = 168;
  const max = Math.max(1, ...d.weekBy);
  return (
    <svg {...svgProps("새벽 열기구")}>
      <defs>
        <linearGradient id={`${id}mist`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-glass)" stopOpacity={0} />
          <stop offset="1" stopColor="var(--nt-glass)" stopOpacity={0.18} />
        </linearGradient>
      </defs>
      <Sky id={id} hour={d.hour} w={W} h={H} starsTo={90} t={t} />
      <path d={`M0 ${ground - 18}L60 ${ground - 44}L110 ${ground - 22}L170 ${ground - 52}L240 ${ground - 20}L300 ${ground - 40}L360 ${ground - 18}L400 ${ground - 30}V${H}H0Z`} fill="var(--nt-far)" />
      <rect x={0} y={ground - 40} width={W} height={40} fill={`url(#${id}mist)`} />
      <path d={`M0 ${ground}Q100 ${ground - 8} 200 ${ground - 2}T400 ${ground - 4}V${H}H0Z`} fill="var(--nt-near)" />
      {RANKED_SUBJECTS.map((s, k) => {
        const v = d.weekBy[k];
        const p = v / max;
        const x = 92 + k * 52 + wave(t, 1, k * 0.21) * 2;
        const y = v > 0 ? ground - 34 - p * 96 + wave(t, 1, k * 0.13 + 0.3) * 2.2 : ground - 18;
        const r = v > 0 ? 13 : 9;
        const burn = d.running === s;
        return (
          <g key={s}>
            <path d={`M${f(x - 4)} ${f(y + r + 5)}L${f(x - 2.6)} ${f(y + r + 12)}M${f(x + 4)} ${f(y + r + 5)}L${f(x + 2.6)} ${f(y + r + 12)}`} stroke="var(--nt-muted)" strokeWidth={0.5} />
            <path d={`M${f(x - r)} ${f(y)}A${r} ${r} 0 1 1 ${f(x + r)} ${f(y)}Q${f(x + r)} ${f(y + r * 0.7)} ${f(x + 4)} ${f(y + r + 5)}H${f(x - 4)}Q${f(x - r)} ${f(y + r * 0.7)} ${f(x - r)} ${f(y)}Z`} fill={SUBJECT_COLOR[s]} opacity={v > 0 ? 1 : 0.4} />
            <path d={`M${f(x)} ${f(y - r)}Q${f(x - r * 0.45)} ${f(y)} ${f(x - 2)} ${f(y + r + 5)}M${f(x)} ${f(y - r)}Q${f(x + r * 0.45)} ${f(y)} ${f(x + 2)} ${f(y + r + 5)}`} stroke="var(--nt-ink)" strokeOpacity={0.25} strokeWidth={0.8} fill="none" />
            <rect x={f(x - 3)} y={f(y + r + 12)} width={6} height={4.5} rx={0.8} fill="var(--nt-wood)" />
            {burn && <ellipse cx={f(x)} cy={f(y + r + 6)} rx={1.8} ry={f(3 + 1.5 * wave(t, 3))} fill="var(--nt-glow)" />}
            <text x={f(x)} y={f(y + r + 25)} textAnchor="middle" fontSize="7.5" fontWeight={700} fill={v > 0 ? "var(--nt-text)" : "var(--nt-muted)"} {...outline} strokeWidth={2}>
              {s}
            </text>
            {v > 0 && (
              <text x={f(x)} y={f(y + r + 34)} textAnchor="middle" fontSize="7" fill="var(--nt-muted)" {...outline} strokeWidth={2}>
                {shortH(v)}
              </text>
            )}
          </g>
        );
      })}
      <Header x={20} y={28} title="열기구" sub="최근 7일 · 높이 뜬 만큼 그 과목을 많이" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 5. 오로라 ─────────────────────────
/** 최근 7일 과목 = 오로라 띠(굵기 = 그 과목 시간). 띠가 일렁이고, 오두막 창은 오늘 공부할수록 밝다 */
function Aurora({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const ground = 150;
  const lv = todayLevel(d);
  const order = RANKED_SUBJECTS.map((s, k) => ({ s, k, v: d.weekBy[k] })).filter((x) => x.v > 0);
  const max = Math.max(1, ...order.map((x) => x.v));
  // 커튼 결: 가는 세로줄마다 밝기가 다르다 (고정)
  const rays = useMemo(() => Array.from({ length: 100 }, (_, i) => ({ x: i * 4, o: 0.35 + hash(i * 3.9) * 0.65, w: 2 + hash(i * 1.7) * 3 })), []);
  const baseOf = (i: number) => 58 + (order.length > 1 ? (i / (order.length - 1)) * 40 : 20);
  const ribbon = (i: number, thick: number) => {
    const base = baseOf(i);
    const lo: [number, number][] = [];
    for (let x = -10; x <= W + 10; x += 16) lo.push([x, base + Math.sin(x / 60 + i * 1.7) * 12 + wave(t, 1, x / 400 + i * 0.23) * 6]);
    const top = lo.map(([x, y]) => [x + 6, y - thick * (0.75 + 0.25 * Math.sin(x / 40 + i))] as [number, number]).reverse();
    return `M${lo.map(([x, y]) => `${x},${f(y)}`).join("L")}L${top.map(([x, y]) => `${f(x)},${f(y)}`).join("L")}Z`;
  };
  return (
    <svg {...svgProps("오로라")}>
      <defs>
        {order.map((o) => (
          <linearGradient key={o.s} id={`${id}r${o.k}`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor={SUBJECT_COLOR[o.s]} stopOpacity={0.95} />
            <stop offset="0.35" stopColor={SUBJECT_COLOR[o.s]} stopOpacity={0.5} />
            <stop offset="1" stopColor={SUBJECT_COLOR[o.s]} stopOpacity={0} />
          </linearGradient>
        ))}
        <linearGradient id={`${id}r-none`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="var(--nt-aurora-1)" stopOpacity={0.5} />
          <stop offset="1" stopColor="var(--nt-aurora-2)" stopOpacity={0} />
        </linearGradient>
        <mask id={`${id}rays`}>
          {rays.map((r, i) => (
            <rect key={i} x={r.x} y={0} width={f(r.w)} height={H} fill="white" opacity={f(r.o)} />
          ))}
        </mask>
        <filter id={`${id}blur`} x="-5%" y="-30%" width="110%" height="160%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
      </defs>
      <Sky id={id} hour={d.hour < 7 || d.hour >= 20 ? d.hour : 23} w={W} h={H} starsTo={120} t={t} />
      <g filter={`url(#${id}blur)`}>
        <g mask={`url(#${id}rays)`}>
          {order.length === 0 ? (
            <path d={ribbon(0, 40)} fill={`url(#${id}r-none)`} />
          ) : (
            order.map((o, i) => <path key={o.s} d={ribbon(i, 26 + 54 * (o.v / max))} fill={`url(#${id}r${o.k})`} opacity={f(0.8 + 0.2 * wave(t, 1, i * 0.3))} />)
          )}
        </g>
      </g>
      {/* 설산 */}
      <path d={`M0 ${ground}L50 ${ground - 40}L80 ${ground - 26}L130 ${ground - 62}L190 ${ground - 20}L250 ${ground - 54}L310 ${ground - 18}L360 ${ground - 44}L400 ${ground - 24}V${H}H0Z`} fill="var(--nt-far)" />
      <path d={`M122 ${ground - 54}L130 ${ground - 62}L139 ${ground - 52}L133 ${ground - 50}L128 ${ground - 54}Z M242 ${ground - 46}L250 ${ground - 54}L258 ${ground - 45}L251 ${ground - 44}Z`} fill="var(--nt-snow)" opacity={0.6} />
      <rect x={0} y={ground} width={W} height={H - ground} fill="var(--nt-snow)" opacity={0.18} />
      {/* 오두막 */}
      <path d={`M292 ${ground + 4}V${ground - 12}L306 ${ground - 24}L320 ${ground - 12}V${ground + 4}Z`} fill="var(--nt-near)" />
      <path d={`M288 ${ground - 10}L306 ${ground - 27}L324 ${ground - 10}`} stroke="var(--nt-snow)" strokeOpacity={0.7} strokeWidth={2.4} fill="none" />
      <rect x={300} y={ground - 9} width={8} height={7} fill="var(--nt-glow)" opacity={f(0.25 + 0.75 * lv)} />
      <circle cx={304} cy={ground - 5} r={f(8 + 10 * lv)} fill="var(--nt-glow)" opacity={f(0.08 + 0.12 * lv)} />
      {/* 띠 이름 (오른쪽 아래 한 줄씩) */}
      {order.map((o, i) => (
        <text key={o.s} x={W - 12} y={ground + 26} textAnchor="end" fontSize="7.5" fontWeight={700} fill={SUBJECT_COLOR[o.s]} {...outline} strokeWidth={2} transform={`translate(${-(order.length - 1 - i) * 44} 0)`}>
          {o.s} {shortH(o.v)}
        </text>
      ))}
      <Header x={20} y={28} title="오로라" sub={`최근 7일 ${clockHm(d.weekSec)} · 띠 = 과목`} running={d.running} />
    </svg>
  );
}

// ───────────────────────── 6. 눈 오는 마을 ─────────────────────────
/** 최근 7일 = 집 7채, 불 켜진 창 = 그날 공부(굴뚝 연기도). 눈이 내린다 */
function SnowVillage({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const ground = 150;
  const days = d.days.slice(-7);
  const max = Math.max(1, ...days.map((x) => x.total));
  const flakes = useMemo(() => Array.from({ length: 46 }, (_, i) => ({ x: hash(i * 2.7) * W, y: hash(i * 5.1) * 95, r: 0.6 + hash(i * 8.3) * 1.3, k: 1 + (i % 2) })), []);
  const fall = flow(t, 1) * 95;
  return (
    <svg {...svgProps("눈 오는 마을")}>
      <Sky id={id} hour={d.hour} w={W} h={H} moon={{ x: 356, y: 30, r: 10 }} starsTo={70} t={t} />
      <path d={`M0 ${ground - 14}Q100 ${ground - 36} 200 ${ground - 18}T400 ${ground - 26}V${H}H0Z`} fill="var(--nt-far)" />
      <path d={`M0 ${ground}Q140 ${ground - 8} 260 ${ground - 2}T400 ${ground - 4}V${H}H0Z`} fill="var(--nt-snow)" opacity={0.85} />
      {days.map((day, i) => {
        const x = 22 + i * 52;
        const w = 34 + (i % 2) * 6;
        const hh = 24 + hash(day.day) * 10;
        const y = ground - hh - 2;
        const lit = day.total > 0 ? Math.max(1, Math.round((4 * day.total) / max)) : 0;
        const today = i === days.length - 1;
        return (
          <g key={day.day}>
            {/* 굴뚝 연기 */}
            {day.total > 0 &&
              [0, 1, 2].map((j) => {
                const u = flow(t, 1, j / 3);
                return <circle key={j} cx={f(x + w * 0.72 + u * 10 + wave(t, 1, j / 3) * 2)} cy={f(y - 12 - u * 22)} r={f(2 + u * 4)} fill="var(--nt-smoke)" opacity={f(0.35 * Math.sin(Math.PI * u))} />;
              })}
            <rect x={f(x + w * 0.66)} y={f(y - 12)} width={5} height={10} fill="var(--nt-wood-2)" />
            <rect x={x} y={f(y)} width={w} height={f(hh)} fill="var(--nt-wood-2)" />
            <path d={`M${x - 4} ${f(y + 1)}L${f(x + w / 2)} ${f(y - 14)}L${x + w + 4} ${f(y + 1)}Z`} fill="var(--nt-wood)" />
            <path d={`M${x - 5} ${f(y + 1.5)}L${f(x + w / 2)} ${f(y - 15)}L${x + w + 5} ${f(y + 1.5)}`} stroke="var(--nt-snow)" strokeWidth={3} fill="none" strokeLinejoin="round" />
            {[0, 1, 2, 3].map((j) => {
              const wx = x + 5 + (j % 2) * (w - 17);
              const wy = y + 5 + Math.floor(j / 2) * 9;
              const on = j < lit;
              return (
                <g key={j}>
                  {on && <rect x={wx - 2} y={f(wy - 2)} width={11} height={10} fill="var(--nt-glow)" opacity={0.2} />}
                  <rect x={wx} y={f(wy)} width={7} height={6} fill={on ? "var(--nt-glow)" : "var(--nt-window-off)"} />
                </g>
              );
            })}
            <text x={f(x + w / 2)} y={H - 10} textAnchor="middle" fontSize="7.5" fontWeight={today ? 800 : 500} fill={today ? "var(--nt-ink)" : "var(--nt-building)"}>
              {day.label} {shortH(day.total)}
            </text>
          </g>
        );
      })}
      {/* 눈 — 95 높이 타일 두 장을 내려 보낸다 */}
      <g fill="var(--nt-snow)">
        {[0, 1, 2].map((tile) =>
          flakes.map((fl, i) => {
            const y = fl.y + (tile - 1) * 95 + fall;
            if (y < -4 || y > H + 4) return null;
            return <circle key={`${tile}-${i}`} cx={f(fl.x + wave(t, fl.k, hash(i)) * 3)} cy={f(y)} r={f(fl.r)} opacity={0.8} />;
          }),
        )}
      </g>
      <Header x={20} y={28} title="눈 오는 마을" sub="최근 7일 · 불 켜진 창 = 공부한 시간" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 7. 별바다 고래 ─────────────────────────
/** 고래가 지나온 물방울 = 최근 14일(크기 = 그날 공부, 색 = 많이 한 과목), 물줄기 높이 = 오늘 */
function StarWhale({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const lv = todayLevel(d);
  const days = d.days;
  const max = Math.max(1, ...days.map((x) => x.total));
  const wx = 300;
  const wy = 104 + wave(t, 1) * 4;
  const tail = wave(t, 2) * 7;
  return (
    <svg {...svgProps("별바다 고래")}>
      <defs>
        <linearGradient id={`${id}sea`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-sea)" stopOpacity={0} />
          <stop offset="0.55" stopColor="var(--nt-sea)" stopOpacity={0.75} />
          <stop offset="1" stopColor="var(--nt-sea-2)" />
        </linearGradient>
        <radialGradient id={`${id}bub`}>
          <stop offset="0" stopColor="var(--nt-star)" stopOpacity={0.95} />
          <stop offset="1" stopColor="var(--nt-star)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <Sky id={id} hour={d.hour} w={W} h={H} starsTo={H - 10} t={t} />
      <rect x={0} y={0} width={W} height={H} fill={`url(#${id}sea)`} />
      {/* 물방울 = 최근 14일 (오른쪽 고래 쪽이 오늘) */}
      {days.map((day, i) => {
        const p = day.total / max;
        const x = 22 + i * 18.5;
        const y = 120 + Math.sin(i * 0.8) * 16 + wave(t, 1, i * 0.07) * 2;
        const k = topIdx(day.by);
        const r = day.total > 0 ? 2.5 + 7.5 * Math.sqrt(p) : 1.4;
        return (
          <g key={day.day}>
            {day.total > 0 && <circle cx={f(x)} cy={f(y)} r={f(r * 2.2)} fill={k >= 0 ? col(k) : "var(--nt-star)"} opacity={0.16} />}
            <circle cx={f(x)} cy={f(y)} r={f(r)} fill={day.total > 0 ? (k >= 0 ? col(k) : "var(--nt-star)") : "var(--nt-window-off)"} opacity={day.total > 0 ? 0.85 : 0.6} />
            <circle cx={f(x - r * 0.35)} cy={f(y - r * 0.35)} r={f(r * 0.3)} fill="var(--nt-star)" opacity={0.7} />
          </g>
        );
      })}
      {/* 고래 */}
      <g transform={`translate(${wx} ${f(wy)})`}>
        <path d={`M-58 2C-40 -26 20 -30 48 -8C60 2 54 18 30 22C0 28 -36 22 -58 2Z`} fill="var(--nt-train-roof)" />
        <path d={`M-58 2C-30 18 10 22 44 12C34 22 8 28 -20 24C-40 20 -52 12 -58 2Z`} fill="var(--nt-glass)" opacity={0.25} />
        <path d={`M-56 2Q-74 ${f(-6 + tail)} -84 ${f(-16 + tail)}Q-74 ${f(0 + tail * 0.6)} -84 ${f(14 + tail)}Q-72 ${f(8 + tail * 0.5)} -56 6Z`} fill="var(--nt-train-roof)" />
        <circle cx={34} cy={-1} r={1.8} fill="var(--nt-ink)" />
        <path d={`M-4 14Q4 26 14 20`} stroke="var(--nt-train-roof)" strokeWidth={4} fill="none" strokeLinecap="round" />
        {/* 물줄기 = 오늘 */}
        {d.todaySec > 0 &&
          Array.from({ length: 7 }, (_, i) => {
            const u = flow(t, 1, i / 7);
            const hgt = 18 + 52 * lv;
            const side = (i % 2 ? 1 : -1) * (3 + u * 12 * lv);
            return <circle key={i} cx={f(18 + side)} cy={f(-24 - u * hgt + u * u * hgt * 0.5)} r={f(1.6 + (1 - u) * 1.4)} fill={`url(#${id}bub)`} opacity={f(Math.sin(Math.PI * u))} />;
          })}
      </g>
      <Header x={20} y={28} title={`오늘 ${clockHm(d.todaySec)}`} sub="물방울 = 최근 14일 · 물줄기 = 오늘" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 8. 촛불 ─────────────────────────
/** 최근 7일 = 초 7개. 공부한 만큼 초가 녹아 짧아진다(쉰 날은 불이 꺼진 새 초). 불꽃이 흔들린다 */
function Candles({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const shelf = 150;
  const days = d.days.slice(-7);
  const max = Math.max(4 * 3600, ...days.map((x) => x.total));
  const lit = days.filter((x) => x.total > 0).length;
  return (
    <svg {...svgProps("촛불")}>
      <defs>
        <radialGradient id={`${id}wall`} cx="0.5" cy="0.6" r="0.75">
          <stop offset="0" stopColor="var(--nt-wall-2)" />
          <stop offset="1" stopColor="var(--nt-ink)" />
        </radialGradient>
        <radialGradient id={`${id}halo`}>
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={0.45} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={W} height={H} fill={`url(#${id}wall)`} />
      {/* 작은 창 */}
      <g opacity={0.9}>
        <clipPath id={`${id}win`}>
          <rect x={320} y={18} width={56} height={62} rx={28} />
        </clipPath>
        <g clipPath={`url(#${id}win)`}>
          <Sky id={`${id}s`} hour={d.hour} w={W} h={90} starsTo={80} t={t} />
        </g>
        <rect x={320} y={18} width={56} height={62} rx={28} fill="none" stroke="var(--nt-wood)" strokeWidth={3} />
        <path d="M348 18V80M320 50H376" stroke="var(--nt-wood)" strokeWidth={2} />
      </g>
      <rect x={10} y={shelf} width={W - 20} height={7} rx={2} fill="var(--nt-wood)" />
      <rect x={10} y={shelf + 7} width={W - 20} height={H - shelf - 7} fill="var(--nt-wood-2)" />
      {days.map((day, i) => {
        const x = 52 + i * 46;
        const melt = Math.min(1, day.total / max);
        const full = 74;
        const h = full - 52 * melt;
        const top = shelf - h;
        const on = day.total > 0;
        const today = i === days.length - 1;
        const fl = wave(t, 3, hash(i * 2.3));
        const lean = wave(t, 2, hash(i * 4.1)) * 1.6;
        const big = today && d.running ? 1.3 : 1;
        return (
          <g key={day.day}>
            {on && <circle cx={x} cy={top - 10} r={f(26 * big * (1 + 0.06 * fl))} fill={`url(#${id}halo)`} />}
            <ellipse cx={x} cy={shelf - 1} rx={13} ry={3} fill="var(--nt-wax)" opacity={f(0.25 + 0.5 * melt)} />
            <rect x={x - 8} y={f(top)} width={16} height={f(h)} rx={2} fill="var(--nt-wax)" />
            <rect x={x + 3} y={f(top + 2)} width={3} height={f(h - 4)} rx={1.5} fill="var(--nt-ink)" opacity={0.08} />
            {/* 촛농 */}
            {melt > 0.05 && <path d={`M${x - 8} ${f(top + 2)}q2 ${f(4 + 10 * melt)} 4 0q1 ${f(6 + 8 * melt)} 3 0`} fill="var(--nt-wax)" />}
            <path d={`M${x} ${f(top)}v-4`} stroke="var(--nt-ink)" strokeWidth={1.1} />
            {on ? (
              <g transform={`translate(${f(x + lean)} ${f(top - 4)}) scale(${f(big * (1 + 0.06 * fl))})`}>
                <path d="M0 -15C4 -8 5 -3 0 0C-5 -3 -4 -8 0 -15Z" fill="var(--nt-glow-deep)" />
                <path d="M0 -10C2 -6 2.5 -2.5 0 -1C-2.5 -2.5 -2 -6 0 -10Z" fill="var(--nt-star)" />
              </g>
            ) : (
              <path d={`M${x} ${f(top - 5)}q3 -5 -1 -10`} stroke="var(--nt-muted)" strokeWidth={0.7} fill="none" opacity={0.3} />
            )}
            <text x={x} y={shelf + 20} textAnchor="middle" fontSize="8" fontWeight={today ? 800 : 500} fill={today ? "var(--nt-text)" : "var(--nt-muted)"}>
              {day.label}
            </text>
            <text x={x} y={shelf + 31} textAnchor="middle" fontSize="7.5" fill="var(--nt-muted)" opacity={0.85}>
              {shortH(day.total)}
            </text>
          </g>
        );
      })}
      <Header x={20} y={28} title={`촛불 ${lit}개`} sub="최근 7일 · 공부한 만큼 초가 녹았어요" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 9. 출발 전광판 ─────────────────────────
/** 밤 기차역 전광판 — 과목이 행선지, 오늘·최근 7일 시간과 상태(공부 중·도착·대기). 글자판이 차르르 넘어간다 */
function DepartureBoard({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const rows = RANKED_SUBJECTS.map((s, k) => ({ s, k, today: d.todayBy[k], week: d.weekBy[k] }));
  const x0 = 20;
  const y0 = 50;
  const rh = 19;
  const step = Math.floor(flow(t, 1) * 16);
  const cell = (x: number, y: number, w: number, text: string, color: string, flipping: boolean, key: string) => (
    <g key={key}>
      <rect x={x} y={y} width={w} height={15} rx={1.5} fill="var(--nt-flap)" />
      <path d={`M${x} ${y + 7.5}H${x + w}`} stroke="var(--nt-board)" strokeWidth={0.8} />
      <text x={x + w / 2} y={y + 11} textAnchor="middle" fontSize="9" fontWeight={700} fill={color}>
        {text}
      </text>
      {/* 넘어가는 중인 글자판: 위 반쪽이 접혀 내려온다 */}
      {flipping && <rect x={x} y={y} width={w} height={7.5} rx={1.5} fill="var(--nt-flap)" opacity={0.92} />}
    </g>
  );
  return (
    <svg {...svgProps("출발 전광판")}>
      <defs>
        <linearGradient id={`${id}lamp`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={0.18} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={W} height={H} fill="var(--nt-ink)" />
      <rect x={0} y={0} width={W} height={H} fill={`url(#${id}lamp)`} />
      {/* 천장 조명 */}
      {[60, 200, 340].map((x, i) => (
        <g key={x}>
          <path d={`M${x} 0V8`} stroke="var(--nt-building-edge)" strokeWidth={1} />
          <rect x={x - 16} y={8} width={32} height={3} rx={1.5} fill="var(--nt-glow)" opacity={f(0.75 + 0.2 * wave(t, 1, i * 0.33))} />
        </g>
      ))}
      <rect x={10} y={20} width={W - 20} height={162} rx={6} fill="var(--nt-board)" stroke="var(--nt-building-edge)" strokeWidth={1.2} />
      <text x={x0} y={38} fontSize="10" fontWeight={800} fill="var(--nt-glow)" letterSpacing="1">
        DEPARTURES · 대품타역
      </text>
      <text x={W - 20} y={38} textAnchor="end" fontSize="9" fontWeight={700} fill="var(--nt-text)">
        오늘 {clockHm(d.todaySec)}
      </text>
      {[
        ["행선지", x0 + 4],
        ["오늘", 150],
        ["최근 7일", 222],
        ["상태", 316],
      ].map(([l, x]) => (
        <text key={l as string} x={x as number} y={y0 - 2} fontSize="6.5" fill="var(--nt-muted)">
          {l}
        </text>
      ))}
      {rows.map((r, i) => {
        const y = y0 + 2 + i * rh;
        const running = d.running === r.s;
        const status = running ? "공부 중" : r.today > 0 ? "도착" : r.week > 0 ? "대기" : "운휴";
        const stColor = running ? "var(--s-eng)" : r.today > 0 ? "var(--nt-glow)" : "var(--nt-muted)";
        // 줄마다 한 바퀴에 한 번, 순서대로 글자판이 넘어간다
        const flip = t !== undefined && step === (i * 2 + 3) % 16;
        const flip2 = t !== undefined && step === (i * 2 + 4) % 16;
        return (
          <g key={r.s}>
            <rect x={x0} y={y + 3} width={4} height={9} rx={1} fill={SUBJECT_COLOR[r.s]} />
            {cell(x0 + 8, y, 100, r.s, "var(--nt-text)", flip, "n")}
            {cell(300, y, 80, status, stColor, flip2, "s")}
            {cell(146, y, 60, r.today > 0 ? clockHm(r.today) : "—", "var(--nt-text)", false, "t")}
            {cell(218, y, 70, r.week > 0 ? clockHm(r.week) : "—", "var(--nt-text)", false, "w")}
            {running && <circle cx={372} cy={y + 7.5} r={2} fill="var(--s-eng)" opacity={f(0.4 + 0.6 * Math.abs(wave(t, 2)))} />}
          </g>
        );
      })}
    </svg>
  );
}

// ───────────────────────── 10. 해파리 수족관 ─────────────────────────
/** 최근 7일 과목 = 해파리(크기 = 그 과목 시간). 갓이 오므렸다 펴지며 헤엄치고, 물빛이 일렁인다 */
function Jellyfish({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const list = RANKED_SUBJECTS.map((s, k) => ({ s, k, v: d.weekBy[k] })).filter((x) => x.v > 0);
  const max = Math.max(1, ...list.map((x) => x.v));
  const bubbles = useMemo(() => Array.from({ length: 14 }, (_, i) => ({ x: hash(i * 3.3) * W, r: 0.8 + hash(i * 1.1) * 1.8, ph: hash(i * 7.9) })), []);
  return (
    <svg {...svgProps("해파리 수족관")}>
      <defs>
        <linearGradient id={`${id}water`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-sea-2)" />
          <stop offset="1" stopColor="var(--nt-ink)" />
        </linearGradient>
        <linearGradient id={`${id}ray`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-glass)" stopOpacity={0.16} />
          <stop offset="1" stopColor="var(--nt-glass)" stopOpacity={0} />
        </linearGradient>
        {list.map((o) => (
          <radialGradient key={o.s} id={`${id}j${o.k}`} cx="0.5" cy="0.35" r="0.7">
            <stop offset="0" stopColor="var(--nt-star)" stopOpacity={0.9} />
            <stop offset="0.45" stopColor={SUBJECT_COLOR[o.s]} stopOpacity={0.75} />
            <stop offset="1" stopColor={SUBJECT_COLOR[o.s]} stopOpacity={0.15} />
          </radialGradient>
        ))}
      </defs>
      <rect x={0} y={0} width={W} height={H} fill={`url(#${id}water)`} />
      {[60, 150, 250, 330].map((x, i) => (
        <polygon key={x} points={`${x - 14},0 ${x + 14},0 ${x + 50 + i * 6},${H} ${x + 10},${H}`} fill={`url(#${id}ray)`} opacity={f(0.6 + 0.4 * wave(t, 1, i * 0.27))} />
      ))}
      {/* 모래와 수초 */}
      <path d={`M0 ${H - 12}Q100 ${H - 20} 200 ${H - 14}T400 ${H - 16}V${H}H0Z`} fill="var(--nt-wood-2)" opacity={0.8} />
      {[24, 34, 372, 382, 160].map((x, i) => (
        <path key={x} d={`M${x} ${H - 12}Q${f(x - 6 + wave(t, 1, i * 0.2) * 4)} ${H - 34} ${f(x + wave(t, 1, i * 0.2 + 0.2) * 5)} ${H - 52 + i * 3}`} stroke="var(--s-eng)" strokeOpacity={0.45} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      ))}
      {/* 거품 */}
      {bubbles.map((b, i) => {
        const u = flow(t, 1, b.ph);
        return <circle key={i} cx={f(b.x + wave(t, 2, b.ph) * 3)} cy={f(H - 14 - u * (H - 20))} r={f(b.r)} fill="none" stroke="var(--nt-glass)" strokeOpacity={f(0.5 * Math.sin(Math.PI * u))} strokeWidth={0.7} />;
      })}
      {list.length === 0 && (
        <text x={W / 2} y={110} textAnchor="middle" fontSize="9" fill="var(--nt-muted)">
          공부를 시작하면 해파리가 태어나요
        </text>
      )}
      {list.map((o, i) => {
        const n = list.length;
        const cx = 84 + (n === 1 ? 130 : (i * 270) / (n - 1));
        const r = 9 + 17 * Math.sqrt(o.v / max);
        const pulse = wave(t, 1, i * 0.19);
        const cy = Math.max(r + 80, 92 + (i % 2 ? 18 : -10)) - pulse * 5;
        const sx = 1 + 0.07 * pulse;
        const sy = 1 - 0.1 * pulse;
        return (
          <g key={o.s}>
            <circle cx={f(cx)} cy={f(cy)} r={f(r * 1.9)} fill={SUBJECT_COLOR[o.s]} opacity={0.08} />
            {Array.from({ length: 5 }, (_, j) => {
              const tx = cx - r * 0.6 + (j * r * 1.2) / 4;
              const sw = wave(t, 1, i * 0.19 + j * 0.13) * 4;
              return <path key={j} d={`M${f(tx)} ${f(cy + r * 0.25)}q${f(sw)} ${f(r * 0.6)} 0 ${f(r * 1.1)}t${f(-sw)} ${f(r * 0.9)}`} stroke={SUBJECT_COLOR[o.s]} strokeOpacity={0.55} strokeWidth={1} fill="none" />;
            })}
            <g transform={`translate(${f(cx)} ${f(cy)}) scale(${f(sx)} ${f(sy)})`}>
              <path d={`M${f(-r)} ${f(r * 0.3)}C${f(-r)} ${f(-r * 1.1)} ${f(r)} ${f(-r * 1.1)} ${f(r)} ${f(r * 0.3)}Q${f(r * 0.5)} ${f(r * 0.12)} 0 ${f(r * 0.32)}Q${f(-r * 0.5)} ${f(r * 0.12)} ${f(-r)} ${f(r * 0.3)}Z`} fill={`url(#${id}j${o.k})`} />
            </g>
            <text x={f(cx)} y={f(cy - r - 6)} textAnchor="middle" fontSize="7.5" fontWeight={700} fill="var(--nt-text)" {...outline} strokeWidth={2}>
              {o.s} {shortH(o.v)}
            </text>
          </g>
        );
      })}
      <Header x={20} y={28} title="해파리 수족관" sub={`최근 7일 ${clockHm(d.weekSec)} · 크기 = 과목별 시간`} running={d.running} />
    </svg>
  );
}

// ───────────────────────── 11. 모래시계 (2×2) ─────────────────────────
/** 오늘 목표(최근 평균, 없으면 2시간)를 모래시계에 — 공부한 만큼 아래로 쌓인다. 공부 중이면 모래가 흐른다 */
function Hourglass({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const target = d.avg14 > 0 ? d.avg14 : 7200;
  const p = Math.min(1, d.todaySec / target);
  const cx = 100;
  const top = 26;
  const mid = 84;
  const bot = 142;
  const hw = 36;
  const flowing = !!d.running && p < 1;
  // 위 모래: 남은 만큼 (아래쪽 꼭짓점 쪽에 남는다), 아래 모래: 쌓인 만큼
  const upH = (mid - top - 6) * (1 - p);
  const lowH = (bot - mid - 6) * p;
  return (
    <svg {...svgProps("모래시계", S, S)}>
      <defs>
        <clipPath id={`${id}up`}>
          <path d={`M${cx - hw} ${top}H${cx + hw}Q${cx + hw} ${mid - 22} ${cx + 3} ${mid}H${cx - 3}Q${cx - hw} ${mid - 22} ${cx - hw} ${top}Z`} />
        </clipPath>
        <clipPath id={`${id}lo`}>
          <path d={`M${cx - 3} ${mid}H${cx + 3}Q${cx + hw} ${mid + 22} ${cx + hw} ${bot}H${cx - hw}Q${cx - hw} ${mid + 22} ${cx - 3} ${mid}Z`} />
        </clipPath>
        <linearGradient id={`${id}sand`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-glow)" />
          <stop offset="1" stopColor="var(--nt-glow-deep)" />
        </linearGradient>
      </defs>
      <Sky id={id} hour={d.hour} w={S} h={S} starsTo={180} t={t} />
      <circle cx={cx} cy={mid} r={70} fill="var(--nt-glow)" opacity={f(0.05 + 0.1 * p)} />
      <g clipPath={`url(#${id}up)`}>
        <path d={`M${cx - hw} ${f(mid - 6 - upH)}Q${cx} ${f(mid - 6 - upH + 6)} ${cx + hw} ${f(mid - 6 - upH)}V${mid}H${cx - hw}Z`} fill={`url(#${id}sand)`} />
      </g>
      <g clipPath={`url(#${id}lo)`}>
        <path d={`M${cx - hw} ${bot}V${f(bot - lowH + 4)}Q${cx} ${f(bot - lowH - 8)} ${cx + hw} ${f(bot - lowH + 4)}V${bot}Z`} fill={`url(#${id}sand)`} />
      </g>
      {flowing && (
        <g>
          <rect x={cx - 0.9} y={mid - 2} width={1.8} height={f(bot - mid - lowH)} fill="var(--nt-glow)" />
          {[0, 1, 2, 3].map((i) => {
            const u = flow(t, 2, i / 4);
            return <circle key={i} cx={cx + (i % 2 ? 0.6 : -0.6)} cy={f(mid + u * (bot - mid - lowH - 2))} r={0.9} fill="var(--nt-star)" />;
          })}
        </g>
      )}
      <path
        d={`M${cx - hw} ${top}H${cx + hw}Q${cx + hw} ${mid - 22} ${cx + 3} ${mid}Q${cx + hw} ${mid + 22} ${cx + hw} ${bot}H${cx - hw}Q${cx - hw} ${mid + 22} ${cx - 3} ${mid}Q${cx - hw} ${mid - 22} ${cx - hw} ${top}Z`}
        fill="var(--nt-glass)"
        fillOpacity={0.07}
        stroke="var(--nt-glass)"
        strokeOpacity={0.55}
        strokeWidth={1.2}
      />
      <rect x={cx - hw - 8} y={top - 7} width={hw * 2 + 16} height={7} rx={2} fill="var(--nt-wood)" />
      <rect x={cx - hw - 8} y={bot} width={hw * 2 + 16} height={7} rx={2} fill="var(--nt-wood)" />
      <path d={`M${cx - hw - 4} ${top}V${bot}M${cx + hw + 4} ${top}V${bot}`} stroke="var(--nt-wood)" strokeWidth={2.4} />
      <text x={cx} y={168} textAnchor="middle" fontSize="15" fontWeight={800} fill="var(--nt-text)" {...outline}>
        오늘 {clockHm(d.todaySec)}
      </text>
      <text x={cx} y={183} textAnchor="middle" fontSize="8.5" fill={p >= 1 ? "var(--nt-glow)" : "var(--nt-muted)"} {...outline} strokeWidth={2.4}>
        {p >= 1 ? "모래가 다 내려왔어요" : `목표 ${clockHm(target)}까지 ${clockHm(target - d.todaySec)}`}
      </text>
    </svg>
  );
}

// ───────────────────────── 12. 스노우볼 (2×2) ─────────────────────────
/** 유리구슬 속 작은 집 — 오늘 공부할수록 창이 밝아지고, 받침에 연속 일수. 눈이 소용돌이친다 */
function SnowGlobe({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const lv = todayLevel(d);
  const cx = 100;
  const cy = 82;
  const R = 58;
  const flakes = useMemo(() => Array.from({ length: 30 }, (_, i) => ({ a: hash(i * 2.1) * TAU, r: 10 + hash(i * 4.7) * 42, s: 0.6 + hash(i * 9.1) * 1.1, k: 1 + (i % 2) })), []);
  const ph = phaseOf(d.hour);
  return (
    <svg {...svgProps("스노우볼", S, S)}>
      <defs>
        <clipPath id={`${id}globe`}>
          <circle cx={cx} cy={cy} r={R} />
        </clipPath>
        <radialGradient id={`${id}warm`}>
          <stop offset="0.6" stopColor="var(--nt-glow)" stopOpacity={f(0.05 + 0.15 * lv)} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${id}shine`} cx="0.35" cy="0.3" r="0.7">
          <stop offset="0" stopColor="var(--nt-glass)" stopOpacity={0.25} />
          <stop offset="1" stopColor="var(--nt-glass)" stopOpacity={0.03} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={S} height={S} fill="var(--nt-wall)" />
      <circle cx={cx} cy={cy} r={R + 30} fill={`url(#${id}warm)`} />
      <g clipPath={`url(#${id}globe)`}>
        <Sky id={id} hour={ph === "day" ? 22 : d.hour} w={S} h={S} starsTo={110} t={t} />
        <ellipse cx={cx} cy={cy + 44} rx={70} ry={24} fill="var(--nt-snow)" opacity={0.9} />
        {/* 나무 */}
        {[66, 134].map((x, i) => (
          <path key={x} d={`M${x} ${cy + 28}l-10 0l10 -24l10 24z`} fill="var(--nt-near)" transform={`translate(${i ? 0 : 2} ${i ? 2 : 0})`} />
        ))}
        {/* 집 */}
        <rect x={cx - 18} y={cy + 6} width={36} height={24} fill="var(--nt-wood-2)" />
        <path d={`M${cx - 23} ${cy + 7}L${cx} ${cy - 12}L${cx + 23} ${cy + 7}Z`} fill="var(--nt-wood)" />
        <path d={`M${cx - 24} ${cy + 7.5}L${cx} ${cy - 13}L${cx + 24} ${cy + 7.5}`} stroke="var(--nt-snow)" strokeWidth={3} fill="none" strokeLinejoin="round" />
        <rect x={cx - 12} y={cy + 12} width={9} height={8} fill="var(--nt-glow)" opacity={f(0.2 + 0.8 * lv)} />
        <rect x={cx + 3} y={cy + 12} width={9} height={8} fill="var(--nt-glow)" opacity={f(0.2 + 0.8 * Math.min(1, lv * 1.6))} />
        <circle cx={cx} cy={cy + 16} r={f(14 + 14 * lv)} fill="var(--nt-glow)" opacity={f(0.06 + 0.14 * lv)} />
        {/* 눈 소용돌이 */}
        {flakes.map((fl, i) => {
          const a = fl.a + flow(t, fl.k) * TAU * (i % 3 === 0 ? -1 : 1);
          const r = fl.r + wave(t, 1, hash(i)) * 4;
          return <circle key={i} cx={f(cx + Math.cos(a) * r)} cy={f(cy + Math.sin(a) * r * 0.8)} r={f(fl.s)} fill="var(--nt-snow)" opacity={0.85} />;
        })}
      </g>
      <circle cx={cx} cy={cy} r={R} fill={`url(#${id}shine)`} stroke="var(--nt-glass)" strokeOpacity={0.5} strokeWidth={1.2} />
      <path d={`M${cx - 38} ${cy - 30}A46 46 0 0 1 ${cx - 6} ${cy - 50}`} stroke="var(--nt-star)" strokeOpacity={0.5} strokeWidth={2.2} fill="none" strokeLinecap="round" />
      {/* 받침 */}
      <path d={`M${cx - 46} ${cy + R - 6}H${cx + 46}L${cx + 54} ${cy + R + 20}H${cx - 54}Z`} fill="var(--nt-wood)" />
      <text x={cx} y={cy + R + 13} textAnchor="middle" fontSize="7.5" fontWeight={700} fill="var(--nt-note)">
        {d.streak > 0 ? `연속 ${d.streak}일` : "오늘부터 연속"}
      </text>
      <text x={cx} y={186} textAnchor="middle" fontSize="13" fontWeight={800} fill="var(--nt-text)" {...outline}>
        오늘 {clockHm(d.todaySec)}
      </text>
    </svg>
  );
}

export const CANDIDATES: { key: string; title: string; note: string; wide: boolean; path: string; C: ComponentType<{ d: SceneData; t?: number }> }[] = [
  { key: "lighthouse", title: "등대와 밤바다", note: "빛줄기가 닿는 거리 = 오늘, 배 7척의 불빛 = 최근 7일", wide: true, path: "/stats", C: Lighthouse },
  { key: "lanterns", title: "풍등 축제", note: "최근 14일이 풍등 14개 — 많이 한 날일수록 높이 날아요 (위 띠 = 많이 한 과목)", wide: true, path: "/stats", C: SkyLanterns },
  { key: "campfire", title: "모닥불 캠핑", note: "오늘 공부할수록 불이 커지고, 연속으로 공부한 날만큼 장작이 쌓여요", wide: true, path: "/timer", C: Campfire },
  { key: "balloons", title: "새벽 열기구", note: "과목마다 열기구 하나 — 최근 7일 많이 한 과목일수록 높이 떠요. 공부 중인 과목은 버너에 불", wide: true, path: "/stats", C: Balloons },
  { key: "aurora", title: "오로라", note: "최근 7일 과목이 오로라 띠가 돼요 (굵을수록 많이). 오두막 창은 오늘만큼 밝아요", wide: true, path: "/stats", C: Aurora },
  { key: "snow", title: "눈 오는 마을", note: "최근 7일이 집 7채 — 공부한 만큼 창에 불이 켜지고 굴뚝에 연기가 나요", wide: true, path: "/stats", C: SnowVillage },
  { key: "whale", title: "별바다 고래", note: "고래가 지나온 물방울 = 최근 14일 (크기 = 공부, 색 = 많이 한 과목), 물줄기 = 오늘", wide: true, path: "/stats", C: StarWhale },
  { key: "candles", title: "촛불", note: "최근 7일이 초 7개 — 공부한 만큼 초가 녹아 짧아져요. 쉰 날은 불이 꺼진 새 초", wide: true, path: "/stats", C: Candles },
  { key: "board", title: "출발 전광판", note: "밤 기차역 전광판 — 과목이 행선지, 오늘·최근 7일 시간과 상태(공부 중·도착·대기)", wide: true, path: "/timer", C: DepartureBoard },
  { key: "jelly", title: "해파리 수족관", note: "최근 7일 과목이 해파리가 돼요 (클수록 많이). 갓을 오므렸다 펴며 헤엄쳐요", wide: true, path: "/stats", C: Jellyfish },
  { key: "hourglass", title: "모래시계", note: "오늘 목표(최근 평균)를 모래시계에 — 공부한 만큼 모래가 아래로, 공부 중이면 흘러요", wide: false, path: "/timer", C: Hourglass },
  { key: "globe", title: "스노우볼", note: "유리구슬 속 작은 집 — 오늘 공부할수록 창이 밝아지고, 받침에 연속 일수", wide: false, path: "/timer", C: SnowGlobe },
];
