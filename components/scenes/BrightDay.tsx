/**
 * 낮 풍경 후보 11장 (2026-12-06, 사용자: "너무 밤만 있으니까 우울하다. 낮도 하고 새벽도 하고 더욱 다양한 테마로").
 * 규칙은 밤 풍경과 같다 — 가로 400×190·정사각 200×200, 색은 .night-scene의 --dy-*·--nt-*·--s-*만, 움직임은 t(kit.tsx).
 */

import { useId, useMemo, type ComponentType } from "react";
import { clockHm, type SceneData } from "@/lib/scenes";
import { RANKED_SUBJECTS } from "@/lib/subjects";
import { BrightSky, Cloud, Header, SH, SQ, SW, TAU, f, flow, hash, shortH, subjColor, svgAttrs, todayLevel, todayRatio, topIdx, unitColors, wave } from "@/components/scenes/kit";

type P = { d: SceneData; t?: number };
const SHORT = ["국", "영", "수", "사", "과", "역"];

/** 낮 하늘 + 먼 언덕 + 풀밭 (여러 장면 공통 바탕) */
function Meadow({ id, t, ground = 150, sun = { x: 360, y: 34, r: 14 } }: { id: string; t?: number; ground?: number; sun?: { x: number; y: number; r: number } }) {
  return (
    <>
      <BrightSky id={id} light="day" w={SW} h={SH} sun={sun} clouds={3} t={t} />
      <path d={`M0 ${ground}V${ground - 30}Q70 ${ground - 52} 150 ${ground - 32}T300 ${ground - 36}T400 ${ground - 44}V${ground}Z`} fill="var(--dy-hill-far)" />
      <path d={`M0 ${ground + 4}V${ground - 14}Q90 ${ground - 32} 190 ${ground - 16}T400 ${ground - 18}V${ground + 4}Z`} fill="var(--dy-hill)" />
      <rect x={0} y={ground} width={SW} height={SH - ground} fill="var(--dy-grass)" />
    </>
  );
}

