/**
 * 밤 풍경 — 공부 기록을 따뜻한 그림으로 (2026-12-06, 사용자: "공부 도시 같은 새벽 감성이 좋아, 위젯 비율에 맞춰
 * 따뜻한 감성의 창의적 통계를 더. 공부하다가 보면 기분이 좋아지게").
 * 공부 도시(강가 야경) · 공부방 창가 · 반딧불 병 · 공부 열차 · 오늘의 달. 가로 그림은 400×190(위젯 4×2), 달은 200×200(2×2).
 * 통계 화면(components/scenes/SceneGallery.tsx)에 그대로 그리고, 안드로이드 위젯은 같은 그림을 PNG로 구워 넘긴다
 * (lib/sceneRaster.ts → WidgetBridge.scenes). 그래서 색은 .night-scene(globals.css)의 --nt-*·--s-* 변수만 쓴다.
 * 하늘은 지금 시각(한국)에 따라 밤·새벽·낮·노을. 무작위처럼 보이는 모양은 고정 hash라 매번 같다.
 * 움직임(t, 2026-12-06 이어서 — 사용자: "기차가 달리지 않고 반딧불이 움직이지 않아 아쉬워"): 기차는 다리·언덕이 뒤로 흐르고
 * 바퀴·연기가 돌고, 반딧불은 병 안에서 맴돌며 깜빡이고, 별이 반짝이고 강물이 흐른다. 숲의 배경 반딧불은 뺐다(진짜와 헷갈려서).
 */

import { useId, useMemo } from "react";
import { clockHm, type SceneData } from "@/lib/scenes";
import { RANKED_SUBJECTS, SUBJECT_COLOR } from "@/lib/subjects";
import { FULL_SEC, PAD, Header, SANS, Sky, TAU, f, flow, fullness, hash, outline, phaseOf, shortH, todayLevel, topIdx, wave } from "@/components/scenes/kit";

const subjColor = (k: number) => SUBJECT_COLOR[RANKED_SUBJECTS[k]];
/** 모든 장면의 속성: d = 기록, t = 움직임 순간(0~1, 없으면 멈춤 — kit.tsx) */
export type SceneProps = { d: SceneData; t?: number };

// ───────────────────────── 공부 도시 (강가 야경) ─────────────────────────
/** 창문 하나 = 20분 (2026-12-07 사용자 요청 — 예전엔 가장 많이 한 날에 맞춰 단위가 바뀌었다) */
const CITY_UNIT_MIN = 20;
const CW = 400;
const CH = 190;
const CGROUND = 146;

function cityPlan(d: SceneData) {
  const days = d.days;
  const n = Math.max(1, days.length);
  const slot = (CW - 40) / n;
  const bw = slot * 0.74;
  const cols = bw >= 14 ? 3 : 2;
  const cell = 6.2;
  const rowsMax = Math.floor((CGROUND - 64) / cell);
  const unit = CITY_UNIT_MIN;
  const blds = days.map((day, i) => {
    // 12시간(창문 36개)이면 꼭대기 (2026-12-07 사용자: "12시간 이상을 해야지 끝까지")
    const lit = Math.min(cols * (rowsMax + 2), Math.round(FULL_SEC / 60 / unit), Math.round(day.total / 60 / unit));
    const rows = Math.max(2, Math.ceil(lit / cols) + (hash(day.day) > 0.6 ? 1 : 0));
    const h = rows * cell + 5;
    const x = 20 + slot * i + (slot - bw) / 2;
    // 불 켜진 창문 색: 과목 비율대로 (가장 큰 나머지 방식)
    const parts = day.by.map((v) => (v / Math.max(1, day.total)) * lit);
    const base = parts.map(Math.floor);
    const rest = parts.map((p, k) => ({ k, r: p - base[k] })).sort((a, b) => b.r - a.r);
    for (let j = 0, left = lit - base.reduce((a, b) => a + b, 0); j < rest.length && left > 0; j++, left--) base[rest[j].k]++;
    const colors: string[] = [];
    base.forEach((c, k) => {
      for (let j = 0; j < c; j++) colors.push(subjColor(k));
    });
    // 창문을 아래층부터 채우되 살짝 흩어 놓는다 (진짜 밤 건물처럼)
    const order = Array.from({ length: rows * cols }, (_, j) => j).sort((a, b) => a + hash(day.day + a) * 3.2 - (b + hash(day.day + b) * 3.2));
    const lights = new Map<number, string>();
    colors.forEach((c, j) => lights.set(order[j], c));
    return { day, i, x, h, y: CGROUND - h, rows, lights, today: i === days.length - 1 };
  });
  return { blds, bw, cols, cell, unit };
}

