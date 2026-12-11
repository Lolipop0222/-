"use client";

/**
 * 공부 통계 — 더 많은 보기 (2026-12-06, 사용자: "통계 표시 방법을 더 늘려 줘, 아름답고 창의적이면 더 좋다").
 * 공부 리듬(요일×시간) · 하루 타임라인(바코드) · 공부 별자리(하루 시계 위 기록들) · 과목 흐름(주별 강줄기).
 * SVG 직접, 색은 토큰과 과목 색(var(--s-*))만. 모양은 ChartTheme(lib/chartTheme.ts)을 조금 따른다.
 */

import { useId } from "react";
import type { ChartTheme } from "@/lib/chartTheme";
import { WEEKDAYS, dayLabel, hmText, minuteOfDay, weekdayOf, type BySubject, type Rec } from "@/lib/stats";
import { RANKED_SUBJECTS, SUBJECT_COLOR } from "@/lib/subjects";

const W = 320;
const f = (n: number) => +n.toFixed(2);
const DAY = 86_400_000;
const KST = 9 * 3600_000;

/** 테마에 맞는 작은 칸 모양 */
function Mark({ x, y, r, fill, opacity, t }: { x: number; y: number; r: number; fill: string; opacity: number; t: ChartTheme }) {
  if (r <= 0) return null;
  if (t.cell === "square" || t.cell === "seal") return <rect x={f(x - r)} y={f(y - r)} width={f(r * 2)} height={f(r * 2)} rx={t.cell === "seal" ? 0.6 : 0} fill={fill} opacity={opacity} />;
  if (t.cell === "hex") {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      return `${f(x + r * Math.cos(a))},${f(y + r * Math.sin(a))}`;
    }).join(" ");
    return <polygon points={pts} fill={fill} opacity={opacity} />;
  }
  if (t.cell === "coin") return <circle cx={f(x)} cy={f(y)} r={f(r * 0.8)} fill="none" stroke={fill} strokeWidth={f(Math.max(1, r * 0.45))} opacity={opacity} />;
  return <circle cx={f(x)} cy={f(y)} r={f(r)} fill={fill} opacity={opacity} />;
}

// ───────────────────────── 공부 리듬: 요일 × 시간 ─────────────────────────
/** 가장 많이 공부한 요일·시간 칸 */
export function rhythmPeak(grid: number[][]): { wd: number; h: number; max: number } {
  let peak = { wd: 0, h: 0, max: 0 };
  grid.forEach((row, wd) =>
    row.forEach((v, h) => {
      if (v > peak.max) peak = { wd, h, max: v };
    }),
  );
  return peak;
}

/** 요일 × 시간 점 격자 (그림만 — 위젯 그림에도 쓴다) */
export function RhythmSvg({ grid, t }: { grid: number[][]; t: ChartTheme }) {
  const left = 18;
  const top = 14;
  const cw = (W - left - 4) / 24;
  const ch = 17;
  const H = top + ch * 7 + 6;
  const { max, ...peak } = rhythmPeak(grid);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="요일과 시간대별 공부 리듬">
      {[0, 6, 12, 18].map((h) => (
        <text key={h} x={f(left + cw * h + cw / 2)} y={9} textAnchor="middle" fontSize="8" fill="var(--faint)">
          {h}시
        </text>
      ))}
      {grid.map((row, wd) => (
        <g key={wd}>
          <text x={left - 6} y={f(top + ch * wd + ch / 2 + 3)} textAnchor="end" fontSize="8.5" fill={wd >= 5 ? "var(--accent)" : "var(--faint)"}>
            {WEEKDAYS[wd]}
          </text>
          {row.map((v, h) => {
            const cx = left + cw * h + cw / 2;
            const cy = top + ch * wd + ch / 2;
            const k = max ? v / max : 0;
            return (
              <g key={h}>
                <circle cx={f(cx)} cy={f(cy)} r={1} fill="var(--line)" />
                {v > 0 && <Mark x={cx} y={cy} r={1.6 + Math.sqrt(k) * (Math.min(cw, ch) / 2 - 1.2)} fill="var(--accent)" opacity={0.28 + 0.72 * k} t={t} />}
              </g>
            );
          })}
        </g>
      ))}
      {max > 0 && (
        <circle cx={f(left + cw * peak.h + cw / 2)} cy={f(top + ch * peak.wd + ch / 2)} r={f(Math.min(cw, ch) / 2 + 1.5)} fill="none" stroke="var(--text)" strokeWidth={1} strokeDasharray="2 1.5" />
      )}
    </svg>
  );
}

export function RhythmGrid({ grid, t }: { grid: number[][]; t: ChartTheme }) {
  const peak = rhythmPeak(grid);
  return (
    <div>
      <RhythmSvg grid={grid} t={t} />
      {peak.max > 0 && (
        <p className="mt-1 text-[12px] text-muted">
          가장 뜨거운 시간: <b className="text-text">{WEEKDAYS[peak.wd]}요일 {peak.h}시</b> (이 기간 합계 {hmText(peak.max)})
        </p>
      )}
    </div>
  );
}

