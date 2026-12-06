/**
 * 밤 풍경 — 공부 기록을 따뜻한 그림으로 (2026-12-06, 사용자: "공부 도시 같은 새벽 감성이 좋아, 위젯 비율에 맞춰
 * 따뜻한 감성의 창의적 통계를 더. 공부하다가 보면 기분이 좋아지게").
 * 공부 도시(강가 야경) · 공부방 창가 · 반딧불 병 · 공부 열차 · 오늘의 달. 가로 그림은 400×190(위젯 4×2), 달은 200×200(2×2).
 * 통계 화면(components/scenes/SceneGallery.tsx)에 그대로 그리고, 안드로이드 위젯은 같은 그림을 PNG로 구워 넘긴다
 * (lib/sceneRaster.ts → WidgetBridge.scenes). 그래서 색은 .night-scene(globals.css)의 --nt-*·--s-* 변수만 쓴다.
 * 하늘은 지금 시각(한국)에 따라 밤·새벽·낮·노을. 무작위처럼 보이는 모양은 고정 hash라 매번 같다.
 */

import { useId } from "react";
import { clockHm, type SceneData } from "@/lib/scenes";
import { RANKED_SUBJECTS, SUBJECT_COLOR } from "@/lib/subjects";

const SANS = "Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
const f = (n: number) => +n.toFixed(2);
const hash = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const shortH = (sec: number) => (sec <= 0 ? "" : sec < 3600 ? `${Math.round(sec / 60)}m` : `${(sec / 3600).toFixed(sec >= 36000 ? 0 : 1)}h`);
const topIdx = (by: number[]) => {
  let k = -1;
  by.forEach((v, i) => {
    if (v > 0 && (k < 0 || v > by[k])) k = i;
  });
  return k;
};
const subjColor = (k: number) => SUBJECT_COLOR[RANKED_SUBJECTS[k]];

type Phase = "night" | "dawn" | "day" | "dusk";
const phaseOf = (h: number): Phase => (h >= 4 && h < 7 ? "dawn" : h >= 7 && h < 17 ? "day" : h >= 17 && h < 20 ? "dusk" : "night");