/** 건물·창문 (움직이지 않는 부분 — t가 바뀌어도 다시 그리지 않게 따로 둔다) */
function CityBlocks({ plan, refl }: { plan: ReturnType<typeof cityPlan>; refl: boolean }) {
  const { blds, bw, cols, cell } = plan;
  return (
    <>
      {blds.map((b) => (
        <g key={b.i}>
          {!refl && hash(b.day.day * 1.3) > 0.55 && <rect x={f(b.x + bw * 0.22)} y={f(b.y - 4)} width={f(bw * 0.4)} height={4} fill="var(--nt-building)" />}
          <rect x={f(b.x)} y={f(b.y)} width={f(bw)} height={f(b.h)} fill="var(--nt-building)" stroke="var(--nt-building-edge)" strokeWidth={0.6} />
          {Array.from({ length: b.rows * cols }, (_, j) => {
            const row = Math.floor(j / cols);
            const col = j % cols;
            const ww = (bw - 3) / cols;
            const wx = b.x + 1.5 + col * ww + ww * 0.2;
            const wy = CGROUND - 3 - (row + 1) * cell + cell * 0.25;
            const c = b.lights.get(j);
            return (
              <g key={j}>
                {c && !refl && <rect x={f(wx - 1)} y={f(wy - 1)} width={f(ww * 0.6 + 2)} height={f(cell * 0.55 + 2)} fill={c} opacity={0.22} />}
                <rect x={f(wx)} y={f(wy)} width={f(ww * 0.6)} height={f(cell * 0.55)} fill={c ?? "var(--nt-window-off)"} opacity={c ? 1 : 0.8} />
              </g>
            );
          })}
        </g>
      ))}
    </>
  );
}

/** 건물 = 최근 14일, 불 켜진 창문 = 공부한 시간(창문 색 = 과목), 강물에 비친 불빛이 일렁인다 */
export function NightCity({ d, t }: SceneProps) {
  const id = useId().replace(/:/g, "");
  const plan = useMemo(() => cityPlan(d), [d]);
  const blocks = useMemo(() => <CityBlocks plan={plan} refl={false} />, [plan]);
  const reflection = useMemo(() => <CityBlocks plan={plan} refl />, [plan]);
  const far = useMemo(() => Array.from({ length: 26 }, (_, i) => ({ x: i * 16 - 4 + hash(i * 2.3) * 6, w: 12 + hash(i * 4.1) * 14, h: 18 + hash(i * 9.7) * 34 })), []);
  const today = plan.blds[plan.blds.length - 1];
  const ax = today ? today.x + plan.bw / 2 : 0;
  const blink = 0.5 + 0.5 * wave(t, 1);
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`${-PAD} 0 ${CW + 2 * PAD} ${CH}`} className="block h-auto w-full" fontFamily={SANS} role="img" aria-label="공부 도시">
      <defs>
        <clipPath id={`${id}water`}>
          <rect x={-PAD} y={CGROUND} width={CW + 2 * PAD} height={CH - CGROUND} />
        </clipPath>
      </defs>
      <Sky id={id} hour={d.hour} w={CW} h={CH} moon={{ x: 352, y: 32, r: 12 }} starsTo={CGROUND - 50} t={t} />
      {far.map((b, i) => (
        <rect key={i} x={f(b.x)} y={f(CGROUND - b.h)} width={f(b.w)} height={f(b.h)} fill="var(--nt-far)" />
      ))}
      {today && (
        <g>
          <path d={`M${f(ax)} ${f(today.y)}V${f(today.y - 12)}`} stroke="var(--nt-muted)" strokeWidth={0.8} />
          <circle cx={f(ax)} cy={f(today.y - 13)} r={f(3 + 3 * blink)} fill="var(--nt-red)" opacity={f(0.1 + 0.25 * blink)} />
          <circle cx={f(ax)} cy={f(today.y - 13)} r={1.7} fill="var(--nt-red)" opacity={f(t === undefined ? 1 : 0.35 + 0.65 * blink)} />
        </g>
      )}
      {blocks}
      {/* 강물과 비친 불빛 — 비친 그림이 살짝 일렁이고 물결이 흐른다 */}
      <rect x={-PAD} y={CGROUND} width={CW + 2 * PAD} height={CH - CGROUND} fill="var(--nt-ink)" opacity={0.72} />
      <g clipPath={`url(#${id}water)`} opacity={0.4}>
        <g transform={`translate(${f(wave(t, 1) * 1.2)} ${CGROUND * 2 + 1}) scale(1 -1)`}>{reflection}</g>
      </g>
      {Array.from({ length: 9 }, (_, i) => {
        const dash = 18 + hash(i) * 40;
        const gap = 6 + hash(i * 2) * 14;
        return (
          <path
            key={i}
            d={`M${f(hash(i * 3.3) * 60 - 20 - (dash + gap))} ${CGROUND + 4 + i * 4.6}H${CW}`}
            stroke="var(--nt-ink)"
            strokeWidth={1.4}
            strokeDasharray={`${f(dash)} ${f(gap)}`}
            strokeDashoffset={f(-flow(t, 1) * (dash + gap) * (i % 2 ? 1 : -1))}
            opacity={0.75}
          />
        );
      })}
      <rect x={-PAD} y={CGROUND} width={CW + 2 * PAD} height={0.8} fill="var(--nt-building-edge)" />
      <Header x={22} y={30} title={`오늘 ${clockHm(d.todaySec)}`} sub={`최근 14일 · 창문 하나 = ${plan.unit}분`} running={d.running} />
    </svg>
  );
}

