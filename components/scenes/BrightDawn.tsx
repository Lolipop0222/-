/**
 * 새벽 풍경 후보 5장 (2026-12-06, 사용자: "너무 밤만 있으니까 우울하다. 낮도 하고 새벽도 하고 더욱 다양한 테마로").
 * 규칙은 밤 풍경과 같다 — 가로 400×190·정사각 200×200, 색은 .night-scene의 --dy-*·--nt-*·--s-*만, 움직임은 t(kit.tsx).
 */

import { useId, useMemo } from "react";
import { clockHm, type SceneData } from "@/lib/scenes";
import { BrightSky, Header, SH, SQ, SW, f, flow, hash, subjColor, svgAttrs, todayRatio, topIdx, unitColors, wave } from "@/components/scenes/kit";

type P = { d: SceneData; t?: number };

/** 날갯짓하는 작은 새 (V자) */
function Bird({ x, y, s, t, ph, fill = "var(--dy-dusk-ink)" }: { x: number; y: number; s: number; t?: number; ph: number; fill?: string }) {
  const w = wave(t, 3, ph) * 4;
  return <path d={`M${f(x - 6 * s)} ${f(y - w * s)}Q${f(x - 2 * s)} ${f(y - 2 * s)} ${x} ${f(y + 1 * s)}Q${f(x + 2 * s)} ${f(y - 2 * s)} ${f(x + 6 * s)} ${f(y - w * s)}`} stroke={fill} strokeWidth={1.4} fill="none" strokeLinecap="round" />;
}