/** 하늘 그라데이션 + 별 + 달 (모든 장면 공통) */
function Sky({ id, hour, w, h, moon, starsTo }: { id: string; hour: number; w: number; h: number; moon?: { x: number; y: number; r: number }; starsTo: number }) {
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
        return <circle key={i} cx={f(4 + hash(i * 3.1) * (w - 8))} cy={f(4 + hash(i * 7.3) * starsTo)} r={f(r)} fill="var(--nt-star)" opacity={f(0.35 + hash(i * 5.9) * 0.6)} />;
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
const outline = { stroke: "var(--nt-ink)", strokeWidth: 3, strokeLinejoin: "round" as const, paintOrder: "stroke" as const, strokeOpacity: 0.55 };

function Header({ x, y, title, sub, running }: { x: number; y: number; title: string; sub: string; running?: string | null }) {
  return (
    <g>
      <text x={x} y={y} fontSize="15" fontWeight={800} fill="var(--nt-text)" {...outline}>
        {title}
      </text>
      <text x={x} y={y + 14} fontSize="8.5" fill="var(--nt-muted)" {...outline} strokeWidth={2.4}>
        {sub}
      </text>
      {running && (
        <g>
          <circle cx={x + 3} cy={y + 25} r={2.6} fill="var(--s-eng)" />
          <text x={x + 9} y={y + 28} fontSize="8.5" fontWeight={700} fill="var(--nt-glow)" {...outline} strokeWidth={2.4}>
            {running} 공부 중
          </text>
        </g>
      )}
    </g>
  );
}

// ───────────────────────── 공부 도시 (강가 야경) ─────────────────────────
const NICE_MIN = [5, 10, 15, 20, 30, 60, 90, 120, 180, 240];

/** 건물 = 최근 14일, 불 켜진 창문 = 공부한 시간(창문 색 = 과목), 강물에 비친 불빛 */
export function NightCity({ d }: { d: SceneData }) {
  const id = useId().replace(/:/g, "");
  const W = 400;
  const H = 190;
  const ground = 146;
  const days = d.days;
  const n = Math.max(1, days.length);
  const slot = (W - 40) / n;
  const bw = slot * 0.74;
  const cols = bw >= 14 ? 3 : 2;
  const cell = 6.2;
  const rowsMax = Math.floor((ground - 64) / cell);
  const max = Math.max(1, ...days.map((x) => x.total));
  const need = max / 60 / (cols * rowsMax);
  const unit = NICE_MIN.find((m) => m >= need) ?? Math.ceil(need / 60) * 60;
  const blds = days.map((day, i) => {
    const lit = Math.round(day.total / 60 / unit);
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
    return { day, i, x, h, y: ground - h, rows, lights, today: i === days.length - 1 };
  });
  const far = Array.from({ length: 26 }, (_, i) => ({ x: i * 16 - 4 + hash(i * 2.3) * 6, w: 12 + hash(i * 4.1) * 14, h: 18 + hash(i * 9.7) * 34 }));
  const building = (b: (typeof blds)[number], refl: boolean) => (
    <g key={`${refl ? "r" : "b"}${b.i}`}>
      {!refl && b.today && (
        <g>
          <path d={`M${f(b.x + bw / 2)} ${f(b.y)}V${f(b.y - 12)}`} stroke="var(--nt-muted)" strokeWidth={0.8} />
          <circle cx={f(b.x + bw / 2)} cy={f(b.y - 13)} r={4} fill="var(--nt-red)" opacity={0.25} />
          <circle cx={f(b.x + bw / 2)} cy={f(b.y - 13)} r={1.7} fill="var(--nt-red)" />
        </g>
      )}
      {!refl && hash(b.day.day * 1.3) > 0.55 && <rect x={f(b.x + bw * 0.22)} y={f(b.y - 4)} width={f(bw * 0.4)} height={4} fill="var(--nt-building)" />}
      <rect x={f(b.x)} y={f(b.y)} width={f(bw)} height={f(b.h)} fill="var(--nt-building)" stroke="var(--nt-building-edge)" strokeWidth={0.6} />
      {Array.from({ length: b.rows * cols }, (_, j) => {
        const row = Math.floor(j / cols);
        const col = j % cols;
        const ww = (bw - 3) / cols;
        const wx = b.x + 1.5 + col * ww + ww * 0.2;
        const wy = ground - 3 - (row + 1) * cell + cell * 0.25;
        const c = b.lights.get(j);
        return (
          <g key={j}>
            {c && !refl && <rect x={f(wx - 1)} y={f(wy - 1)} width={f(ww * 0.6 + 2)} height={f(cell * 0.55 + 2)} fill={c} opacity={0.22} />}
            <rect x={f(wx)} y={f(wy)} width={f(ww * 0.6)} height={f(cell * 0.55)} fill={c ?? "var(--nt-window-off)"} opacity={c ? 1 : 0.8} />
          </g>
        );
      })}
    </g>
  );
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" fontFamily={SANS} role="img" aria-label="공부 도시">
      <defs>
        <clipPath id={`${id}water`}>
          <rect x={0} y={ground} width={W} height={H - ground} />
        </clipPath>
      </defs>
      <Sky id={id} hour={d.hour} w={W} h={H} moon={{ x: 352, y: 32, r: 12 }} starsTo={ground - 50} />
      {far.map((b, i) => (
        <rect key={i} x={f(b.x)} y={f(ground - b.h)} width={f(b.w)} height={f(b.h)} fill="var(--nt-far)" />
      ))}
      {blds.map((b) => building(b, false))}
      {/* 강물과 비친 불빛 */}
      <rect x={0} y={ground} width={W} height={H - ground} fill="var(--nt-ink)" opacity={0.72} />
      <g clipPath={`url(#${id}water)`} opacity={0.4}>
        <g transform={`translate(0 ${ground * 2 + 1}) scale(1 -1)`}>{blds.map((b) => building(b, true))}</g>
      </g>
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={`M${f(hash(i * 3.3) * 60 - 20)} ${ground + 4 + i * 4.6}H${W}`} stroke="var(--nt-ink)" strokeWidth={1.4} strokeDasharray={`${f(18 + hash(i) * 40)} ${f(6 + hash(i * 2) * 14)}`} opacity={0.75} />
      ))}
      <rect x={0} y={ground} width={W} height={0.8} fill="var(--nt-building-edge)" />
      <Header x={22} y={30} title={`오늘 ${clockHm(d.todaySec)}`} sub={`최근 14일 · 창문 하나 = ${unit >= 60 ? `${unit / 60}시간` : `${unit}분`}`} running={d.running} />
    </svg>
  );
}