// ───────────────────────── 공부방 창가 ─────────────────────────
/** 창밖 밤하늘, 오늘 공부할수록 밝아지는 스탠드, 오늘 과목별로 쌓인 책, 메모지에 오늘 시간 */
export function StudyDesk({ d, t }: SceneProps) {
  const id = useId().replace(/:/g, "");
  const W = 400;
  const H = 190;
  const desk = 142;
  const lv = todayLevel(d);
  const order = RANKED_SUBJECTS.map((s, k) => ({ s, k, v: d.todayBy[k] })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const books: ((typeof order)[number] & { h: number; w: number; x: number; y: number })[] = [];
  for (let i = 0, y = desk; i < order.length; i++) {
    const b = order[i];
    // 책 두께 = 그 과목 오늘 시간 (12시간이면 가장 두껍게 — 2026-12-07, 예전엔 이번 주 합계에 대한 비율이라 조금만 해도 책 더미가 꽉 찼고, 같은 날 사용자 요청으로 이번 주 → 오늘)
    const h = 4 + 9 * fullness(b.v);
    y -= h;
    books.push({ ...b, h, w: 64 + hash(b.k * 7.1) * 18, x: 222 + hash(b.k * 3.7 + i) * 8, y });
  }
  const hh = Math.floor(Math.round(d.todaySec / 60) / 60);
  const mm = Math.round(d.todaySec / 60) % 60;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`${-PAD} 0 ${W + 2 * PAD} ${H}`} className="block h-auto w-full" fontFamily={SANS} role="img" aria-label="공부방 창가">
      <defs>
        <radialGradient id={`${id}wall`} cx="0.8" cy="0.42" r="0.85">
          <stop offset="0" stopColor="var(--nt-wall-2)" />
          <stop offset="1" stopColor="var(--nt-wall)" />
        </radialGradient>
        <radialGradient id={`${id}warm`} cx="0.78" cy="0.55" r="0.6">
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={f(0.08 + 0.3 * lv)} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </radialGradient>
        <linearGradient id={`${id}cone`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={f(0.12 + 0.5 * lv)} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </linearGradient>
        <clipPath id={`${id}win`}>
          <rect x={26} y={18} width={146} height={108} rx={2} />
        </clipPath>
      </defs>
      <rect x={-PAD} y={0} width={W + 2 * PAD} height={H} fill={`url(#${id}wall)`} />
      {/* 창밖 */}
      <g clipPath={`url(#${id}win)`}>
        <Sky id={id} hour={d.hour} w={W} h={130} moon={{ x: 140, y: 42, r: 10 }} starsTo={80} t={t} />
        {Array.from({ length: 14 }, (_, i) => {
          const bx = 20 + i * 11 + hash(i * 5.1) * 3;
          const bh = 10 + hash(i * 8.3) * 26;
          return (
            <g key={i}>
              <rect x={f(bx)} y={f(126 - bh)} width={f(8 + hash(i) * 5)} height={f(bh)} fill="var(--nt-far)" />
              {hash(i * 2.9) > 0.45 && (
                <rect x={f(bx + 2)} y={f(126 - bh + 4 + hash(i * 6.1) * (bh - 8))} width={1.6} height={1.6} fill="var(--nt-glow)" opacity={f(i % 4 === 0 ? 0.5 + 0.35 * wave(t, 1, hash(i)) : 0.85)} />
              )}
            </g>
          );
        })}
      </g>
      <rect x={26} y={18} width={146} height={108} rx={2} fill="none" stroke="var(--nt-wood)" strokeWidth={5} />
      <path d="M99 18V126M26 70H172" stroke="var(--nt-wood)" strokeWidth={3.5} />
      <rect x={18} y={125} width={162} height={7} rx={1.5} fill="var(--nt-wood)" />
      {/* 커튼 */}
      <path d="M8 9H192" stroke="var(--nt-wood-2)" strokeWidth={3} strokeLinecap="round" />
      {/* 커튼이 밤바람에 살짝 흔들린다 */}
      <path d={`M12 10C${f(30 + wave(t, 1) * 3)} 46 ${f(18 + wave(t, 1, 0.2) * 3)} 92 ${f(36 + wave(t, 1, 0.35) * 2.5)} 134L12 134Z`} fill="var(--nt-curtain)" />
      <path d={`M190 10C${f(174 - wave(t, 1, 0.5) * 2)} 48 ${f(186 - wave(t, 1, 0.7) * 2.5)} 92 ${f(170 - wave(t, 1, 0.85) * 2)} 134L190 134Z`} fill="var(--nt-curtain)" opacity={0.85} />
      {/* 메모지 */}
      <g transform="rotate(-4 236 50)">
        <rect x={202} y={18} width={78} height={60} rx={2} fill="var(--nt-note)" />
        <rect x={230} y={14} width={22} height={8} fill="var(--nt-glass)" opacity={0.4} />
        <text x={209} y={34} fontSize="8" fontWeight={700} fill="var(--nt-note-ink)">
          {d.running ? `${d.running} 공부 중` : "오늘 공부"}
        </text>
        <text x={208} y={56} fontSize="19" fontWeight={800} fill="var(--nt-note-ink)">
          {hh}:{String(mm).padStart(2, "0")}
        </text>
        <text x={209} y={70} fontSize="7.5" fill="var(--nt-note-ink)" opacity={0.75}>
          {d.todaySec >= FULL_SEC ? "12시간 달성!" : `12시간까지 ${Math.floor((FULL_SEC - d.todaySec) / 3600)}:${String(Math.floor(((FULL_SEC - d.todaySec) % 3600) / 60)).padStart(2, "0")}`}
        </text>
      </g>
      {/* 따뜻한 방 공기 */}
      <rect x={-PAD} y={0} width={W + 2 * PAD} height={H} fill={`url(#${id}warm)`} />
      {/* 책상 */}
      <rect x={-PAD} y={desk} width={W + 2 * PAD} height={H - desk} fill="var(--nt-wood-2)" />
      <rect x={-PAD} y={desk} width={W + 2 * PAD} height={5} fill="var(--nt-wood)" />
      {/* 머그컵과 김 */}
      <g>
        {/* 김이 피어오른다 */}
        {[0, 1, 2].map((i) => {
          const u = flow(t, 1, i / 3);
          return (
            <path
              key={i}
              d={`M${184 + i * 4} 122c-3 -6 3 -9 0 -15s3 -9 0 -14`}
              transform={t === undefined ? undefined : `translate(${f(wave(t, 1, i / 3) * 1.2)} ${f(4 - u * 10)})`}
              fill="none"
              stroke="var(--nt-muted)"
              strokeWidth={1.1}
              strokeLinecap="round"
              opacity={f(t === undefined ? 0.35 : 0.5 * Math.sin(Math.PI * u))}
            />
          );
        })}
        <rect x={180} y={126} width={16} height={16} rx={2.5} fill="var(--nt-curtain)" />
        <path d="M196 130a4 4 0 0 1 0 8" fill="none" stroke="var(--nt-curtain)" strokeWidth={2} />
      </g>
      {/* 오늘 책 더미 */}
      {books.length === 0 && (
        <text x={250} y={desk - 6} textAnchor="middle" fontSize="8" fill="var(--nt-muted)">
          오늘 첫 책을 펼쳐 볼까요
        </text>
      )}
      {books.map((b) => (
        <g key={b.s}>
          <rect x={f(b.x)} y={f(b.y)} width={f(b.w)} height={f(b.h - 0.6)} rx={1.4} fill={SUBJECT_COLOR[b.s]} />
          <rect x={f(b.x + b.w - 4)} y={f(b.y + 1)} width={3} height={f(Math.max(0.5, b.h - 2.6))} fill="var(--nt-moon)" opacity={0.75} />
          {b.h >= 9 && (
            <text x={f(b.x + 5)} y={f(b.y + b.h / 2 + 3)} fontSize={f(Math.min(8.5, b.h - 2))} fontWeight={700} fill="var(--nt-ink)">
              {b.s} {shortH(b.v)}
            </text>
          )}
        </g>
      ))}
      {/* 스탠드 */}
      <polygon points={`302,86 346,78 384,${desk} 238,${desk}`} fill={`url(#${id}cone)`} />
      <ellipse cx={308} cy={desk + 2} rx={74} ry={6} fill="var(--nt-glow)" opacity={f(0.08 + 0.3 * lv)} />
      <ellipse cx={354} cy={desk} rx={17} ry={3.5} fill="var(--nt-ink)" />
      <path d="M354 140L362 98L334 70" fill="none" stroke="var(--nt-ink)" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={362} cy={98} r={3} fill="var(--nt-ink)" />
      <path d="M314 56L344 50L348 78L300 88Z" fill="var(--nt-ink)" />
      <path d="M300 88L348 78" stroke="var(--nt-glow)" strokeWidth={1.4} opacity={f(0.4 + 0.6 * lv)} />
      <circle cx={324} cy={84} r={f(4.5 + (d.running ? 0.6 * wave(t, 1) : 0))} fill="var(--nt-glow)" opacity={f(0.35 + 0.65 * lv)} />
    </svg>
  );
}