// ───────────────────────── 새벽 1. 해돋이 산맥 ─────────────────────────
/** 가까운 산맥의 봉우리 7개 = 최근 7일, 해는 오늘 공부한 만큼 떠오른다. 산 사이로 물안개가 흐른다 */
function Sunrise({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const lv = todayRatio(d);
  const days = d.days.slice(-7);
  const max = Math.max(3600, ...days.map((x) => x.total));
  const base = 168;
  const peaks = days.map((x, i) => ({ x: 34 + i * 56, y: base - 18 - (x.total / max) * 84 }));
  const ridge = `M0 ${SH}L0 ${base - 10}` + peaks.map((p, i) => `L${f(p.x - 24)} ${f(base - 8 - hash(i * 3.3) * 8)}Q${f(p.x - 10)} ${f(p.y + 18)} ${f(p.x - 4)} ${f(p.y + 3)}Q${f(p.x)} ${f(p.y - 2)} ${f(p.x + 4)} ${f(p.y + 3)}Q${f(p.x + 10)} ${f(p.y + 18)} ${f(p.x + 24)} ${f(base - 10 - hash(i * 5.1) * 6)}`).join("") + `L${SW} ${base - 12}L${SW} ${SH}Z`;
  const sunY = 128 - lv * 70;
  return (
    <svg {...svgAttrs("해돋이 산맥")}>
      <BrightSky id={id} light="dawn" w={SW} h={SH} sun={{ x: 286, y: f(sunY), r: 15 }} clouds={2} t={t} />
      {/* 먼 산 두 겹 */}
      <path d={`M0 ${SH}L0 118Q60 92 120 112T240 100T340 108T400 96V${SH}Z`} fill="var(--dy-mtn-3)" />
      {[0, 1].map((i) => (
        <ellipse key={i} cx={f(120 + i * 170 + wave(t, 1, i * 0.4) * 14)} cy={124 + i * 6} rx={90} ry={7} fill="var(--dy-cloud)" opacity={0.32} />
      ))}
      <path d={`M0 ${SH}L0 136Q50 116 110 132T220 124T320 134T400 120V${SH}Z`} fill="var(--dy-mtn-2)" />
      {/* 가까운 산맥 = 최근 7일 */}
      <path d={ridge} fill="var(--dy-mtn-1)" />
      {[0, 1, 2].map((i) => (
        <ellipse key={i} cx={f(60 + i * 140 + wave(t, 1, 0.2 + i * 0.3) * 18)} cy={160 + (i % 2) * 8} rx={70} ry={6} fill="var(--dy-cloud)" opacity={0.28} />
      ))}
      {peaks.map((p, i) => (
        <g key={i}>
          {i === 6 && d.todaySec > 0 && (
            <g>
              <line x1={p.x} y1={p.y} x2={p.x} y2={f(p.y - 16)} stroke="var(--dy-cream)" strokeWidth={1.2} />
              <path d={`M${p.x} ${f(p.y - 16)}L${f(p.x + 11 + wave(t, 2) * 1.5)} ${f(p.y - 13 + wave(t, 2, 0.25))}L${p.x} ${f(p.y - 10)}Z`} fill="var(--dy-red)" />
            </g>
          )}
          <text x={p.x} y={182} textAnchor="middle" fontSize="8" fill="var(--dy-cream)" opacity={0.85}>
            {days[i].label}
          </text>
        </g>
      ))}
      {[0, 1, 2].map((i) => (
        <Bird key={i} x={f(200 + i * 16 + wave(t, 1, i * 0.2) * 4)} y={f(52 + (i % 2) * 7 + wave(t, 1, 0.3 + i * 0.1) * 2)} s={0.9} t={t} ph={i * 0.3} />
      ))}
      <Header x={20} y={28} title={d.todaySec > 0 ? `해가 ${Math.round(lv * 100)}% 떴어요` : "해 뜨기 전"} sub={`오늘 ${clockHm(d.todaySec)} · 봉우리 = 최근 7일`} running={d.running} />
    </svg>
  );
}

// ───────────────────────── 새벽 2. 새벽 빵집 ─────────────────────────
/** 오늘 20분마다 빵 하나가 진열대에 놓인다 (꼬리표 색 = 과목). 갓 구운 마지막 빵에서 김이 오르고 굴뚝 연기가 피어오른다 */
function Bakery({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const n = Math.min(24, Math.round(d.todaySec / 1200));
  const colors = useMemo(() => unitColors(d.todayBy, n, subjColor), [d.todayBy, n]);
  const wx = 196;
  const wy = 84;
  const ww = 176;
  const wh = 78;
  return (
    <svg {...svgAttrs("새벽 빵집")}>
      <defs>
        <linearGradient id={`${id}win`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-glow)" />
          <stop offset="1" stopColor="var(--dy-paper)" />
        </linearGradient>
      </defs>
      <BrightSky id={id} light="dawn" w={SW} h={SH} sun={{ x: 92, y: 120, r: 12 }} clouds={2} t={t} />
      <path d={`M0 ${SH}V138Q50 128 110 136T180 132V${SH}Z`} fill="var(--dy-mtn-2)" />
      {/* 길과 가로등 */}
      <rect x={0} y={172} width={SW} height={18} fill="var(--dy-mtn-1)" />
      <line x1={40} y1={172} x2={40} y2={112} stroke="var(--dy-dusk-ink)" strokeWidth={2.4} />
      <path d="M40 112Q40 104 50 104" stroke="var(--dy-dusk-ink)" strokeWidth={2.4} fill="none" />
      <circle cx={52} cy={108} r={3.2} fill="var(--nt-glow)" opacity={0.7} />
      {/* 굴뚝 연기 */}
      {Array.from({ length: 6 }, (_, i) => {
        const u = flow(t, 1, i / 6);
        return <circle key={i} cx={f(352 + u * 22 + wave(t, 2, i / 6) * 3)} cy={f(30 - u * 30)} r={f(4 + u * 7)} fill="var(--dy-cloud)" opacity={f(0.7 * (1 - u))} />;
      })}
      <rect x={344} y={28} width={14} height={22} fill="var(--dy-wood-2)" />
      {/* 가게 */}
      <rect x={180} y={50} width={210} height={122} fill="var(--dy-wall)" />
      <path d="M172 54L285 30L398 54Z" fill="var(--dy-wood-2)" />
      {/* 차양 줄무늬 */}
      {Array.from({ length: 10 }, (_, i) => (
        <path key={i} d={`M${184 + i * 20.4} 64h20.4v12q-10.2 7 -20.4 0Z`} fill={i % 2 ? "var(--dy-cream)" : "var(--dy-red)"} />
      ))}
      <rect x={wx - 4} y={wy - 4} width={ww + 8} height={wh + 8} rx={3} fill="var(--dy-wood)" />
      <rect x={wx} y={wy} width={ww} height={wh} fill={`url(#${id}win)`} />
      {[0, 1, 2].map((r) => (
        <rect key={r} x={wx} y={wy + 24 + r * 26} width={ww} height={3} fill="var(--dy-wood)" />
      ))}
      {/* 빵: 한 줄에 8개, 아래 줄부터 */}
      {colors.map((c, i) => {
        const row = 2 - Math.floor(i / 8);
        const col = i % 8;
        const x = wx + 13 + col * 21.5;
        const y = wy + 24 + row * 26;
        const kind = Math.floor(hash(i * 2.7) * 3);
        const last = i === n - 1;
        return (
          <g key={i}>
            {kind === 0 && <ellipse cx={x} cy={y - 5} rx={9} ry={5.5} fill="var(--dy-bread)" />}
            {kind === 1 && <path d={`M${x - 9} ${y}Q${x - 9} ${y - 13} ${x} ${y - 13}Q${x + 9} ${y - 13} ${x + 9} ${y}Z`} fill="var(--dy-bread)" />}
            {kind === 2 && <path d={`M${x - 10} ${y - 1}Q${x} ${y - 16} ${x + 10} ${y - 1}Q${x} ${y - 6} ${x - 10} ${y - 1}Z`} fill="var(--dy-bread)" />}
            <path d={`M${x - 4} ${y - 8}l3 -2M${x + 1} ${y - 8}l3 -2`} stroke="var(--dy-bread-2)" strokeWidth={1.1} strokeLinecap="round" />
            <rect x={x - 3} y={y - 3} width={6} height={3} rx={0.8} fill={c} />
            {last &&
              [0, 1].map((k) => {
                const u = flow(t, 1, k / 2);
                return <path key={k} d={`M${f(x - 2 + k * 4)} ${f(y - 14 - u * 10)}q${f(2 + wave(t, 2, k * 0.5) * 2)} -4 0 -8`} stroke="var(--dy-cloud)" strokeWidth={1.2} fill="none" opacity={f(0.9 * (1 - u))} />;
              })}
          </g>
        );
      })}
      {n === 0 && (
        <text x={wx + ww / 2} y={wy + 46} textAnchor="middle" fontSize="8.5" fill="var(--dy-wood-2)">
          공부 20분마다 빵이 하나씩 나와요
        </text>
      )}
      {/* 흔들리는 간판 */}
      <g transform={`rotate(${f(wave(t, 1) * 4)} 222 92)`}>
        <line x1={214} y1={92} x2={214} y2={102} stroke="var(--dy-wood-2)" strokeWidth={1} />
        <line x1={230} y1={92} x2={230} y2={102} stroke="var(--dy-wood-2)" strokeWidth={1} />
      </g>
      <rect x={232} y={53} width={110} height={10} rx={2} fill="var(--dy-wood-2)" />
      <text x={287} y={61} textAnchor="middle" fontSize="7.5" fontWeight={800} fill="var(--dy-paper)" letterSpacing="1">
        새벽 공부 빵집
      </text>
      <Header x={20} y={28} title={`빵 ${n}개 구웠어요`} sub="오늘 20분마다 한 개 · 꼬리표 = 과목" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 새벽 3. 물안개 호수 ─────────────────────────
/** 카누가 오늘 공부한 만큼 건너편 선착장(= 최근 평균)으로 나아간다. 아래 연꽃 7송이 = 최근 7일 */
function Canoe({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const lv = todayRatio(d);
  const lake = 112;
  const cx = 40 + lv * 270;
  const cy = 136 + wave(t, 2) * 1.2;
  const days = d.days.slice(-7);
  const max = Math.max(3600, ...days.map((x) => x.total));
  const paddle = wave(t, 2) * 22;
  return (
    <svg {...svgAttrs("물안개 호수")}>
      <defs>
        <linearGradient id={`${id}lake`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--dy-dawn-3)" />
          <stop offset="0.5" stopColor="var(--dy-dawn-2)" />
          <stop offset="1" stopColor="var(--dy-mtn-2)" />
        </linearGradient>
      </defs>
      <BrightSky id={id} light="dawn" w={SW} h={SH} sun={{ x: 330, y: 104, r: 13 }} clouds={2} t={t} />
      {/* 건너편 숲 */}
      <path
        d={`M0 ${lake}` + Array.from({ length: 41 }, (_, i) => `L${i * 10} ${f(lake - 10 - hash(i * 1.9) * 14 - (i % 3 === 0 ? 6 : 0))}`).join("") + `L400 ${lake}Z`}
        fill="var(--dy-mtn-1)"
      />
      <rect x={0} y={lake} width={SW} height={SH - lake} fill={`url(#${id}lake)`} />
      {/* 해 그림자 기둥 */}
      {Array.from({ length: 8 }, (_, i) => (
        <line
          key={i}
          x1={f(318 - i * 1.5)}
          x2={f(342 + i * 1.5)}
          y1={lake + 4 + i * 6}
          y2={lake + 4 + i * 6}
          stroke="var(--dy-sun)"
          strokeWidth={1.4}
          strokeDasharray="6 4"
          strokeDashoffset={f(flow(t, 1, i * 0.13) * 10 * (i % 2 ? 1 : -1))}
          opacity={0.7 - i * 0.07}
        />
      ))}
      {/* 선착장 (목표) */}
      <rect x={346} y={lake + 10} width={54} height={4} fill="var(--dy-wood-2)" />
      {[352, 372, 392].map((x) => (
        <rect key={x} x={x} y={lake + 10} width={2.4} height={16} fill="var(--dy-wood-2)" />
      ))}
      <line x1={360} y1={lake + 10} x2={360} y2={lake - 8} stroke="var(--dy-wood-2)" strokeWidth={1.2} />
      <path d={`M360 ${lake - 8}l10 3l-10 3Z`} fill="var(--dy-red)" />
      {/* 물안개 */}
      {[0, 1, 2].map((i) => (
        <ellipse key={i} cx={f(90 + i * 130 + wave(t, 1, i * 0.33) * 16)} cy={lake + 2 + i * 3} rx={80} ry={5} fill="var(--dy-cloud)" opacity={0.4} />
      ))}
      {/* 지나온 물결 */}
      {lv > 0.02 &&
        [0, 1, 2].map((i) => {
          const u = flow(t, 1, i / 3);
          return <path key={i} d={`M${f(cx - 26 - u * 40)} ${f(cy + 4 - u * 5)}L${f(cx - 22)} ${f(cy + 4)}L${f(cx - 26 - u * 40)} ${f(cy + 4 + u * 5)}`} stroke="var(--dy-cloud)" strokeWidth={0.9} fill="none" opacity={f(0.7 * (1 - u))} />;
        })}
      {/* 카누 + 사람 */}
      <g transform={`translate(${f(cx)} ${f(cy)})`}>
        <path d="M-26 0Q0 9 26 0L22 -3H-22Z" fill="var(--dy-red)" />
        <path d="M-24 -1Q0 6 24 -1" stroke="var(--dy-wood-2)" strokeWidth={0.8} fill="none" />
        <rect x={-3.5} y={-15} width={7} height={11} rx={3} fill="var(--dy-cream)" />
        <circle cx={0} cy={-19} r={4} fill="var(--dy-skin)" />
        <path d="M-4 -20q4 -6 8 0" fill="var(--dy-hair)" />
        <g transform={`rotate(${f(paddle)} 0 -10)`}>
          <line x1={-12} y1={-2} x2={12} y2={-18} stroke="var(--dy-wood-2)" strokeWidth={1.4} />
          <ellipse cx={-13} cy={-1} rx={3.5} ry={1.6} fill="var(--dy-wood-2)" transform="rotate(-34 -13 -1)" />
        </g>
      </g>
      <path d={`M${f(cx - 24)} ${f(cy + 7)}Q${f(cx)} ${f(cy + 16)} ${f(cx + 24)} ${f(cy + 7)}`} stroke="var(--dy-red)" strokeWidth={2} fill="none" opacity={0.25} />
      {/* 연꽃 = 최근 7일 */}
      {days.map((day, i) => {
        const x = 32 + i * 50;
        const r = day.total > 0 ? 3 + (day.total / max) * 6 : 0;
        const k = topIdx(day.by);
        return (
          <g key={i} transform={`translate(${x} ${f(174 + wave(t, 1, i * 0.14) * 0.8)})`}>
            <ellipse cx={0} cy={2} rx={11} ry={3.4} fill="var(--dy-leaf)" />
            {r > 0 &&
              [-1, 0, 1].map((j) => (
                <ellipse key={j} cx={j * r * 0.5} cy={-r * 0.4} rx={f(r * 0.45)} ry={f(r)} fill={j === 0 && k >= 0 ? subjColor(k) : "var(--dy-pink)"} transform={`rotate(${j * 28} ${j * r * 0.5} 0)`} />
              ))}
            <text x={0} y={13} textAnchor="middle" fontSize="7" fill="var(--dy-cream)">
              {day.label}
            </text>
          </g>
        );
      })}
      <Header x={20} y={28} title={d.todaySec > 0 ? `${Math.round(lv * 100)}% 저어 왔어요` : "물안개 속 출발선"} sub="건너편 = 최근 평균 · 연꽃 = 최근 7일" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 새벽 4. 창가 새싹 (2×2) ─────────────────────────
/** 연속 공부한 날만큼 잎이 난다(14장까지). 오늘 평균만큼 공부하면 꽃이 핀다. 아침 햇살이 창으로 들어온다 */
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
      <text x={100} y={178} textAnchor="middle" fontSize="14" fontWeight={800} fill="var(--dy-ink)">
        {leaves > 0 ? `잎 ${leaves}장` : "새싹"}
      </text>
      <text x={100} y={191} textAnchor="middle" fontSize="8" fill="var(--dy-muted)">
        {bloom >= 1 ? "오늘 꽃이 피었어요" : `연속 ${d.streak}일 · 오늘 ${Math.round(bloom * 100)}%`}
      </text>
    </svg>
  );
}

// ───────────────────────── 새벽 5. 새벽 철새 ─────────────────────────
/** 이번 주(최근 7일) 30분마다 철새 한 마리 — 날개 색 = 과목. 갈대밭 위를 V자로 날아간다 */
function Birds({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const n = Math.min(45, Math.round(d.weekSec / 1800));
  const colors = useMemo(() => unitColors(d.weekBy, n, subjColor), [d.weekBy, n]);
  // 9마리씩 V자 무리 (맨 앞 하나, 양 날개로 번갈아) — 무리는 하늘 여기저기에
  const flocks = [
    [338, 70],
    [252, 100],
    [330, 128],
    [196, 76],
    [176, 128],
  ];
  const pos = colors.map((_, i) => {
    const [fx, fy] = flocks[Math.floor(i / 9) % flocks.length];
    const j = i % 9;
    const rank = Math.ceil(j / 2);
    const side = j === 0 ? 0 : j % 2 ? -1 : 1;
    return { x: fx - rank * 11 + hash(i * 3.3) * 2, y: fy + side * rank * 5.5 + hash(i * 1.7) * 2 };
  });
  return (
    <svg {...svgAttrs("새벽 철새")}>
      <BrightSky id={id} light="dawn" w={SW} h={SH} sun={{ x: 352, y: 132, r: 14 }} clouds={3} t={t} />
      <path d="M0 190V146Q80 132 160 144T300 138T400 142V190Z" fill="var(--dy-mtn-2)" />
      <rect x={0} y={158} width={SW} height={32} fill="var(--dy-dawn-2)" opacity={0.6} />
      {/* 갈대 */}
      {Array.from({ length: 46 }, (_, i) => {
        const x = i * 9 + hash(i) * 6;
        const h = 22 + hash(i * 2.3) * 22;
        const sw = wave(t, 1, x / 400) * 4;
        return (
          <g key={i}>
            <path d={`M${f(x)} 190Q${f(x + sw * 0.4)} ${f(190 - h / 2)} ${f(x + sw)} ${f(190 - h)}`} stroke="var(--dy-mtn-1)" strokeWidth={1.2} fill="none" />
            <ellipse cx={f(x + sw)} cy={f(190 - h - 3)} rx={1.8} ry={5} fill="var(--dy-wood)" transform={`rotate(${f(sw * 4)} ${f(x + sw)} ${f(190 - h)})`} />
          </g>
        );
      })}
      {n === 0 && (
        <text x={260} y={92} textAnchor="middle" fontSize="9" fill="var(--dy-cream)">
          30분마다 철새가 한 마리씩 날아와요
        </text>
      )}
      <g transform={`translate(${f(wave(t, 1) * 4)} ${f(wave(t, 1, 0.25) * 3)})`}>
        {colors.map((c, i) => {
          const { x, y } = pos[i];
          const w = wave(t, 3, i * 0.07) * 5;
          return (
            <g key={i}>
              <path d={`M${f(x - 7)} ${f(y - w)}Q${f(x - 3)} ${f(y - 3)} ${x} ${y}Q${f(x + 3)} ${f(y - 3)} ${f(x + 7)} ${f(y - w)}`} stroke={c} strokeWidth={2.2} fill="none" strokeLinecap="round" />
              <circle cx={f(x + 1)} cy={f(y + 0.5)} r={1.2} fill="var(--dy-dusk-ink)" />
            </g>
          );
        })}
      </g>
      <Header x={20} y={28} title={`철새 ${n}마리`} sub="최근 7일 · 30분마다 한 마리 · 날개 = 과목" running={d.running} />
    </svg>
  );
}

export const DAWN_SCENES = [
  { key: "sunrise", title: "해돋이 산맥", note: "봉우리 = 최근 7일, 해는 오늘 공부한 만큼 떠올라요", wide: true, path: "/stats", mood: "dawn" as const, C: Sunrise },
  { key: "bakery", title: "새벽 빵집", note: "오늘 20분마다 빵이 하나씩 진열대에 놓여요", wide: true, path: "/timer", mood: "dawn" as const, C: Bakery },
  { key: "canoe", title: "물안개 호수", note: "카누가 오늘 공부한 만큼 건너편 선착장으로 가요", wide: true, path: "/timer", mood: "dawn" as const, C: Canoe },
  { key: "birds", title: "새벽 철새", note: "최근 7일 30분마다 철새 한 마리, 날개 색 = 과목", wide: true, path: "/stats", mood: "dawn" as const, C: Birds },
  { key: "sprout", title: "창가 새싹", note: "연속 공부한 날만큼 잎이 나고, 오늘 평균을 채우면 꽃이 펴요", wide: false, path: "/stats", mood: "dawn" as const, C: Sprout },
];