// ───────────────────────── 낮 1. 벚꽃길 ─────────────────────────
/** 최근 7일이 벚나무 7그루 — 많이 한 날일수록 꽃이 풍성하다(안 한 날은 빈 가지). 꽃잎이 흩날린다 */
function Cherry({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const days = d.days.slice(-7);
  const max = Math.max(3600, ...days.map((x) => x.total));
  const ground = 158;
  const trees = useMemo(
    () =>
      days.map((day, i) => {
        const x = 42 + i * 53;
        const v = day.total / max;
        const top = i < 3 ? 76 : 58;
        const crown = Array.from({ length: Math.round(4 + v * 10) }, (_, j) => ({
          x: x + (hash(i * 7 + j * 1.3) - 0.5) * (22 + v * 26),
          y: ground - 46 - hash(i * 3 + j * 2.1) * (ground - 46 - top - 14) * (0.5 + v * 0.5),
          r: 8 + hash(i + j * 0.7) * 6 * (0.6 + v),
        }));
        return { x, v, crown, label: day.label };
      }),
    [days, max],
  );
  const total = days.filter((x) => x.total > 0).length;
  return (
    <svg {...svgAttrs("벚꽃길")}>
      <Meadow id={id} t={t} ground={ground} />
      <path d={`M0 ${ground + 12}Q200 ${ground + 4} 400 ${ground + 12}V${ground + 22}Q200 ${ground + 14} 0 ${ground + 22}Z`} fill="var(--dy-sand)" />
      {trees.map((tr, i) => (
        <g key={i}>
          <path d={`M${tr.x} ${ground + 6}L${tr.x - 2} ${ground - 40}M${tr.x - 2} ${ground - 30}l-12 -14M${tr.x - 1} ${ground - 38}l10 -16`} stroke="var(--dy-wood-2)" strokeWidth={3.4} strokeLinecap="round" fill="none" />
          <g transform={`translate(${f(wave(t, 1, i * 0.11) * 1.2)} 0)`}>
            {tr.crown.map((c, j) => (
              <circle key={j} cx={f(c.x)} cy={f(c.y)} r={f(c.r)} fill={j % 3 === 0 ? "var(--dy-pink-2)" : "var(--dy-pink)"} opacity={0.95} />
            ))}
          </g>
          <text x={tr.x} y={186} textAnchor="middle" fontSize="8" fill="var(--dy-ink)" opacity={0.75}>
            {tr.label}
          </text>
        </g>
      ))}
      {/* 흩날리는 꽃잎 — 많이 핀 나무에서 더 많이 */}
      {trees.flatMap((tr, i) =>
        Array.from({ length: Math.round(tr.v * 5) }, (_, j) => {
          const u = flow(t, 1, hash(i * 9 + j * 3.7));
          const x = tr.x + 10 + u * 46 + wave(t, 2, j * 0.3) * 4;
          const y = ground - 60 + u * 78;
          return <ellipse key={`${i}-${j}`} cx={f(x)} cy={f(y)} rx={2.2} ry={1.3} fill="var(--dy-pink-2)" transform={`rotate(${f(u * 360)} ${f(x)} ${f(y)})`} opacity={f(Math.sin(Math.PI * u))} />;
        }),
      )}
      <Header x={20} y={28} title={`벚꽃 ${total}그루 활짝`} sub="최근 7일 · 많이 한 날일수록 풍성하게" running={d.running} tone="day" />
    </svg>
  );
}

// ───────────────────────── 낮 2. 해바라기 밭 ─────────────────────────
/** 최근 14일이 해바라기 14송이 — 키 = 그날 공부. 오늘 꽃 곁에 꿀벌이 맴돈다 */
function Sunflowers({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const days = d.days;
  const max = Math.max(3600, ...days.map((x) => x.total));
  const ground = 170;
  return (
    <svg {...svgAttrs("해바라기 밭")}>
      <Meadow id={id} t={t} ground={ground} sun={{ x: 372, y: 30, r: 13 }} />
      {/* 뒤쪽 해바라기 밭 */}
      {Array.from({ length: 30 }, (_, i) => (
        <circle key={i} cx={f(6 + i * 13.5)} cy={f(ground - 22 - hash(i * 2.2) * 8)} r={4} fill="var(--dy-sun)" opacity={0.55} />
      ))}
      {days.map((day, i) => {
        const x = 22 + i * 27.5;
        const v = day.total / max;
        const h = day.total > 0 ? 24 + v * (i < 5 ? 66 : 94) : 10;
        const top = ground - h;
        const sway = wave(t, 1, i * 0.07) * 3;
        const r = day.total > 0 ? 5 + v * 5 : 0;
        return (
          <g key={i}>
            <path d={`M${x} ${ground}Q${f(x + sway * 0.3)} ${f(ground - h / 2)} ${f(x + sway)} ${f(top)}`} stroke="var(--dy-leaf)" strokeWidth={2} fill="none" />
            <path d={`M${x} ${f(ground - h * 0.4)}q-8 -6 -12 0q6 4 12 0`} fill="var(--dy-grass-2)" />
            {r > 0 ? (
              <g transform={`translate(${f(x + sway)} ${f(top)}) rotate(${f(sway * 3)})`}>
                {Array.from({ length: 12 }, (_, j) => (
                  <ellipse key={j} cx={0} cy={f(-r - 2)} rx={f(r * 0.36)} ry={f(r * 0.62)} fill="var(--dy-sun)" transform={`rotate(${j * 30})`} />
                ))}
                <circle r={f(r)} fill="var(--dy-wood-2)" />
                <circle r={f(r * 0.6)} fill="var(--dy-wood)" opacity={0.6} />
              </g>
            ) : (
              <circle cx={f(x + sway)} cy={f(top)} r={2.4} fill="var(--dy-grass-2)" />
            )}
            {i % 2 === 1 && (
              <text x={x} y={186} textAnchor="middle" fontSize="7" fill="var(--dy-ink)" opacity={0.7}>
                {day.label}
              </text>
            )}
          </g>
        );
      })}
      {/* 꿀벌 — 오늘 꽃 둘레를 8자로 */}
      {d.todaySec > 0 &&
        (() => {
          const i = days.length - 1;
          const v = days[i].total / max;
          const cx = 22 + i * 27.5;
          const cy = ground - (24 + v * 94);
          const a = (t ?? 0.1) * TAU;
          const bx = cx + Math.sin(a) * 16;
          const by = cy - 6 + Math.sin(a * 2) * 6;
          return (
            <g transform={`translate(${f(bx)} ${f(by)})`}>
              <ellipse cx={-1} cy={-3} rx={2.6} ry={1.8} fill="var(--dy-cloud)" opacity={f(0.6 + 0.4 * wave(t, 8))} />
              <ellipse cx={0} cy={0} rx={3.4} ry={2.4} fill="var(--dy-sun)" />
              <path d="M-1 -2.2v4.4M1.2 -2.2v4.4" stroke="var(--dy-ink)" strokeWidth={0.9} />
            </g>
          );
        })()}
      <Header x={20} y={28} title={`오늘 ${clockHm(d.todaySec)}`} sub="해바라기 14송이 = 최근 14일 · 키 = 그날 공부" running={d.running} tone="day" />
    </svg>
  );
}

// ───────────────────────── 낮 3. 과목 텃밭 ─────────────────────────
/** 과목마다 밭 한 이랑 — 최근 7일 1시간마다 한 포기씩 자라고, 열매 색 = 과목. 물뿌리개가 오늘 가장 많이 한 과목에 물을 준다 */
function Garden({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const ground = 158;
  const hours = d.weekBy.map((s) => s / 3600);
  const tk = topIdx(d.todayBy);
  return (
    <svg {...svgAttrs("과목 텃밭")}>
      <Meadow id={id} t={t} ground={120} />
      <rect x={0} y={120} width={SW} height={70} fill="var(--dy-grass)" />
      {/* 울타리 */}
      {Array.from({ length: 21 }, (_, i) => (
        <rect key={i} x={i * 20} y={104} width={5} height={20} rx={2} fill="var(--dy-cream)" />
      ))}
      <rect x={0} y={109} width={SW} height={3} fill="var(--dy-cream)" />
      <rect x={0} y={117} width={SW} height={3} fill="var(--dy-cream)" />
      {RANKED_SUBJECTS.map((s, k) => {
        const x0 = 14 + k * 64;
        const plants = Math.min(4, Math.ceil(hours[k]));
        const grow = Math.min(1, hours[k] / 6);
        return (
          <g key={s}>
            <path d={`M${x0} ${ground}h56l-4 10h-48Z`} fill="var(--dy-earth)" />
            <ellipse cx={x0 + 28} cy={ground} rx={28} ry={4} fill="var(--dy-wood)" />
            {Array.from({ length: plants }, (_, j) => {
              const px = x0 + 8 + j * 13.3;
              const ph = 12 + grow * 34 * (0.7 + hash(k * 5 + j) * 0.3);
              const sw = wave(t, 1, k * 0.1 + j * 0.05) * 2;
              return (
                <g key={j}>
                  <path d={`M${px} ${ground}Q${f(px + sw * 0.3)} ${f(ground - ph / 2)} ${f(px + sw)} ${f(ground - ph)}`} stroke="var(--dy-leaf)" strokeWidth={1.6} fill="none" />
                  <path d={`M${px} ${f(ground - ph * 0.45)}q-6 -5 -9 0q5 3 9 0M${px} ${f(ground - ph * 0.6)}q6 -5 9 0q-5 3 -9 0`} fill="var(--dy-grass-2)" />
                  <circle cx={f(px + sw)} cy={f(ground - ph)} r={f(2.6 + grow * 2.4)} fill={subjColor(k)} />
                  <circle cx={f(px + sw - 1)} cy={f(ground - ph - 1)} r={1} fill="var(--dy-cloud)" opacity={0.7} />
                </g>
              );
            })}
            {plants === 0 && <path d={`M${x0 + 28} ${ground - 1}q-3 -4 -6 -3q2 3 6 3Zm0 0q3 -5 6 -4q-2 4 -6 4Z`} fill="var(--dy-grass-2)" />}
            <rect x={x0 + 18} y={174} width={20} height={11} rx={2} fill="var(--dy-cream)" />
            <text x={x0 + 28} y={182.5} textAnchor="middle" fontSize="7.5" fontWeight={700} fill="var(--dy-ink)">
              {s}
            </text>
            <text x={x0 + 50} y={183} textAnchor="middle" fontSize="6.5" fill="var(--dy-ink)" opacity={0.7}>
              {shortH(d.weekBy[k])}
            </text>
          </g>
        );
      })}
      {/* 물뿌리개 */}
      {tk >= 0 &&
        (() => {
          const x = 14 + tk * 64 + 46;
          return (
            <g>
              <g transform={`translate(${x} 86) rotate(${f(24 + wave(t, 1) * 3)})`}>
                <rect x={-8} y={-7} width={16} height={13} rx={3} fill="var(--dy-roof)" />
                <path d="M8 -2L20 -10" stroke="var(--dy-roof)" strokeWidth={3} strokeLinecap="round" />
                <path d="M-6 -7q6 -9 12 0" stroke="var(--dy-roof)" strokeWidth={2} fill="none" />
              </g>
              {Array.from({ length: 7 }, (_, i) => {
                const u = flow(t, 2, i / 7);
                return <circle key={i} cx={f(x + 12 - (i % 3) * 3 - u * 4)} cy={f(98 + u * 52)} r={1.1} fill="var(--dy-water)" opacity={f(1 - u * 0.6)} />;
              })}
            </g>
          );
        })()}
      {/* 나비 */}
      {(() => {
        const a = (t ?? 0.3) * TAU;
        const bx = 250 + Math.sin(a) * 60;
        const by = 70 + Math.sin(a * 2) * 12;
        const w = 0.4 + 0.6 * Math.abs(wave(t, 6));
        return (
          <g transform={`translate(${f(bx)} ${f(by)})`}>
            <ellipse cx={-3} cy={0} rx={f(3.6 * w)} ry={3} fill="var(--dy-pink-2)" />
            <ellipse cx={3} cy={0} rx={f(3.6 * w)} ry={3} fill="var(--dy-pink-2)" />
            <rect x={-0.6} y={-3} width={1.2} height={6} fill="var(--dy-ink)" />
          </g>
        );
      })()}
      <Header x={20} y={28} title={`이번 주 텃밭 ${shortH(d.weekSec) || "0h"}`} sub="최근 7일 · 1시간마다 한 포기 · 열매 = 과목" running={d.running} tone="day" />
    </svg>
  );
}

// ───────────────────────── 낮 4. 여름 바다 ─────────────────────────
/** 모래성이 오늘 공부한 만큼 높아진다(탑 = 오늘 한 과목). 모래 위 발자국 = 연속 공부한 날. 파도가 밀려왔다 빠진다 */
function Beach({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const lv = todayRatio(d);
  const sea = 96;
  const subj = d.todayBy.map((v, k) => ({ v, k })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const shore = (u: number) => 132 + wave(t, 1) * 4 + Math.sin(u * 0.03) * 3;
  const steps = Math.min(14, d.streak);
  const castleX = 300;
  return (
    <svg {...svgAttrs("여름 바다")}>
      <defs>
        <linearGradient id={`${id}sea`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--dy-water-2)" />
          <stop offset="1" stopColor="var(--dy-water)" />
        </linearGradient>
      </defs>
      <BrightSky id={id} light="day" w={SW} h={SH} sun={{ x: 200, y: 30, r: 13 }} clouds={3} t={t} />
      <rect x={0} y={sea} width={SW} height={60} fill={`url(#${id}sea)`} />
      {Array.from({ length: 5 }, (_, i) => (
        <path key={i} d={`M-40 ${sea + 8 + i * 8}H${SW}`} stroke="var(--dy-cloud)" strokeOpacity={0.4} strokeWidth={1} strokeDasharray={`${12 + i * 3} ${26 + i * 4}`} strokeDashoffset={f(flow(t, 1) * (38 + i * 7) * (i % 2 ? 1 : -1))} />
      ))}
      {/* 멀리 돛단배 */}
      <g transform={`translate(${f(90 + wave(t, 1) * 3)} ${f(sea + 2 + wave(t, 2) * 0.8)})`}>
        <path d="M-10 0H10L7 4H-7Z" fill="var(--dy-roof)" />
        <path d="M0 -1V-18L10 -2Z" fill="var(--dy-cloud)" />
      </g>
      {/* 모래 + 파도 */}
      <path d={`M0 ${SH}V${f(shore(0))}` + Array.from({ length: 21 }, (_, i) => `L${i * 20} ${f(shore(i * 20))}`).join("") + `V${SH}Z`} fill="var(--dy-sand)" />
      <path d={`M0 ${f(shore(0) - 2)}` + Array.from({ length: 21 }, (_, i) => `L${i * 20} ${f(shore(i * 20) - 2 + Math.sin(i * 1.7) * 1.5)}`).join("")} stroke="var(--dy-cloud)" strokeWidth={2.4} fill="none" opacity={0.9} />
      {/* 발자국 = 연속 */}
      {Array.from({ length: steps }, (_, i) => {
        const x = 30 + i * 17;
        const y = 168 + (i % 2 ? -4 : 4) - i * 0.6;
        return <ellipse key={i} cx={x} cy={f(y)} rx={3.2} ry={1.8} fill="var(--dy-earth)" opacity={0.55} />;
      })}
      {/* 모래성 */}
      <g>
        <rect x={castleX - 34} y={f(166 - 10 - lv * 14)} width={68} height={f(14 + lv * 14)} fill="var(--dy-earth)" />
        {[-34, -20, -6, 8, 22].map((x) => (
          <rect key={x} x={castleX + x} y={f(166 - 14 - lv * 14)} width={7} height={5} fill="var(--dy-earth)" />
        ))}
        {subj.slice(0, 4).map((s, i) => {
          const tx = castleX + [-22, 14, -4, 26][i] - 7;
          const th = 14 + (s.v / subj[0].v) * 30 * lv;
          const ty = 166 - 10 - lv * 14 - th;
          return (
            <g key={s.k}>
              <rect x={tx} y={f(ty)} width={14} height={f(th)} fill="var(--dy-earth)" />
              <path d={`M${tx - 2} ${f(ty)}L${tx + 7} ${f(ty - 9)}L${tx + 16} ${f(ty)}Z`} fill="var(--dy-wood)" />
              <line x1={tx + 7} y1={f(ty - 9)} x2={tx + 7} y2={f(ty - 19)} stroke="var(--dy-wood-2)" strokeWidth={0.9} />
              <path d={`M${tx + 7} ${f(ty - 19)}l${f(8 + wave(t, 3, i * 0.2) * 1.5)} 2.5l${f(-8 - wave(t, 3, i * 0.2) * 1.5)} 2.5Z`} fill={subjColor(s.k)} />
              <rect x={tx + 5} y={f(ty + th * 0.4)} width={4} height={5} rx={2} fill="var(--dy-wood-2)" opacity={0.6} />
            </g>
          );
        })}
        <path d={`M${castleX - 6} 166v-8q6 -6 12 0v8Z`} fill="var(--dy-wood-2)" opacity={0.55} />
      </g>
      {/* 파라솔 */}
      <g>
        <line x1={110} y1={176} x2={118} y2={128} stroke="var(--dy-wood-2)" strokeWidth={1.6} />
        <path d="M92 136Q118 108 146 126Z" fill="var(--dy-red)" />
        <path d="M108 128Q118 112 126 120Z" fill="var(--dy-cloud)" />
      </g>
      {/* 갈매기 */}
      {[0, 1].map((i) => {
        const x = 230 + i * 30 + wave(t, 1, i * 0.4) * 8;
        const y = 62 + i * 10;
        const w = wave(t, 3, i * 0.3) * 4;
        return <path key={i} d={`M${f(x - 7)} ${f(y - w)}Q${f(x - 3)} ${y - 3} ${f(x)} ${y}Q${f(x + 3)} ${y - 3} ${f(x + 7)} ${f(y - w)}`} stroke="var(--dy-ink)" strokeWidth={1.3} fill="none" />;
      })}
      <Header x={20} y={28} title={d.todaySec > 0 ? `모래성 ${Math.round(lv * 100)}%` : "모래성 짓기 전"} sub={`오늘 ${clockHm(d.todaySec)} · 탑 = 오늘 과목 · 발자국 = 연속 ${d.streak}일`} running={d.running} tone="day" />
    </svg>
  );
}

// ───────────────────────── 낮 5. 연날리기 ─────────────────────────
/** 과목마다 연 하나 — 최근 7일 많이 한 과목일수록 높이 난다. 안 한 과목 연은 풀밭에 놓여 있다 */
function Kites({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const ground = 160;
  const max = Math.max(1, ...d.weekBy);
  const order = [3, 1, 5, 0, 2, 4]; // 화면 가로 자리 (가운데 쪽에 높이 나는 게 잘 보이게)
  return (
    <svg {...svgAttrs("연날리기")}>
      <Meadow id={id} t={t} ground={ground} sun={{ x: 372, y: 30, r: 12 }} />
      {/* 아이들(실 잡은 손) */}
      <g>
        {[176, 208].map((x, i) => (
          <g key={x}>
            <rect x={x - 3.5} y={ground - 16} width={7} height={12} rx={3} fill={i ? "var(--dy-red)" : "var(--dy-roof)"} />
            <circle cx={x} cy={ground - 20} r={4} fill="var(--dy-skin)" />
            <path d={`M${x - 4} ${ground - 21}q4 -6 8 0`} fill="var(--dy-hair)" />
            <path d={`M${x - 2} ${ground - 4}v6M${x + 2} ${ground - 4}v6`} stroke="var(--dy-ink)" strokeWidth={1.6} />
          </g>
        ))}
      </g>
      {RANKED_SUBJECTS.map((s, k) => {
        const slot = order.indexOf(k);
        const v = d.weekBy[k] / max;
        const flying = d.weekBy[k] > 0;
        const hx = slot < 3 ? 176 : 208;
        const hy = ground - 14;
        const kx = flying ? 40 + slot * 64 + wave(t, 1, k * 0.17) * 5 : 60 + slot * 52;
        const ky = flying ? Math.max(slot < 3 ? 84 : 34, 150 - 34 - v * 86) + wave(t, 1, k * 0.17 + 0.25) * 4 : ground + 14;
        const rot = flying ? wave(t, 2, k * 0.1) * 8 : 70;
        return (
          <g key={s}>
            {flying && <path d={`M${hx} ${hy}Q${f((hx + kx) / 2)} ${f(Math.max(hy, ky) - 6)} ${f(kx)} ${f(ky + 10)}`} stroke="var(--dy-ink)" strokeWidth={0.6} fill="none" opacity={0.5} />}
            {/* 꼬리 */}
            {flying && (
              <path
                d={`M${f(kx)} ${f(ky + 12)}` + Array.from({ length: 6 }, (_, j) => `Q${f(kx + (j % 2 ? 5 : -5) + wave(t, 2, k * 0.1 + j * 0.12) * 3)} ${f(ky + 15 + j * 5)} ${f(kx + wave(t, 2, k * 0.1 + j * 0.12 + 0.1) * 2)} ${f(ky + 18 + j * 5)}`).join("")}
                stroke={subjColor(k)}
                strokeWidth={1.4}
                fill="none"
              />
            )}
            <g transform={`translate(${f(kx)} ${f(ky)}) rotate(${f(rot)})`}>
              <path d="M0 -12L9 0L0 12L-9 0Z" fill={subjColor(k)} />
              <path d="M0 -12L0 12M-9 0H9" stroke="var(--dy-cloud)" strokeWidth={0.8} opacity={0.8} />
              <path d="M0 -12L9 0L0 0Z" fill="var(--dy-cloud)" opacity={0.25} />
            </g>
            {flying && (
              <text x={f(kx)} y={f(ky - 15)} textAnchor="middle" fontSize="7.5" fontWeight={700} fill="var(--dy-ink)" stroke="var(--dy-outline)" strokeWidth={2.4} strokeOpacity={0.8} paintOrder="stroke">
                {SHORT[k]} {shortH(d.weekBy[k])}
              </text>
            )}
          </g>
        );
      })}
      <Header x={20} y={28} title={`이번 주 ${shortH(d.weekSec) || "0h"}`} sub="최근 7일 · 많이 한 과목 연일수록 높이" running={d.running} tone="day" />
    </svg>
  );
}

// ───────────────────────── 낮 6. 비 갠 뒤 무지개 ─────────────────────────
/** 무지개 띠 6줄 = 과목. 최근 7일 많이 한 과목일수록 띠가 하늘 끝까지 이어진다. 마지막 빗방울과 웅덩이 반짝임 */
function Rainbow({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const ground = 158;
  const max = Math.max(1, ...d.weekBy);
  const cx = 230;
  return (
    <svg {...svgAttrs("비 갠 뒤 무지개")}>
      <Meadow id={id} t={t} ground={ground} sun={{ x: 46, y: 132, r: 0 }} />
      {RANKED_SUBJECTS.map((s, k) => {
        const r = 112 - k * 7;
        const len = Math.PI * r;
        const v = d.weekBy[k] / max;
        return (
          <path
            key={s}
            d={`M${cx - r} ${ground}A${r} ${r} 0 0 1 ${cx + r} ${ground}`}
            stroke={subjColor(k)}
            strokeWidth={7}
            fill="none"
            strokeDasharray={`${f(len * v)} ${f(len)}`}
            opacity={f(0.85 + 0.1 * wave(t, 1, k * 0.1))}
            strokeLinecap="round"
          />
        );
      })}
      {/* 띠 끝 이름표 */}
      {RANKED_SUBJECTS.map((s, k) => {
        const r = 112 - k * 7;
        const v = d.weekBy[k] / max;
        if (v <= 0) return null;
        const a = Math.PI * (1 - v);
        const x = cx + r * Math.cos(a);
        const y = ground - r * Math.sin(a);
        return <circle key={s} cx={f(x)} cy={f(y)} r={2} fill="var(--dy-cloud)" opacity={f(0.6 + 0.4 * wave(t, 2, k * 0.15))} />;
      })}
      {/* 먹구름 조금 + 빗방울 (오른쪽) */}
      <Cloud x={352} y={40} s={1.1} op={0.85} />
      {Array.from({ length: 9 }, (_, i) => {
        const u = flow(t, 2, hash(i * 3.1));
        const x = 334 + hash(i * 5.5) * 40 - u * 6;
        return <line key={i} x1={f(x)} x2={f(x - 2)} y1={f(52 + u * 90)} y2={f(58 + u * 90)} stroke="var(--dy-water-2)" strokeWidth={1} opacity={f(0.7 * (1 - u))} />;
      })}
      {/* 웅덩이 */}
      {[90, 318].map((x, i) => (
        <g key={x}>
          <ellipse cx={x} cy={172 + i * 4} rx={26} ry={4.5} fill="var(--dy-water)" opacity={0.8} />
          <ellipse cx={x} cy={172 + i * 4} rx={f(6 + flow(t, 1, i * 0.5) * 18)} ry={f(1 + flow(t, 1, i * 0.5) * 3)} fill="none" stroke="var(--dy-cloud)" strokeWidth={0.8} opacity={f(1 - flow(t, 1, i * 0.5))} />
        </g>
      ))}
      {/* 범례 */}
      <g transform="translate(20 76)">
        {RANKED_SUBJECTS.map((s, k) => (
          <g key={s} transform={`translate(0 ${k * 11})`}>
            <rect x={0} y={-6} width={7} height={7} rx={2} fill={subjColor(k)} />
            <text x={11} y={0} fontSize="7.5" fill="var(--dy-ink)" stroke="var(--dy-outline)" strokeWidth={2.2} strokeOpacity={0.8} paintOrder="stroke">
              {s} {shortH(d.weekBy[k]) || "-"}
            </text>
          </g>
        ))}
      </g>
      <Header x={20} y={28} title="비 갠 뒤 무지개" sub="최근 7일 · 많이 한 과목일수록 길게" running={d.running} tone="day" />
    </svg>
  );
}

// ───────────────────────── 낮 7. 운동장 계주 ─────────────────────────
/** 과목마다 레인 하나 — 최근 7일 많이 한 과목일수록 결승선 가까이 달려 있다. 1등 과목에게 깃발 */
function Track({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const max = Math.max(1, ...d.weekBy);
  const lane0 = 92;
  const lh = 15;
  const start = 52;
  const finish = 366;
  const lead = topIdx(d.weekBy);
  return (
    <svg {...svgAttrs("운동장 계주")}>
      <BrightSky id={id} light="day" w={SW} h={SH} sun={{ x: 372, y: 26, r: 11 }} clouds={2} t={t} />
      {/* 학교 건물 */}
      <rect x={196} y={34} width={190} height={46} fill="var(--dy-wall)" />
      <rect x={270} y={22} width={42} height={14} fill="var(--dy-wall)" />
      <circle cx={291} cy={29} r={5} fill="var(--dy-cream)" stroke="var(--dy-roof)" strokeWidth={1} />
      <path d={`M291 29V26M291 29L${f(291 + 3 * Math.cos((t ?? 0) * TAU))} ${f(29 + 3 * Math.sin((t ?? 0) * TAU))}`} stroke="var(--dy-ink)" strokeWidth={0.8} />
      {Array.from({ length: 16 }, (_, i) => (
        <rect key={i} x={204 + (i % 8) * 22.5} y={42 + Math.floor(i / 8) * 18} width={14} height={10} fill="var(--dy-hill-far)" />
      ))}
      {/* 만국기 */}
      <path d="M0 60Q100 74 200 62" stroke="var(--dy-ink)" strokeWidth={0.5} fill="none" opacity={0.5} />
      {Array.from({ length: 12 }, (_, i) => {
        const x = 8 + i * 16;
        const y = 60 + Math.sin((x / 200) * Math.PI) * 8;
        return <path key={i} d={`M${x} ${f(y)}h8l${f(-4 + wave(t, 2, i * 0.08))} ${f(8 + wave(t, 2, i * 0.08) * 1.5)}Z`} fill={subjColor(i % 6)} />;
      })}
      <rect x={0} y={80} width={SW} height={110} fill="var(--dy-grass)" />
      <rect x={0} y={lane0 - 6} width={SW} height={lh * 6 + 4} fill="var(--dy-track)" />
      {Array.from({ length: 7 }, (_, i) => (
        <line key={i} x1={0} x2={SW} y1={lane0 - 6 + i * lh} y2={lane0 - 6 + i * lh} stroke="var(--dy-cloud)" strokeWidth={0.8} opacity={0.8} />
      ))}
      {/* 결승선 체크무늬 */}
      {Array.from({ length: 18 }, (_, i) => (
        <rect key={i} x={finish + (i % 2) * 4} y={lane0 - 6 + Math.floor(i / 2) * 10} width={4} height={5} fill="var(--dy-cloud)" />
      ))}
      <line x1={start} x2={start} y1={lane0 - 6} y2={lane0 - 6 + lh * 6} stroke="var(--dy-cloud)" strokeWidth={1.4} />
      {RANKED_SUBJECTS.map((s, k) => {
        const v = d.weekBy[k] / max;
        const y = lane0 + k * lh + 6;
        const x = start + 6 + v * (finish - start - 22);
        const runs = d.weekBy[k] > 0;
        const st = runs ? wave(t, 4, k * 0.13) : 0;
        return (
          <g key={s}>
            <text x={8} y={y - 1} fontSize="7.5" fontWeight={700} fill="var(--dy-cream)">
              {s}
            </text>
            {runs &&
              [0, 1].map((j) => {
                const u = flow(t, 4, j / 2 + k * 0.1);
                return <circle key={j} cx={f(x - 8 - u * 14)} cy={y + 2} r={f(1.2 + u * 2)} fill="var(--dy-sand)" opacity={f(0.7 * (1 - u))} />;
              })}
            <g transform={`translate(${f(x)} ${f(y - Math.abs(st) * 1.5)})`}>
              <path d={`M0 -2L${f(-3 - st * 3)} 5M0 -2L${f(3 + st * 3)} 5`} stroke="var(--dy-ink)" strokeWidth={1.4} strokeLinecap="round" />
              <rect x={-2.6} y={-9} width={5.2} height={8} rx={2} fill={subjColor(k)} transform={runs ? "rotate(12)" : undefined} />
              <path d={`M0 -7L${f(-4 + st * 3)} -3M0 -7L${f(4 - st * 3)} -4`} stroke="var(--dy-skin)" strokeWidth={1.2} strokeLinecap="round" />
              <circle cx={1} cy={-11.5} r={2.6} fill="var(--dy-skin)" />
            </g>
            {k === lead && runs && (
              <g transform={`translate(${f(x + 4)} ${y - 26})`}>
                <line x1={0} y1={0} x2={0} y2={10} stroke="var(--dy-ink)" strokeWidth={0.7} />
                <path d={`M0 0l${f(7 + wave(t, 3) * 1)} 2l${f(-7 - wave(t, 3) * 1)} 2Z`} fill="var(--dy-sun)" />
              </g>
            )}
            <text x={finish + 12} y={y - 1} fontSize="6.5" fill="var(--dy-cream)" opacity={0.9}>
              {shortH(d.weekBy[k])}
            </text>
          </g>
        );
      })}
      <Header x={20} y={28} title={lead >= 0 ? `이번 주 1등 ${RANKED_SUBJECTS[lead]}` : "출발선에서 대기 중"} sub="최근 7일 · 많이 한 과목이 결승선 가까이" running={d.running} tone="day" />
    </svg>
  );
}

// ───────────────────────── 낮 8. 과목 열매나무 ─────────────────────────
/** 최근 7일 20분마다 열매 하나 (색 = 과목). 오늘 열린 열매는 반짝이고, 가끔 하나가 바구니로 떨어진다 */
function FruitTree({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const n = Math.min(60, Math.round(d.weekSec / 1200));
  const todayN = Math.min(n, Math.round(d.todaySec / 1200));
  const colors = useMemo(() => unitColors(d.weekBy, n, subjColor), [d.weekBy, n]);
  const ground = 164;
  const tx = 268;
  const crown = useMemo(
    () => [
      { x: tx, y: 70, r: 50 },
      { x: tx - 46, y: 92, r: 38 },
      { x: tx + 48, y: 90, r: 38 },
      { x: tx - 20, y: 108, r: 36 },
      { x: tx + 22, y: 110, r: 36 },
    ],
    [],
  );
  const fruits = useMemo(
    () =>
      colors.map((c, i) => {
        const a = hash(i * 2.31 + 0.5) * TAU;
        const rr = Math.sqrt(hash(i * 4.7 + 1.1)) * 0.9;
        const blob = crown[i % crown.length];
        return { c, x: blob.x + Math.cos(a) * blob.r * rr, y: blob.y + Math.sin(a) * blob.r * rr * 0.85 };
      }),
    [colors, crown],
  );
  const drop = flow(t, 1, 0.3);
  return (
    <svg {...svgAttrs("과목 열매나무")}>
      <Meadow id={id} t={t} ground={ground} sun={{ x: 40, y: 120, r: 0 }} />
      <path d={`M${tx - 8} ${ground}Q${tx - 4} 130 ${tx - 12} 104M${tx + 8} ${ground}Q${tx + 4} 128 ${tx + 16} 106M${tx} ${ground}V96`} stroke="var(--dy-wood-2)" strokeWidth={9} strokeLinecap="round" fill="none" />
      <g transform={`translate(${f(wave(t, 1) * 1.2)} 0)`}>
        {crown.map((c, i) => (
          <circle key={i} cx={c.x} cy={c.y} r={c.r} fill={i % 2 ? "var(--dy-grass-2)" : "var(--dy-leaf)"} />
        ))}
        {crown.map((c, i) => (
          <circle key={`h${i}`} cx={c.x - c.r * 0.3} cy={c.y - c.r * 0.35} r={c.r * 0.45} fill="var(--dy-grass)" opacity={0.35} />
        ))}
        {fruits.map((fr, i) => {
          const today = i >= n - todayN;
          return (
            <g key={i}>
              {today && <circle cx={f(fr.x)} cy={f(fr.y)} r={7} fill="var(--dy-cloud)" opacity={f(0.3 + 0.25 * wave(t, 2, i * 0.13))} />}
              <circle cx={f(fr.x)} cy={f(fr.y)} r={4.2} fill={fr.c} />
              <circle cx={f(fr.x - 1.3)} cy={f(fr.y - 1.4)} r={1.2} fill="var(--dy-cloud)" opacity={0.7} />
              <path d={`M${f(fr.x)} ${f(fr.y - 4)}l1.5 -2.5`} stroke="var(--dy-wood-2)" strokeWidth={0.9} />
            </g>
          );
        })}
      </g>
      {/* 바구니 + 떨어지는 열매 */}
      {n > 0 && drop < 0.7 && <circle cx={tx + 70} cy={f(120 + (drop / 0.7) ** 2 * 40)} r={4.2} fill={colors[n - 1]} />}
      <path d={`M${tx + 56} ${ground - 14}h28l-3 14h-22Z`} fill="var(--dy-wood)" />
      <path d={`M${tx + 56} ${ground - 14}q14 -12 28 0`} stroke="var(--dy-wood-2)" strokeWidth={1.6} fill="none" />
      {Array.from({ length: Math.min(4, todayN) }, (_, i) => (
        <circle key={i} cx={tx + 62 + i * 5} cy={ground - 15} r={3.2} fill={colors[n - 1 - i]} />
      ))}
      {n === 0 && (
        <text x={tx} y={74} textAnchor="middle" fontSize="8.5" fill="var(--dy-cloud)">
          공부 20분마다 열매가 열려요
        </text>
      )}
      <Header x={20} y={28} title={`열매 ${n}개`} sub={`최근 7일 · 20분마다 한 개${todayN ? ` (오늘 ${todayN}개 반짝)` : ""}`} running={d.running} tone="day" />
    </svg>
  );
}

// ───────────────────────── 낮 9. 비 오는 오후 ─────────────────────────
/** 창밖엔 비, 책상 위엔 이번 주 과목별 책(1시간 = 한 권). 오늘 공부할수록 스탠드가 따뜻해지고, 코코아 김이 오른다 */
function RainyWindow({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const lv = todayLevel(d);
  const books = d.weekBy.map((s) => Math.min(6, Math.round(s / 3600)));
  return (
    <svg {...svgAttrs("비 오는 오후")}>
      <defs>
        <linearGradient id={`${id}rain`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--dy-rain-1)" />
          <stop offset="1" stopColor="var(--dy-rain-2)" />
        </linearGradient>
        <clipPath id={`${id}win`}>
          <rect x={170} y={16} width={214} height={118} />
        </clipPath>
        <radialGradient id={`${id}lamp`}>
          <stop offset="0" stopColor="var(--nt-glow)" stopOpacity={0.75} />
          <stop offset="1" stopColor="var(--nt-glow)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={SW} height={SH} fill="var(--dy-wall)" />
      <rect x={0} y={0} width={SW} height={8} fill="var(--dy-wall-2)" />
      {/* 창 */}
      <g clipPath={`url(#${id}win)`}>
        <rect x={170} y={16} width={214} height={118} fill={`url(#${id}rain)`} />
        <path d="M170 134V96Q210 84 250 94T330 88T384 92V134Z" fill="var(--dy-rain-1)" opacity={0.8} />
        {[190, 216, 236, 300, 330, 356].map((x, i) => (
          <rect key={x} x={x} y={100 - (i % 3) * 12} width={14 + (i % 2) * 6} height={40} fill="var(--dy-roof)" opacity={0.45} />
        ))}
        {Array.from({ length: 34 }, (_, i) => {
          const u = flow(t, 3, hash(i * 1.37));
          const x = 172 + hash(i * 4.1) * 214 - u * 8;
          return <line key={i} x1={f(x)} x2={f(x - 2)} y1={f(10 + u * 130)} y2={f(18 + u * 130)} stroke="var(--dy-cloud)" strokeWidth={0.8} opacity={0.6} />;
        })}
        {/* 유리에 맺혀 흘러내리는 물방울 */}
        {Array.from({ length: 7 }, (_, i) => {
          const u = flow(t, 1, hash(i * 2.9));
          const x = 186 + i * 29 + hash(i) * 10;
          return (
            <g key={i}>
              <line x1={x} x2={x} y1={f(20 + hash(i * 3) * 20)} y2={f(26 + hash(i * 3) * 20 + u * 90)} stroke="var(--dy-glass)" strokeWidth={0.9} opacity={0.5} />
              <circle cx={x} cy={f(26 + hash(i * 3) * 20 + u * 90)} r={1.8} fill="var(--dy-glass)" opacity={0.8} />
            </g>
          );
        })}
      </g>
      <rect x={170} y={16} width={214} height={118} fill="none" stroke="var(--dy-cream)" strokeWidth={5} />
      <line x1={277} y1={16} x2={277} y2={134} stroke="var(--dy-cream)" strokeWidth={3.5} />
      {/* 스탠드 빛 */}
      <circle cx={78} cy={112} r={f(60 + lv * 40)} fill={`url(#${id}lamp)`} opacity={f(0.3 + lv * 0.7)} />
      {/* 책상 */}
      <rect x={0} y={146} width={SW} height={10} fill="var(--dy-wood)" />
      <rect x={0} y={156} width={SW} height={34} fill="var(--dy-wood-2)" />
      {/* 스탠드 */}
      <path d="M54 146h26M67 146V112L88 92" stroke="var(--dy-roof)" strokeWidth={3} fill="none" strokeLinecap="round" />
      <path d="M76 84L102 92L92 108Z" fill="var(--dy-roof)" />
      <ellipse cx={95} cy={102} rx={5} ry={3} fill="var(--nt-glow)" opacity={f(0.4 + lv * 0.6)} transform="rotate(-30 95 102)" />
      {/* 책 더미 (과목별) */}
      {books.map((cnt, k) => (
        <g key={k}>
          {Array.from({ length: cnt }, (_, j) => (
            <rect key={j} x={f(118 + k * 18 + (hash(k * 5 + j) - 0.5) * 3)} y={146 - (j + 1) * 6} width={16} height={5.4} rx={1} fill={subjColor(k)} />
          ))}
        </g>
      ))}
      {/* 머그잔 + 김 */}
      <rect x={244} y={130} width={16} height={16} rx={3} fill="var(--dy-red)" />
      <path d="M260 134q6 0 6 5t-6 5" stroke="var(--dy-red)" strokeWidth={2} fill="none" />
      {[0, 1, 2].map((i) => {
        const u = flow(t, 1, i / 3);
        return <path key={i} d={`M${f(249 + i * 3)} ${f(126 - u * 16)}q${f(3 + wave(t, 2, i * 0.3) * 2)} -4 0 -8`} stroke="var(--dy-cloud)" strokeWidth={1.4} fill="none" opacity={f(0.85 * (1 - u))} />;
      })}
      {/* 화분 */}
      <path d="M340 146l3 -14h18l3 14Z" fill="var(--dy-track)" />
      {[-1, 0, 1].map((j) => (
        <path key={j} d={`M352 132q${f(j * 10 + wave(t, 1, j * 0.2) * 2)} -12 ${f(j * 14)} -18`} stroke="var(--dy-leaf)" strokeWidth={2.4} fill="none" strokeLinecap="round" />
      ))}
      <Header x={20} y={28} title={`오늘 ${clockHm(d.todaySec)}`} sub="비 오는 날엔 공부 · 책 = 이번 주 1시간마다" running={d.running} tone="day" />
    </svg>
  );
}

// ───────────────────────── 낮 10. 오늘의 케이크 (2×2) ─────────────────────────
/** 오늘 공부한 과목이 케이크 층이 된다(두께 = 시간). 촛불 = 연속 공부한 날(10개까지) */
function Cake({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const layers = d.todayBy.map((v, k) => ({ v, k })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const total = Math.max(1, d.todaySec);
  const cx = 100;
  const base = 158;
  const maxH = 78;
  let y = base;
  const candles = Math.min(10, d.streak);
  const width = 104;
  return (
    <svg {...svgAttrs("오늘의 케이크", SQ, SQ)}>
      <defs>
        <clipPath id={`${id}win`}>
          <rect x={20} y={14} width={160} height={60} rx={4} />
        </clipPath>
      </defs>
      <rect x={0} y={0} width={SQ} height={SQ} fill="var(--dy-wall)" />
      <g clipPath={`url(#${id}win)`}>
        <BrightSky id={id} light="day" w={SQ} h={80} sun={{ x: 160, y: 30, r: 8 }} clouds={2} t={t} />
      </g>
      <rect x={20} y={14} width={160} height={60} rx={4} fill="none" stroke="var(--dy-cream)" strokeWidth={4} />
      {/* 깃발 장식 */}
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={`M${24 + i * 17} 80h12l-6 ${f(9 + wave(t, 2, i * 0.1))}Z`} fill={subjColor(i % 6)} opacity={0.8} />
      ))}
      <rect x={0} y={166} width={SQ} height={34} fill="var(--dy-wood)" />
      <ellipse cx={cx} cy={base + 4} rx={66} ry={7} fill="var(--dy-cream)" />
      {layers.length === 0 ? (
        <text x={cx} y={142} textAnchor="middle" fontSize="9" fill="var(--dy-muted)">
          오늘 첫 층을 쌓아 봐요
        </text>
      ) : (
        layers.map((l, i) => {
          const h = Math.max(8, (l.v / total) * maxH * Math.min(1, 0.45 + todayRatio(d) * 0.55));
          y -= h;
          const w = width - i * 8;
          return (
            <g key={l.k}>
              <rect x={cx - w / 2} y={f(y)} width={w} height={f(h)} rx={3} fill={subjColor(l.k)} />
              <path
                d={`M${cx - w / 2} ${f(y + 2)}` + Array.from({ length: 8 }, (_, j) => `q${f(w / 16)} ${f(4 + hash(i * 3 + j) * 4)} ${f(w / 8)} 0`).join("") + `V${f(y)}H${cx - w / 2}Z`}
                fill="var(--dy-cream)"
              />
            </g>
          );
        })
      )}
      {/* 촛불 */}
      {layers.length > 0 &&
        Array.from({ length: candles }, (_, i) => {
          const w = width - (layers.length - 1) * 8 - 16;
          const x = cx - w / 2 + (candles === 1 ? w / 2 : (i * w) / (candles - 1));
          const fl = 1 + 0.15 * wave(t, 3, i * 0.17);
          return (
            <g key={i}>
              <rect x={x - 1.6} y={f(y - 14)} width={3.2} height={14} rx={1} fill={i % 2 ? "var(--dy-pink)" : "var(--dy-sky-1)"} />
              <ellipse cx={f(x + wave(t, 2, i * 0.2) * 0.6)} cy={f(y - 18)} rx={2.2} ry={f(4 * fl)} fill="var(--dy-sun-2)" />
              <ellipse cx={x} cy={f(y - 17)} rx={1} ry={f(2 * fl)} fill="var(--dy-sun)" />
            </g>
          );
        })}
      <text x={10} y={190} fontSize="11" fontWeight={800} fill="var(--dy-cream)">
        {layers.length ? `${layers.length}층 · ${clockHm(d.todaySec)}` : "오늘의 케이크"}
      </text>
      <text x={190} y={190} textAnchor="end" fontSize="8" fill="var(--dy-cream)" opacity={0.9}>
        촛불 = 연속 {d.streak}일
      </text>
    </svg>
  );
}

// ───────────────────────── 낮 11. 눈사람 (2×2) ─────────────────────────
/** 오늘 공부한 만큼 눈사람이 커진다(평균을 채우면 3단 완성). 목도리 색 = 오늘 가장 많이 한 과목. 눈이 내린다 */
function Snowman({ d, t }: P) {
  const id = useId().replace(/:/g, "");
  const lv = todayRatio(d);
  const k = topIdx(d.todayBy);
  const g = 160;
  const r1 = 14 + lv * 16;
  const r2 = lv > 0.3 ? 10 + lv * 11 : 0;
  const r3 = lv > 0.6 ? 8 + lv * 7 : 0;
  const c1 = g - r1;
  const c2 = c1 - r1 - r2 + 5;
  const c3 = c2 - r2 - r3 + 4;
  const head = r3 ? { y: c3, r: r3 } : r2 ? { y: c2, r: r2 } : { y: c1, r: r1 };
  return (
    <svg {...svgAttrs("눈사람", SQ, SQ)}>
      <BrightSky id={id} light="day" w={SQ} h={SQ} sun={{ x: 170, y: 30, r: 10 }} clouds={1} t={t} />
      <path d="M0 200V150Q60 134 120 146T200 140V200Z" fill="var(--dy-snow)" />
      <path d="M0 200V166Q80 154 200 168V200Z" fill="var(--dy-cloud)" />
      {/* 전나무 */}
      {[26, 176].map((x, i) => (
        <g key={x}>
          <path d={`M${x} ${118 + i * 6}l-16 34h32Z M${x} ${100 + i * 6}l-12 26h24Z`} fill="var(--dy-leaf)" />
          <path d={`M${x} ${100 + i * 6}l-5 10h10Z`} fill="var(--dy-cloud)" />
        </g>
      ))}
      <ellipse cx={100} cy={g + 2} rx={f(r1 + 8)} ry={4} fill="var(--dy-shadow)" opacity={0.12} />
      <circle cx={100} cy={f(c1)} r={f(r1)} fill="var(--dy-cloud)" stroke="var(--dy-hill-far)" strokeWidth={1} />
      {r2 > 0 && <circle cx={100} cy={f(c2)} r={f(r2)} fill="var(--dy-cloud)" stroke="var(--dy-hill-far)" strokeWidth={1} />}
      {r3 > 0 && <circle cx={100} cy={f(c3)} r={f(r3)} fill="var(--dy-cloud)" stroke="var(--dy-hill-far)" strokeWidth={1} />}
      {/* 얼굴 */}
      <circle cx={f(100 - head.r * 0.35)} cy={f(head.y - head.r * 0.15)} r={1.5} fill="var(--dy-ink)" />
      <circle cx={f(100 + head.r * 0.35)} cy={f(head.y - head.r * 0.15)} r={1.5} fill="var(--dy-ink)" />
      <path d={`M100 ${f(head.y + 1)}l${f(head.r * 0.7)} 2l${f(-head.r * 0.7)} 2Z`} fill="var(--dy-sun-2)" />
      {r2 > 0 && (
        <g>
          {/* 목도리 */}
          <rect x={f(100 - (r3 ? r3 : r2) - 2)} y={f((r3 ? c3 + r3 : c2 + r2) - 4)} width={f(((r3 ? r3 : r2) + 2) * 2)} height={6} rx={3} fill={k >= 0 ? subjColor(k) : "var(--dy-red)"} />
          <path d={`M${f(100 + (r3 || r2) * 0.4)} ${f((r3 ? c3 + r3 : c2 + r2) + 1)}l${f(4 + wave(t, 2) * 2)} 14h6l-4 -14Z`} fill={k >= 0 ? subjColor(k) : "var(--dy-red)"} />
          {/* 단추 */}
          {[0, 1, 2].map((i) => (
            <circle key={i} cx={100} cy={f(c2 - r2 * 0.35 + i * r2 * 0.35)} r={1.6} fill="var(--dy-ink)" />
          ))}
          {/* 나뭇가지 팔 */}
          <path d={`M${f(100 - r2)} ${f(c2)}l-16 ${f(-8 + wave(t, 1) * 2)}m6 -3l-4 -5M${f(100 + r2)} ${f(c2)}l16 ${f(-10 - wave(t, 1) * 2)}`} stroke="var(--dy-wood-2)" strokeWidth={1.8} strokeLinecap="round" fill="none" />
        </g>
      )}
      {r3 > 0 && <path d={`M${f(100 - r3 * 0.9)} ${f(c3 - r3 * 0.7)}h${f(r3 * 1.8)}l-3 -9h${f(-r3 * 1.8 + 6)}Z`} fill="var(--dy-ink)" />}
      {/* 눈 */}
      {Array.from({ length: 26 }, (_, i) => {
        const u = flow(t, 1, hash(i * 3.3));
        const x = hash(i * 7.1) * 200 + wave(t, 2, hash(i)) * 5;
        return <circle key={i} cx={f(x)} cy={f(-4 + u * 200)} r={f(1 + hash(i * 1.9) * 1.4)} fill="var(--dy-cloud)" opacity={0.95} />;
      })}
      <text x={10} y={24} fontSize="14" fontWeight={800} fill="var(--dy-ink)" stroke="var(--dy-outline)" strokeWidth={3} strokeOpacity={0.8} paintOrder="stroke">
        눈사람 {Math.round(lv * 100)}%
      </text>
      <text x={10} y={37} fontSize="8" fill="var(--dy-muted)" stroke="var(--dy-outline)" strokeWidth={2.4} strokeOpacity={0.8} paintOrder="stroke">
        오늘 {clockHm(d.todaySec)} · 평균을 채우면 완성
      </text>
    </svg>
  );
}

export const DAY_SCENES: { key: string; title: string; note: string; wide: boolean; path: string; mood: "day"; C: ComponentType<P> }[] = [
  { key: "cherry", title: "벚꽃길", note: "최근 7일이 벚나무 7그루 — 많이 한 날일수록 꽃이 풍성하고 꽃잎이 흩날려요", wide: true, path: "/stats", mood: "day", C: Cherry },
  { key: "sunflower", title: "해바라기 밭", note: "최근 14일이 해바라기 14송이 — 키 = 그날 공부, 오늘 꽃엔 꿀벌이", wide: true, path: "/stats", mood: "day", C: Sunflowers },
  { key: "garden", title: "과목 텃밭", note: "과목마다 한 이랑 — 최근 7일 1시간마다 한 포기씩 자라요", wide: true, path: "/stats", mood: "day", C: Garden },
  { key: "beach", title: "여름 바다", note: "오늘 공부한 만큼 모래성이 높아지고, 발자국 = 연속 공부한 날", wide: true, path: "/timer", mood: "day", C: Beach },
  { key: "kites", title: "연날리기", note: "과목마다 연 하나 — 최근 7일 많이 한 과목일수록 높이 날아요", wide: true, path: "/stats", mood: "day", C: Kites },
  { key: "rainbow", title: "비 갠 뒤 무지개", note: "무지개 6줄 = 과목, 많이 한 과목일수록 띠가 길게 이어져요", wide: true, path: "/stats", mood: "day", C: Rainbow },
  { key: "track", title: "운동장 계주", note: "과목마다 레인 하나 — 최근 7일 많이 한 과목이 결승선 가까이", wide: true, path: "/stats", mood: "day", C: Track },
  { key: "fruit", title: "과목 열매나무", note: "최근 7일 20분마다 열매 하나(색 = 과목), 오늘 열린 건 반짝여요", wide: true, path: "/stats", mood: "day", C: FruitTree },
  { key: "rainy", title: "비 오는 오후", note: "창밖엔 비, 책상엔 이번 주 과목별 책 — 오늘 공부할수록 스탠드가 따뜻해져요", wide: true, path: "/timer", mood: "day", C: RainyWindow },
  { key: "cake", title: "오늘의 케이크", note: "오늘 공부한 과목이 케이크 층이 되고, 촛불 = 연속 공부한 날", wide: false, path: "/timer", mood: "day", C: Cake },
  { key: "snowman", title: "눈사람", note: "오늘 공부한 만큼 눈사람이 커져요 — 평균을 채우면 3단 완성", wide: false, path: "/timer", mood: "day", C: Snowman },
];