// ───────────────────────── 하루 타임라인 (바코드) ─────────────────────────
/** 최근 며칠의 하루 24시간 띠 — 언제 무엇을 공부했는지 */
export function DayBarcode({ recs, days, today }: { recs: Rec[]; days: number[]; today: number }) {
  const left = 40;
  const right = W - 4;
  const rowH = 11;
  const gap = 5;
  const top = 12;
  const H = top + days.length * (rowH + gap) + 4;
  const x = (min: number) => left + (min / 1440) * (right - left);
  // 기록을 날짜별 조각으로 (자정을 넘기면 다음 날 줄로)
  const pieces = new Map<number, { a: number; b: number; color: string }[]>();
  for (const r of recs) {
    let s = r.start;
    const e = r.start + r.sec * 1000;
    while (s < e) {
      const d = Math.floor((s + KST) / DAY);
      const dayEnd = (d + 1) * DAY - KST;
      const segEnd = Math.min(e, dayEnd);
      const list = pieces.get(d) ?? [];
      list.push({ a: minuteOfDay(s), b: segEnd === dayEnd ? 1440 : minuteOfDay(segEnd), color: SUBJECT_COLOR[r.subject] });
      pieces.set(d, list);
      s = segEnd;
    }
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="날마다 공부한 시간대">
      {[0, 6, 12, 18, 24].map((h) => (
        <g key={h}>
          <path d={`M${f(x(h * 60))} ${top - 2}V${H - 4}`} stroke="var(--line)" strokeDasharray={h % 12 ? "2 3" : undefined} />
          <text x={f(x(h * 60))} y={8} textAnchor={h === 0 ? "start" : h === 24 ? "end" : "middle"} fontSize="8" fill="var(--faint)">
            {h === 24 ? "24" : h}
          </text>
        </g>
      ))}
      {days.map((d, i) => {
        const y = top + i * (rowH + gap);
        const wd = weekdayOf(d);
        return (
          <g key={d}>
            <text x={left - 5} y={f(y + rowH - 2)} textAnchor="end" fontSize="8" fill={d === today ? "var(--text)" : wd >= 5 ? "var(--accent)" : "var(--faint)"}>
              {d === today ? "오늘" : `${dayLabel(d)} ${WEEKDAYS[wd]}`}
            </text>
            <rect x={left} y={y} width={right - left} height={rowH} rx={3} fill="var(--surface-2)" />
            {(pieces.get(d) ?? []).map((p, k) => (
              <rect key={k} x={f(x(p.a))} y={y} width={f(Math.max(1.2, x(p.b) - x(p.a)))} height={rowH} rx={1.5} fill={p.color} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

// ───────────────────────── 공부 별자리 ─────────────────────────
/** 하루 24시간 시계 위에 기록 하나하나가 별 — 각도 = 시작 시각, 바깥으로 갈수록 오래 공부, 같은 날 기록은 선으로 이어진다 */
export function Constellation({ recs, t }: { recs: Rec[]; t: ChartTheme }) {
  const id = useId().replace(/:/g, "");
  const S = 300;
  const c = S / 2;
  const R0 = 22;
  const R1 = c - 22;
  const list = recs.slice(-260);
  const maxSec = Math.max(3600, ...list.map((r) => r.sec));
  const pos = (r: Rec) => {
    const a = (minuteOfDay(r.start) / 1440) * Math.PI * 2 - Math.PI / 2;
    const rad = R0 + Math.sqrt(r.sec / maxSec) * (R1 - R0);
    return { x: c + Math.cos(a) * rad, y: c + Math.sin(a) * rad };
  };
  const byDay = new Map<number, Rec[]>();
  for (const r of list) byDay.set(r.day, [...(byDay.get(r.day) ?? []), r]);
  const rings = [1800, 3600, 7200, 14400].filter((s) => s <= maxSec * 1.05);
  const glow = t.marker === "glow" || t.line === "glow";
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto block h-auto w-full max-w-[320px]" role="img" aria-label="공부 별자리">
      <defs>
        <radialGradient id={`${id}-sky`}>
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.10" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={c} cy={c} r={R1 + 10} fill={`url(#${id}-sky)`} />
      {rings.map((s) => {
        const rr = R0 + Math.sqrt(s / maxSec) * (R1 - R0);
        return (
          <g key={s}>
            <circle cx={c} cy={c} r={f(rr)} fill="none" stroke="var(--line)" strokeDasharray="2 4" />
            <text x={c + 3} y={f(c - rr - 2)} fontSize="7.5" fill="var(--faint)">
              {s >= 3600 ? `${s / 3600}시간` : `${s / 60}분`}
            </text>
          </g>
        );
      })}
      {[0, 6, 12, 18].map((h) => {
        const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
        const lx = c + Math.cos(a) * (R1 + 12);
        const ly = c + Math.sin(a) * (R1 + 12);
        return (
          <g key={h}>
            <path d={`M${f(c + Math.cos(a) * R0)} ${f(c + Math.sin(a) * R0)}L${f(c + Math.cos(a) * R1)} ${f(c + Math.sin(a) * R1)}`} stroke="var(--line)" />
            <text x={f(lx)} y={f(ly + 3)} textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--muted)">
              {h === 0 ? "자정" : h === 12 ? "정오" : `${h}시`}
            </text>
          </g>
        );
      })}
      {[...byDay.values()].map((rs, i) =>
        rs.length > 1 ? (
          <polyline key={i} points={rs.map((r) => `${f(pos(r).x)},${f(pos(r).y)}`).join(" ")} fill="none" stroke="var(--muted)" strokeOpacity={0.28} strokeWidth={0.8} />
        ) : null,
      )}
      {list.map((r, i) => {
        const p = pos(r);
        const size = 1.4 + Math.sqrt(r.sec / maxSec) * 3.6;
        return (
          <g key={i}>
            {(glow || r.sec >= 5400) && <circle cx={f(p.x)} cy={f(p.y)} r={f(size * 2.4)} fill={SUBJECT_COLOR[r.subject]} opacity={0.16} />}
            <circle cx={f(p.x)} cy={f(p.y)} r={f(size)} fill={SUBJECT_COLOR[r.subject]} />
          </g>
        );
      })}
      <circle cx={c} cy={c} r={R0 - 6} fill="var(--surface)" stroke="var(--line)" />
      <text x={c} y={c + 3} textAnchor="middle" fontSize="8" fill="var(--faint)">
        {list.length}개
      </text>
    </svg>
  );
}

// ───────────────────────── 과목 흐름 (강줄기) ─────────────────────────
/** 주별 과목 구성을 가운데 기준으로 쌓은 부드러운 띠 — 어떤 과목이 불어나고 줄어드는지 */
export function SubjectStream({ weeks, w = W }: { weeks: { week: number; by: BySubject; total: number }[]; w?: number }) {
  const H = 170;
  const [left, right, top, bottom] = [6, w - 6, 10, H - 20];
  const mid = (top + bottom) / 2;
  const n = weeks.length;
  const max = Math.max(3600, ...weeks.map((w) => w.total));
  const x = (i: number) => left + (n === 1 ? (right - left) / 2 : (i / (n - 1)) * (right - left));
  const scale = (v: number) => (v / max) * (bottom - top) * 0.92;
  // 각 주의 과목별 [아래, 위] 위치 (가운데 정렬)
  const bands = RANKED_SUBJECTS.map(() => [] as { y0: number; y1: number }[]);
  weeks.forEach((w) => {
    let y = mid - scale(w.total) / 2;
    RANKED_SUBJECTS.forEach((s, k) => {
      const h = scale(w.by[s]);
      bands[k].push({ y0: y, y1: y + h });
      y += h;
    });
  });
  const smooth = (pts: [number, number][]) => {
    if (pts.length === 1) return `L${f(pts[0][0])} ${f(pts[0][1])}`;
    let d = "";
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const cx = (x0 + x1) / 2;
      d += ` C${f(cx)} ${f(y0)} ${f(cx)} ${f(y1)} ${f(x1)} ${f(y1)}`;
    }
    return d;
  };
  const every = Math.max(1, Math.ceil(n / 6));
  return (
    <svg viewBox={`0 0 ${w} ${H}`} className="block h-auto w-full" role="img" aria-label="주별 과목 흐름">
      <path d={`M${left} ${mid}H${right}`} stroke="var(--line)" strokeDasharray="2 4" />
      {bands.map((b, k) => {
        if (!b.some((p) => p.y1 - p.y0 > 0.3)) return null;
        const topPts = b.map((p, i) => [x(i), p.y0] as [number, number]);
        const botPts = b.map((p, i) => [x(i), p.y1] as [number, number]).reverse();
        const d = `M${f(topPts[0][0])} ${f(topPts[0][1])}${smooth(topPts)} L${f(botPts[0][0])} ${f(botPts[0][1])}${smooth(botPts)} Z`;
        return <path key={k} d={d} fill={SUBJECT_COLOR[RANKED_SUBJECTS[k]]} fillOpacity={0.88} stroke="var(--surface)" strokeWidth={0.6} />;
      })}
      {weeks.map((w, i) =>
        i % every === 0 || i === n - 1 ? (
          <text key={w.week} x={f(x(i))} y={H - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fontSize="8" fill="var(--faint)">
            {i === n - 1 ? "이번 주" : `${dayLabel(w.week)}주`}
          </text>
        ) : null,
      )}
    </svg>
  );
}