// ───────────────────────── 공부방 창가 ─────────────────────────
/** 창밖 밤하늘, 오늘 공부할수록 밝아지는 스탠드, 이번 주 과목별로 쌓인 책, 메모지에 오늘 시간 */
export function StudyDesk({ d }: { d: SceneData }) {
  const id = useId().replace(/:/g, "");
  const W = 400;
  const H = 190;
  const desk = 142;
  const lv = d.running ? 1 : Math.min(1, d.todaySec / Math.max(d.avg14, 7200));
  const order = RANKED_SUBJECTS.map((s, k) => ({ s, k, v: d.weekBy[k] })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const books: ((typeof order)[number] & { h: number; w: number; x: number; y: number })[] = [];
  for (let i = 0, y = desk; i < order.length; i++) {
    const b = order[i];
    const h = 5 + (34 * b.v) / Math.max(1, d.weekSec);
    y -= h;
    books.push({ ...b, h, w: 64 + hash(b.k * 7.1) * 18, x: 222 + hash(b.k * 3.7 + i) * 8, y });
  }
  const hh = Math.floor(Math.round(d.todaySec / 60) / 60);
  const mm = Math.round(d.todaySec / 60) % 60;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" fontFamily={SANS} role="img" aria-label="공부방 창가">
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
      <rect x={0} y={0} width={W} height={H} fill={`url(#${id}wall)`} />
      {/* 창밖 */}
      <g clipPath={`url(#${id}win)`}>
        <Sky id={id} hour={d.hour} w={W} h={130} moon={{ x: 140, y: 42, r: 10 }} starsTo={80} />
        {Array.from({ length: 14 }, (_, i) => {
          const bx = 20 + i * 11 + hash(i * 5.1) * 3;
          const bh = 10 + hash(i * 8.3) * 26;
          return (
            <g key={i}>
              <rect x={f(bx)} y={f(126 - bh)} width={f(8 + hash(i) * 5)} height={f(bh)} fill="var(--nt-far)" />
              {hash(i * 2.9) > 0.45 && <rect x={f(bx + 2)} y={f(126 - bh + 4 + hash(i * 6.1) * (bh - 8))} width={1.6} height={1.6} fill="var(--nt-glow)" opacity={0.85} />}
            </g>
          );
        })}
      </g>
      <rect x={26} y={18} width={146} height={108} rx={2} fill="none" stroke="var(--nt-wood)" strokeWidth={5} />
      <path d="M99 18V126M26 70H172" stroke="var(--nt-wood)" strokeWidth={3.5} />
      <rect x={18} y={125} width={162} height={7} rx={1.5} fill="var(--nt-wood)" />
      {/* 커튼 */}
      <path d="M8 9H192" stroke="var(--nt-wood-2)" strokeWidth={3} strokeLinecap="round" />
      <path d="M12 10C30 46 18 92 36 134L12 134Z" fill="var(--nt-curtain)" />
      <path d="M190 10C174 48 186 92 170 134L190 134Z" fill="var(--nt-curtain)" opacity={0.85} />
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
          이번 주 {clockHm(d.weekSec)}
        </text>
      </g>
      {/* 따뜻한 방 공기 */}
      <rect x={0} y={0} width={W} height={H} fill={`url(#${id}warm)`} />
      {/* 책상 */}
      <rect x={0} y={desk} width={W} height={H - desk} fill="var(--nt-wood-2)" />
      <rect x={0} y={desk} width={W} height={5} fill="var(--nt-wood)" />
      {/* 머그컵과 김 */}
      <g>
        {[0, 1, 2].map((i) => (
          <path key={i} d={`M${184 + i * 4} 122c-3 -6 3 -9 0 -15s3 -9 0 -14`} fill="none" stroke="var(--nt-muted)" strokeWidth={1.1} strokeLinecap="round" opacity={0.35} />
        ))}
        <rect x={180} y={126} width={16} height={16} rx={2.5} fill="var(--nt-curtain)" />
        <path d="M196 130a4 4 0 0 1 0 8" fill="none" stroke="var(--nt-curtain)" strokeWidth={2} />
      </g>
      {/* 이번 주 책 더미 */}
      {books.length === 0 && (
        <text x={250} y={desk - 6} textAnchor="middle" fontSize="8" fill="var(--nt-muted)">
          이번 주 첫 책을 펼쳐 볼까요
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
      <circle cx={324} cy={84} r={4.5} fill="var(--nt-glow)" opacity={f(0.35 + 0.65 * lv)} />
    </svg>
  );
}

// ───────────────────────── 반딧불 병 ─────────────────────────
/** 최근 7일을 유리병 7개에 — 공부 20분마다 반딧불 한 마리. 오늘 병은 뚜껑이 열려 몇 마리가 날아오른다 */
export function FireflyJars({ d }: { d: SceneData }) {
  const id = useId().replace(/:/g, "");
  const W = 400;
  const H = 190;
  const shelf = 150;
  const days = d.days.slice(-7);
  const slot = 364 / Math.max(1, days.length);
  const total = Math.round(d.weekSec / 1200);
  const pines = Array.from({ length: 30 }, (_, i) => ({ x: i * 14 - 6 + hash(i * 1.9) * 8, h: 26 + hash(i * 6.7) * 40 }));
  const fly = (x: number, y: number, k: string, bright = 1) => (
    <g key={k}>
      <circle cx={f(x)} cy={f(y)} r={5} fill={`url(#${id}fly)`} opacity={bright} />
      <circle cx={f(x)} cy={f(y)} r={1.15} fill="var(--nt-star)" />
    </g>
  );
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" fontFamily={SANS} role="img" aria-label="반딧불 병">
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
      <Sky id={id} hour={d.hour} w={W} h={H} moon={{ x: 356, y: 30, r: 11 }} starsTo={90} />
      {pines.map((p, i) => (
        <path key={i} d={`M${f(p.x)} ${shelf}L${f(p.x + 9)} ${f(shelf - p.h)}L${f(p.x + 18)} ${shelf}Z`} fill={i % 3 ? "var(--nt-far)" : "var(--nt-near)"} />
      ))}
      {/* 숲에 흩어진 반딧불 */}
      {Array.from({ length: 12 }, (_, i) => fly(10 + hash(i * 4.4) * 380, 70 + hash(i * 8.8) * 70, `bg${i}`, 0.35))}
      <rect x={0} y={shelf} width={W} height={H - shelf} fill="var(--nt-ink)" />
      {Array.from({ length: 60 }, (_, i) => {
        const x = i * 6.8 + hash(i) * 4;
        return <path key={i} d={`M${f(x)} ${H}q1 -8 ${f(-2 + hash(i * 3) * 4)} -${f(10 + hash(i * 5) * 10)}`} stroke="var(--nt-near)" strokeWidth={1.4} fill="none" />;
      })}
      <rect x={14} y={shelf} width={372} height={6} rx={1.5} fill="var(--nt-wood)" />
      {days.map((day, i) => {
        const cx = 18 + slot * (i + 0.5);
        const n = Math.min(44, Math.round(day.total / 1200));
        const today = i === days.length - 1;
        const top = shelf - 54;
        return (
          <g key={day.day}>
            {n > 0 && <circle cx={f(cx)} cy={shelf - 26} r={f(24 + n * 0.5)} fill={`url(#${id}jarglow)`} opacity={Math.min(1, 0.3 + n / 25)} />}
            {Array.from({ length: n }, (_, j) => fly(cx - 13 + hash(day.day * 0.37 + j * 1.31) * 26, top + 6 + hash(day.day * 0.71 + j * 2.17) * 44, `f${j}`))}
            {today &&
              n > 0 &&
              [0, 1, 2].map((j) => fly(cx + Math.sin(j * 2.1) * 9 + j * 3, top - 14 - j * 13, `e${j}`))}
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
      <Header x={20} y={28} title={`반딧불 ${total}마리`} sub="최근 7일 · 공부 20분마다 한 마리" running={d.running} />
    </svg>
  );
}

// ───────────────────────── 공부 열차 ─────────────────────────
/** 최근 7일이 객차 7량 — 공부한 만큼 창문에 불이 켜진 밤 열차가 다리를 건넌다. 기관차 바로 뒤가 오늘 */
export function NightTrain({ d }: { d: SceneData }) {
  const id = useId().replace(/:/g, "");
  const W = 400;
  const H = 190;
  const rail = 136;
  const days = d.days.slice(-7).reverse(); // 오늘이 앞
  const max = Math.max(1, ...days.map((x) => x.total));
  const litCars = days.filter((x) => x.total > 0).length;
  const ridge = (seed: number, base: number, amp: number, step: number) => {
    let p = `M0 ${H}L0 ${base}`;
    for (let x = 0; x <= W + step; x += step) p += `L${x} ${f(base - hash(seed + x * 0.13) * amp)}`;
    return p + `L${W} ${H}Z`;
  };
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" fontFamily={SANS} role="img" aria-label="공부 열차">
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
      <Sky id={id} hour={d.hour} w={W} h={H} moon={{ x: 330, y: 34, r: 12 }} starsTo={80} />
      <path d={ridge(1, 104, 38, 22)} fill="var(--nt-far)" />
      <path d={ridge(7, 128, 22, 16)} fill="var(--nt-near)" />
      {/* 호수와 다리 */}
      <rect x={0} y={rail + 6} width={W} height={H - rail - 6} fill="var(--nt-ink)" opacity={0.85} />
      {days.map((day, i) => {
        if (!day.total) return null;
        const x = 68 + i * 44;
        return <rect key={`rf${i}`} x={x + 6} y={f(rail + 20 + hash(i) * 14)} width={26} height={1.6} rx={0.8} fill="var(--nt-glow)" opacity={f(0.15 + 0.35 * (day.total / max))} />;
      })}
      <rect x={0} y={rail + 1} width={W} height={5} fill="var(--nt-ink)" />
      {Array.from({ length: 11 }, (_, i) => (
        <path key={i} d={`M${i * 40} ${H}V${rail + 18}Q${i * 40 + 20} ${rail + 5} ${i * 40 + 40} ${rail + 18}V${H}`} fill="none" stroke="var(--nt-building-edge)" strokeWidth={4} opacity={0.35} />
      ))}
      <path d={`M0 ${rail}H${W}`} stroke="var(--nt-muted)" strokeWidth={0.8} opacity={0.5} />
      {/* 연기 */}
      {[
        [38, 97, 5, 0.55],
        [46, 88, 7, 0.45],
        [57, 80, 9, 0.36],
        [72, 74, 11, 0.27],
        [92, 70, 13, 0.18],
        [116, 68, 15, 0.1],
      ].map(([x, y, r, o], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill={`url(#${id}smoke)`} opacity={o} />
      ))}
      {/* 기관차 */}
      <polygon points={`24,124 0,${rail - 26} 0,${rail + 4}`} fill={`url(#${id}beam)`} />
      <path d={`M24 ${rail - 2}V118q0 -6 8 -6h22v${rail - 2 - 112}Z`} fill="var(--nt-train)" />
      <rect x={50} y={104} width={16} height={rail - 106} rx={2} fill="var(--nt-train-roof)" />
      <rect x={54} y={109} width={8} height={7} fill="var(--nt-glow)" />
      <rect x={34} y={102} width={6} height={10} fill="var(--nt-train-roof)" />
      <circle cx={26} cy={123} r={2.4} fill="var(--nt-glow)" />
      {/* 객차 */}
      {days.map((day, i) => {
        const x = 68 + i * 44;
        const lit = day.total > 0 ? Math.max(1, Math.round((4 * day.total) / max)) : 0;
        const k = topIdx(day.by);
        return (
          <g key={day.day}>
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
            <circle cx={x + 9} cy={rail - 1} r={2.4} fill="var(--nt-ink)" />
            <circle cx={x + 32} cy={rail - 1} r={2.4} fill="var(--nt-ink)" />
            <text x={x + 20.5} y={106} textAnchor="middle" fontSize="7.5" fontWeight={i === 0 ? 800 : 500} fill={i === 0 ? "var(--nt-text)" : "var(--nt-muted)"} {...outline} strokeWidth={2}>
              {day.label}
            </text>
          </g>
        );
      })}
      <Header x={22} y={30} title="공부 열차" sub={`불 켜진 객차 ${litCars}/${days.length} · 최근 7일 ${clockHm(d.weekSec)}`} running={d.running} />
    </svg>
  );
}

// ───────────────────────── 오늘의 달 (2×2) ─────────────────────────
/** 오늘 공부한 만큼 달이 차오른다 — 최근 평균(없으면 2시간)을 채우면 보름달 */
export function TodayMoon({ d }: { d: SceneData }) {
  const id = useId().replace(/:/g, "");
  const S = 200;
  const cx = 100;
  const cy = 84;
  const r = 44;
  const target = d.avg14 > 0 ? d.avg14 : 7200;
  const p = Math.min(1, d.todaySec / target);
  const full = p >= 0.999;
  const rx = r * Math.abs(1 - 2 * p);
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
      <Sky id={id} hour={d.hour} w={S} h={S} starsTo={140} />
      <circle cx={cx} cy={cy} r={r * (full ? 2.1 : 1.8)} fill={`url(#${id}glow)`} />
      <circle cx={cx} cy={cy} r={r} fill="var(--nt-moon-dark)" stroke="var(--nt-moon)" strokeOpacity={0.25} strokeWidth={0.8} />
      {p > 0.005 && (
        <g>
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
      <g fill="var(--nt-far)" opacity={0.92}>
        <ellipse cx={150} cy={118} rx={26} ry={7} />
        <ellipse cx={138} cy={112} rx={13} ry={8} />
        <ellipse cx={158} cy={110} rx={10} ry={7} />
        <ellipse cx={42} cy={136} rx={22} ry={6} />
        <ellipse cx={50} cy={131} rx={11} ry={6} />
      </g>
      <text x={cx} y={162} textAnchor="middle" fontSize="15" fontWeight={800} fill="var(--nt-text)" {...outline}>
        오늘 {clockHm(d.todaySec)}
      </text>
      <text x={cx} y={178} textAnchor="middle" fontSize="8.5" fill={full ? "var(--nt-glow)" : "var(--nt-muted)"} {...outline} strokeWidth={2.4}>
        {full ? "보름달이 떴어요" : `보름달까지 ${clockHm(target - d.todaySec)}`}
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
  { key: "desk", title: "공부방 창가", note: "오늘 공부할수록 스탠드가 밝아지고, 이번 주 과목별로 책이 쌓여요", wide: true, path: "/timer", C: StudyDesk },
  { key: "jars", title: "반딧불 병", note: "공부 20분마다 반딧불 한 마리 — 최근 7일을 유리병 7개에 모아요", wide: true, path: "/stats", C: FireflyJars },
  { key: "train", title: "공부 열차", note: "최근 7일이 객차 7량 — 많이 한 날일수록 창문에 불이 많이 켜져요 (아래 띠 = 그날 가장 많이 한 과목)", wide: true, path: "/stats", C: NightTrain },
  { key: "moon", title: "오늘의 달", note: "오늘 공부한 만큼 달이 차올라요. 최근 평균을 채우면 보름달", wide: false, path: "/timer", C: TodayMoon },
] as const;
export type SceneKey = (typeof SCENES)[number]["key"];