// ───────────────────────── 반딧불 병 ─────────────────────────
/** 최근 7일을 유리병 7개에 — 공부 20분마다 반딧불 한 마리. 오늘 병은 뚜껑이 열려 몇 마리가 날아오른다 */
export function FireflyJars({ d, t }: SceneProps) {
  const id = useId().replace(/:/g, "");
  const W = 400;
  const H = 190;
  const shelf = 150;
  const days = d.days.slice(-7);
  const slot = 364 / Math.max(1, days.length);
  const todayN = Math.min(FULL_SEC / 1200, Math.floor(d.todaySec / 1200));
  const pines = Array.from({ length: 30 }, (_, i) => ({ x: i * 14 - 6 + hash(i * 1.9) * 8, h: 26 + hash(i * 6.7) * 40 }));
  const fly = (x: number, y: number, k: string, bright = 1) => (
    <g key={k}>
      <circle cx={f(x)} cy={f(y)} r={5} fill={`url(#${id}fly)`} opacity={f(bright)} />
      <circle cx={f(x)} cy={f(y)} r={1.15} fill="var(--nt-star)" opacity={f(0.45 + 0.55 * bright)} />
    </g>
  );
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`${-PAD} 0 ${W + 2 * PAD} ${H}`} className="block h-auto w-full" fontFamily={SANS} role="img" aria-label="반딧불 병">
      <defs>
        <radialGradient id={`${id}fly`}>
          <stop offset="0" stopColor="var(--nt-firefly)" stopOpacity={0.75} />
          <stop offset="1" stopColor="var(--nt-firefly)" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${id}jarglow`}>
          <stop offset="0" stopColor="var(--nt-firefly)" stopOpacity={0.28} />
          <stop offset="1" stopColor="var(--nt-firefly)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <Sky id={id} hour={d.hour} w={W} h={H} moon={{ x: 356, y: 30, r: 11 }} starsTo={90} t={t} />
      {pines.map((p, i) => (
        <path key={i} d={`M${f(p.x)} ${shelf}L${f(p.x + 9)} ${f(shelf - p.h)}L${f(p.x + 18)} ${shelf}Z`} fill={i % 3 ? "var(--nt-far)" : "var(--nt-near)"} />
      ))}
      <rect x={-PAD} y={shelf} width={W + 2 * PAD} height={H - shelf} fill="var(--nt-ink)" />
      {Array.from({ length: 60 }, (_, i) => {
        const x = i * 6.8 + hash(i) * 4;
        return <path key={i} d={`M${f(x)} ${H}q1 -8 ${f(-2 + hash(i * 3) * 4)} -${f(10 + hash(i * 5) * 10)}`} stroke="var(--nt-near)" strokeWidth={1.4} fill="none" />;
      })}
      <rect x={14} y={shelf} width={372} height={6} rx={1.5} fill="var(--nt-wood)" />
      {days.map((day, i) => {
        const cx = 18 + slot * (i + 0.5);
        const n = Math.min(FULL_SEC / 1200, Math.round(day.total / 1200)); // 12시간 = 36마리면 병이 가득
        const today = i === days.length - 1;
        const top = shelf - 54;
        return (
          <g key={day.day}>
            {n > 0 && <circle cx={f(cx)} cy={shelf - 26} r={f(24 + n * 0.5)} fill={`url(#${id}jarglow)`} opacity={Math.min(1, 0.3 + n / 25)} />}
            {/* 병 안에서 맴돌며 깜빡인다 (한 마리마다 도는 모양·박자가 다르다) */}
            {Array.from({ length: n }, (_, j) => {
              const seed = day.day * 0.37 + j * 1.31;
              const ph = hash(seed * 1.7);
              const kx = 1 + (j % 2);
              const ky = 1 + ((j >> 1) % 2);
              const x = cx - 10 + hash(seed) * 20 + wave(t, kx, ph) * 2.6;
              const y = top + 9 + hash(day.day * 0.71 + j * 2.17) * 40 + wave(t, ky, ph + 0.25) * 2.6;
              return fly(x, y, `f${j}`, t === undefined ? 1 : 0.55 + 0.45 * wave(t, 1 + (j % 3 === 0 ? 1 : 0), hash(seed * 3.3)));
            })}
            {/* 오늘 병 — 열린 뚜껑으로 날아오른다 */}
            {today &&
              n > 0 &&
              [0, 1, 2].map((j) => {
                if (t === undefined) return fly(cx + Math.sin(j * 2.1) * 9 + j * 3, top - 14 - j * 13, `e${j}`);
                const u = flow(t, 1, j / 3);
                return fly(cx + 4 + Math.sin(TAU * (u + j / 3)) * 7 + u * 10, top - 4 - u * 62, `e${j}`, Math.sin(Math.PI * u));
              })}
            <path d={`M${f(cx - 17)} ${top + 8}q0 -4 4 -4h26q4 0 4 4v42q0 4 -4 4h-26q-4 0 -4 -4z`} fill="var(--nt-glass)" fillOpacity={0.06} stroke="var(--nt-glass)" strokeOpacity={0.45} strokeWidth={1} />
            <rect x={f(cx - 12)} y={top - 2} width={24} height={6} fill="var(--nt-glass)" fillOpacity={0.05} stroke="var(--nt-glass)" strokeOpacity={0.4} strokeWidth={0.8} />
            <path d={`M${f(cx - 13)} ${top + 12}v30`} stroke="var(--nt-glass)" strokeOpacity={0.3} strokeWidth={1.6} strokeLinecap="round" />
            <rect x={f(cx - 14)} y={top - 8} width={28} height={6} rx={1.5} fill="var(--nt-wood)" transform={today && n > 0 ? `rotate(-28 ${f(cx + 14)} ${top - 2}) translate(4 -5)` : undefined} />
            <text x={f(cx)} y={shelf + 18} textAnchor="middle" fontSize="8.5" fontWeight={today ? 800 : 500} fill={today ? "var(--nt-text)" : "var(--nt-muted)"}>
              {day.label}
            </text>
            <text x={f(cx)} y={shelf + 30} textAnchor="middle" fontSize="7.5" fill="var(--nt-muted)" opacity={0.8}>
              {shortH(day.total)}
            </text>
          </g>
        );
      })}
      <Header x={20} y={28} title={`오늘 반딧불 ${todayN}마리`} sub="병 하나 = 하루 · 20분마다 한 마리 · 36마리면 12시간" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 공부 열차 ─────────────────────────
/** 최근 7일이 객차 7량 — 공부한 만큼 창문에 불이 켜진 밤 열차가 다리를 건넌다. 기관차 바로 뒤가 오늘.
 *  움직임: 열차는 제자리, 다리(한 바퀴에 아치 2개)·가까운 언덕(한 바퀴에 한 마디)·물결이 뒤로 흐르고 연기가 뒤로 퍼진다 */
export function NightTrain({ d, t }: SceneProps) {
  const id = useId().replace(/:/g, "");
  const W = 400;
  const H = 190;
  const rail = 136;
  const days = d.days.slice(-7).reverse(); // 오늘이 앞
  const litCars = days.filter((x) => x.total > 0).length;
  const far = useMemo(() => {
    let p = `M${-PAD} ${H}L${-PAD} 104`;
    for (let x = -22; x <= W + PAD + 22; x += 22) p += `L${x} ${f(104 - hash(1 + x * 0.13) * 38)}`;
    return p + `L${W + PAD} ${H}Z`;
  }, []);
  // 가까운 언덕: 50마다 같은 모양이 되풀이돼야 한 바퀴 뒤에 이어진다
  const NEAR = 50;
  const near = useMemo(() => {
    let p = `M${-NEAR} ${H}L${-NEAR} 128`;
    for (let x = -NEAR; x <= W + NEAR; x += 10) p += `L${x} ${f(128 - (6 + hash(7 + (((x % NEAR) + NEAR) % NEAR) * 0.31) * 16))}`;
    return p + `L${W + NEAR} ${H}Z`;
  }, []);
  const go = flow(t, 1); // 0~1
  const rattle = (i: number) => (t === undefined ? 0 : wave(t, 4, i * 0.13) * 0.35);
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`${-PAD} 0 ${W + 2 * PAD} ${H}`} className="block h-auto w-full" fontFamily={SANS} role="img" aria-label="공부 열차">
      <defs>
        <radialGradient id={`${id}smoke`}>
          <stop offset="0" stopColor="var(--nt-smoke)" stopOpacity={0.9} />
          <stop offset="1" stopColor="var(--nt-smoke)" stopOpacity={0} />
        </radialGradient>
        <linearGradient id={`${id}beam`} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={0.55} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <Sky id={id} hour={d.hour} w={W} h={H} moon={{ x: 330, y: 34, r: 12 }} starsTo={80} t={t} />
      <path d={far} fill="var(--nt-far)" />
      <path d={near} fill="var(--nt-near)" transform={`translate(${f(go * NEAR)} 0)`} />
      {/* 호수와 다리 */}
      <rect x={-PAD} y={rail + 6} width={W + 2 * PAD} height={H - rail - 6} fill="var(--nt-ink)" opacity={0.85} />
      {days.map((day, i) => {
        if (!day.total) return null;
        const x = 68 + i * 44;
        return <rect key={`rf${i}`} x={f(x + 6 + wave(t, 2, i * 0.2) * 1.5)} y={f(rail + 20 + hash(i) * 14)} width={26} height={1.6} rx={0.8} fill="var(--nt-glow)" opacity={f(0.15 + 0.35 * fullness(day.total))} />;
      })}
      {Array.from({ length: 4 }, (_, i) => (
        <path
          key={`w${i}`}
          d={`M-60 ${rail + 24 + i * 9}H${W + PAD}`}
          stroke="var(--nt-building-edge)"
          strokeWidth={0.8}
          strokeDasharray={`${14 + i * 5} ${26 + i * 7}`}
          strokeDashoffset={f(-go * (40 + i * 12))}
          opacity={0.35}
        />
      ))}
      <rect x={-PAD} y={rail + 1} width={W + 2 * PAD} height={5} fill="var(--nt-ink)" />
      <g transform={`translate(${f(go * 80 - 40)} 0)`}>
        {Array.from({ length: 14 }, (_, i) => {
          const x = (i - 2) * 40;
          return <path key={i} d={`M${x} ${H}V${rail + 18}Q${x + 20} ${rail + 5} ${x + 40} ${rail + 18}V${H}`} fill="none" stroke="var(--nt-building-edge)" strokeWidth={4} opacity={0.35} />;
        })}
        {/* 난간 기둥 */}
        {Array.from({ length: 28 }, (_, i) => (
          <rect key={`p${i}`} x={(i - 4) * 20 - 0.6} y={rail - 7} width={1.2} height={8} fill="var(--nt-building-edge)" opacity={0.3} />
        ))}
        <path d={`M-80 ${rail - 7}H${W + 80}`} stroke="var(--nt-building-edge)" strokeWidth={0.8} opacity={0.3} />
      </g>
      <path d={`M${-PAD} ${rail}H${W + PAD}`} stroke="var(--nt-muted)" strokeWidth={0.8} opacity={0.5} />
      {/* 연기 — 굴뚝에서 나와 뒤로 퍼지며 옅어진다 */}
      {t === undefined
        ? [
            [38, 97, 5, 0.55],
            [46, 88, 7, 0.45],
            [57, 80, 9, 0.36],
            [72, 74, 11, 0.27],
            [92, 70, 13, 0.18],
            [116, 68, 15, 0.1],
          ].map(([x, y, r, o], i) => <circle key={i} cx={x} cy={y} r={r} fill={`url(#${id}smoke)`} opacity={o} />)
        : Array.from({ length: 7 }, (_, i) => {
            const u = flow(t, 1, i / 7);
            return (
              <circle
                key={i}
                cx={f(37 + u * 95)}
                cy={f(99 - 34 * Math.sqrt(u) + wave(t, 1, i / 7) * 1.5)}
                r={f(4 + u * 13)}
                fill={`url(#${id}smoke)`}
                opacity={f(0.6 * (1 - u) * Math.min(1, u * 10))}
              />
            );
          })}
      {/* 기관차 */}
      <polygon points={`24,124 0,${rail - 26} 0,${rail + 4}`} fill={`url(#${id}beam)`} opacity={f(0.85 + 0.15 * wave(t, 2))} />
      <g transform={`translate(0 ${f(rattle(0))})`}>
        <path d={`M24 ${rail - 2}V118q0 -6 8 -6h22v${rail - 2 - 112}Z`} fill="var(--nt-train)" />
        <rect x={50} y={104} width={16} height={rail - 106} rx={2} fill="var(--nt-train-roof)" />
        <rect x={54} y={109} width={8} height={7} fill="var(--nt-glow)" />
        <rect x={34} y={102} width={6} height={10} fill="var(--nt-train-roof)" />
        <circle cx={26} cy={123} r={2.4} fill="var(--nt-glow)" />
      </g>
      <Wheel x={33} y={rail - 1} t={t} />
      <Wheel x={47} y={rail - 1} t={t} />
      {/* 객차 */}
      {days.map((day, i) => {
        const x = 68 + i * 44;
        const lit = day.total > 0 ? Math.max(1, Math.round(4 * fullness(day.total))) : 0;
        const k = topIdx(day.by);
        return (
          <g key={day.day}>
            <g transform={`translate(0 ${f(rattle(i + 1))})`}>
              <rect x={x} y={110} width={41} height={3} rx={1.5} fill="var(--nt-train-roof)" />
              <rect x={x} y={112} width={41} height={rail - 114} rx={2.5} fill="var(--nt-train)" />
              {[0, 1, 2, 3].map((j) => {
                const on = j < lit;
                const wx = x + 4 + j * 9.2;
                return (
                  <g key={j}>
                    {on && <rect x={f(wx - 1.5)} y={114.5} width={9.4} height={11} rx={2.5} fill="var(--nt-glow)" opacity={0.18} />}
                    <rect x={f(wx)} y={116} width={6.4} height={8} rx={1} fill={on ? "var(--nt-glow)" : "var(--nt-window-off)"} />
                  </g>
                );
              })}
              <rect x={x + 2} y={rail - 6} width={37} height={1.8} fill={k >= 0 ? subjColor(k) : "var(--nt-window-off)"} />
            </g>
            <Wheel x={x + 9} y={rail - 1} t={t} />
            <Wheel x={x + 32} y={rail - 1} t={t} />
            <text x={x + 20.5} y={106} textAnchor="middle" fontSize="7.5" fontWeight={i === 0 ? 800 : 500} fill={i === 0 ? "var(--nt-text)" : "var(--nt-muted)"} {...outline} strokeWidth={2}>
              {day.label}
            </text>
          </g>
        );
      })}
      <Header x={22} y={30} title="공부 열차" sub={`오늘 ${clockHm(d.todaySec)} · 객차 하나 = 하루 · 불 켜진 객차 ${litCars}/${days.length}`} running={d.running} />
    </svg>
  );
}

/** 열차 바퀴 — 바큇살이 돈다 */
function Wheel({ x, y, t }: { x: number; y: number; t?: number }) {
  const a = -flow(t, 1) * 360;
  return (
    <g>
      <circle cx={x} cy={y} r={2.4} fill="var(--nt-ink)" />
      <g transform={`rotate(${f(a)} ${x} ${y})`} stroke="var(--nt-muted)" strokeWidth={0.45} opacity={0.6}>
        <path d={`M${x - 1.9} ${y}H${x + 1.9}M${x} ${y - 1.9}V${y + 1.9}`} />
      </g>
    </g>
  );
}

// ───────────────────────── 오늘의 달 (2×2) ─────────────────────────
/** 오늘 공부한 만큼 달이 차오른다 — 12시간을 채우면 보름달 */
export function TodayMoon({ d, t }: SceneProps) {
  const id = useId().replace(/:/g, "");
  const S = 200;
  const cx = 100;
  const cy = 84;
  const r = 44;
  const p = fullness(d.todaySec);
  const full = p >= 0.999;
  const rx = r * Math.abs(1 - 2 * p);
  // 지금 시각의 하늘 (2026-12-11 사용자: "보름달 위젯이 시간에 따라 풍경이 안 바뀌어") — 낮엔 파란 하늘의 흰 낮달
  const ph = phaseOf(d.hour);
  const day = ph === "day";
  const lit = full
    ? `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx} ${cy + r}A${r} ${r} 0 1 1 ${cx} ${cy - r}Z`
    : `M${cx} ${cy - r}A${r} ${r} 0 0 1 ${cx} ${cy + r}A${f(rx)} ${r} 0 0 ${p < 0.5 ? 0 : 1} ${cx} ${cy - r}Z`;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${S} ${S}`} className="block h-auto w-full" fontFamily={SANS} role="img" aria-label="오늘의 달">
      <defs>
        <radialGradient id={`${id}glow`}>
          <stop offset="0.45" stopColor="var(--nt-moon)" stopOpacity={f(0.1 + 0.4 * p)} />
          <stop offset="1" stopColor="var(--nt-moon)" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${id}face`} cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="var(--nt-star)" />
          <stop offset="1" stopColor="var(--nt-moon)" />
        </radialGradient>
        <clipPath id={`${id}lit`}>
          <path d={lit} />
        </clipPath>
      </defs>
      <Sky id={id} hour={d.hour} w={S} h={S} starsTo={140} t={t} />
      <circle cx={cx} cy={cy} r={f(r * (full ? 2.1 : 1.8) * (1 + 0.04 * wave(t, 1)))} fill={`url(#${id}glow)`} opacity={day ? 0.45 : ph === "night" ? 1 : 0.75} />
      {/* 아직 안 찬 쪽 — 밤엔 어두운 달, 낮엔 하늘에 비치는 옅은 원 */}
      <circle cx={cx} cy={cy} r={r} fill={day ? "var(--nt-star)" : "var(--nt-moon-dark)"} fillOpacity={day ? 0.2 : ph === "night" ? 1 : 0.8} stroke="var(--nt-moon)" strokeOpacity={day ? 0.5 : 0.25} strokeWidth={0.8} />
      {p > 0.005 && (
        <g opacity={day ? 0.9 : 1}>
          <path d={lit} fill={`url(#${id}face)`} />
          <g clipPath={`url(#${id}lit)`} fill="var(--nt-moon-dark)" opacity={0.13}>
            <circle cx={86} cy={70} r={8} />
            <circle cx={114} cy={94} r={10} />
            <circle cx={92} cy={106} r={5} />
            <circle cx={118} cy={66} r={4.5} />
            <circle cx={74} cy={92} r={3.5} />
          </g>
        </g>
      )}
      {/* 구름 */}
      <g fill={day ? "var(--nt-star)" : "var(--nt-far)"} opacity={day ? 0.85 : 0.92}>
        <g transform={`translate(${f(wave(t, 1) * 4)} 0)`}>
          <ellipse cx={150} cy={118} rx={26} ry={7} />
          <ellipse cx={138} cy={112} rx={13} ry={8} />
          <ellipse cx={158} cy={110} rx={10} ry={7} />
        </g>
        <g transform={`translate(${f(wave(t, 1, 0.5) * 3)} 0)`}>
          <ellipse cx={42} cy={136} rx={22} ry={6} />
          <ellipse cx={50} cy={131} rx={11} ry={6} />
        </g>
      </g>
      <text x={cx} y={162} textAnchor="middle" fontSize="15" fontWeight={800} fill="var(--nt-text)" {...outline}>
        오늘 {clockHm(d.todaySec)}
      </text>
      <text x={cx} y={178} textAnchor="middle" fontSize="8.5" fill={full ? "var(--nt-glow)" : ph === "night" ? "var(--nt-muted)" : "var(--nt-text)"} {...outline} strokeWidth={2.4}>
        {full ? "보름달이 떴어요" : `보름달까지 ${clockHm(FULL_SEC - d.todaySec)}`}
      </text>
      {d.running && (
        <text x={cx} y={191} textAnchor="middle" fontSize="7.5" fontWeight={700} fill="var(--nt-glow)" {...outline} strokeWidth={2}>
          {d.running} 공부 중
        </text>
      )}
    </svg>
  );
}

export const SCENES = [
  { key: "city", title: "공부 도시", note: "최근 14일이 건물이 되고, 공부한 시간만큼 창문에 불이 켜져요 (창문 색 = 과목). 오늘 건물엔 빨간 불빛", wide: true, path: "/stats", C: NightCity },
  { key: "desk", title: "공부방 창가", note: "오늘 공부할수록 스탠드가 밝아지고, 오늘 공부한 과목별로 책이 쌓여요", wide: true, path: "/timer", C: StudyDesk },
  { key: "jars", title: "반딧불 병", note: "공부 20분마다 반딧불 한 마리 — 최근 7일을 유리병 7개에 모아요", wide: true, path: "/stats", C: FireflyJars },
  { key: "train", title: "공부 열차", note: "최근 7일이 객차 7량 — 많이 한 날일수록 창문에 불이 많이 켜져요 (아래 띠 = 그날 가장 많이 한 과목)", wide: true, path: "/stats", C: NightTrain },
  { key: "moon", title: "오늘의 달", note: "오늘 공부한 만큼 달이 차올라요. 12시간을 채우면 보름달", wide: false, path: "/timer", C: TodayMoon },
] as const;
export type SceneKey = (typeof SCENES)[number]["key"];
