"use client";

/**
 * 인강 탭 그래프 (SVG 직접, 색은 토큰·과목 색만). lib/lectures.ts의 통계를 그린다.
 */

import { WEEKDAYS, dayLabel, weekdayOf } from "@/lib/stats";

const W = 320;
const f = (n: number) => +n.toFixed(2);
const niceCount = (v: number) => {
  const steps = [2, 4, 6, 8, 10, 12, 15, 20, 30, 40, 50, 100];
  return steps.find((s) => s >= v) ?? Math.ceil(v / 50) * 50;
};

/** 진도 고리 */
export function ProgressRing({ pct, color, size = 120, label, sub }: { pct: number; color: string; size?: number; label: string; sub?: string }) {
  const R = 52;
  const C = 2 * Math.PI * R;
  const p = Math.max(0, Math.min(100, pct));
  return (
    <svg viewBox="0 0 140 140" width={size} height={size} role="img" aria-label={`진도 ${Math.round(p)}%`} className="shrink-0">
      <circle cx="70" cy="70" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="12" />
      <circle
        cx="70"
        cy="70"
        r={R}
        fill="none"
        stroke={color}
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray={`${f((C * p) / 100)} ${f(C)}`}
        transform="rotate(-90 70 70)"
        className="lec-ring"
      />
      <text x="70" y={sub ? 70 : 76} textAnchor="middle" fontSize="26" fontWeight="800" fill="var(--text)">
        {label}
      </text>
      {sub && (
        <text x="70" y="92" textAnchor="middle" fontSize="11" fill="var(--muted)">
          {sub}
        </text>
      )}
    </svg>
  );
}

/** 날짜별 들은 강 수 막대. segments가 있으면 쌓는다(커리별) */
export function CountBars({
  days,
  today,
  color = "var(--accent)",
  label = "날짜별 들은 강의 수",
}: {
  days: { day: number; total: number; segments?: { color: string; count: number }[] }[];
  today: number;
  color?: string;
  label?: string;
}) {
  const H = 150;
  const [left, right, top, bottom] = [24, W - 6, 12, H - 22];
  const max = niceCount(Math.max(2, ...days.map((d) => d.total)));
  const n = days.length;
  const slot = (right - left) / n;
  const bw = Math.max(2, Math.min(18, slot * 0.66));
  const every = Math.max(1, Math.ceil(n / 7));
  const avg = days.reduce((a, d) => a + d.total, 0) / Math.max(1, n);
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={label}>
      {[0, 0.5, 1].map((k) => (
        <g key={k}>
          <path d={`M${left} ${f(bottom - (bottom - top) * k)}H${right}`} stroke="var(--line)" strokeDasharray={k ? "2 3" : undefined} />
          <text x={left - 4} y={f(bottom - (bottom - top) * k + 3)} textAnchor="end" fontSize="8" fill="var(--faint)">
            {Math.round(max * k)}
          </text>
        </g>
      ))}
      {days.map((d, i) => {
        const x = left + slot * i + (slot - bw) / 2;
        let yy = bottom;
        const segs = d.segments?.length ? d.segments : [{ color, count: d.total }];
        return (
          <g key={d.day}>
            {segs.map((s, k) => {
              if (!s.count) return null;
              const h = (s.count / max) * (bottom - top);
              yy -= h;
              return <rect key={k} x={f(x)} y={f(yy)} width={f(bw)} height={f(h)} rx={k === segs.length - 1 ? 2 : 0} fill={s.color} opacity={d.day === today ? 1 : 0.85} />;
            })}
            {d.total > 0 && n <= 16 && (
              <text x={f(x + bw / 2)} y={f(yy - 3)} textAnchor="middle" fontSize="8" fontWeight="700" fill="var(--muted)">
                {d.total}
              </text>
            )}
            {i % every === 0 && (
              <text x={f(x + bw / 2)} y={H - 8} textAnchor="middle" fontSize="8" fill={d.day === today ? "var(--text)" : "var(--faint)"}>
                {d.day === today ? "오늘" : n <= 7 ? WEEKDAYS[weekdayOf(d.day)] : dayLabel(d.day)}
              </text>
            )}
          </g>
        );
      })}
      {avg > 0 && (
        <g>
          <path d={`M${left} ${f(y(avg))}H${right}`} stroke="var(--accent)" strokeWidth={1.1} strokeDasharray="4 3" />
          <text x={left + 3} y={f(y(avg) - 3)} textAnchor="start" fontSize="8" fontWeight="700" fill="var(--accent)" stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">
            평균 {Math.round(avg * 10) / 10}강
          </text>
        </g>
      )}
    </svg>
  );
}

/**
 * 진도 그래프: 지금까지 누적 진도(실선) + 이 속도로 갔을 때(점선) + 목표일(세로선)·전체 강 수(가로선)
 */
export function BurnUp({
  cumulative,
  total,
  today,
  etaDay,
  targetDay,
  color,
}: {
  cumulative: { day: number; done: number }[];
  total: number;
  today: number;
  etaDay: number | null;
  targetDay: number | null;
  color: string;
}) {
  const H = 170;
  const [left, right, top, bottom] = [28, W - 10, 14, H - 22];
  const first = cumulative[0]?.day ?? today;
  const lastDay = Math.max(today, etaDay ?? today, targetDay ?? today, first + 6);
  const span = Math.max(1, lastDay - first);
  const x = (d: number) => left + ((d - first) / span) * (right - left);
  const y = (v: number) => bottom - (v / Math.max(1, total)) * (bottom - top);
  const pts = cumulative.map((c) => `${f(x(c.day))},${f(y(c.done))}`).join(" ");
  const now = cumulative[cumulative.length - 1]?.done ?? 0;
  const area = cumulative.length ? `M${f(x(first))} ${bottom} L${pts.replace(/ /g, " L")} L${f(x(today))} ${bottom} Z` : "";
  const ticks = [first, Math.round(first + span / 2), lastDay];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="진도 그래프">
      {[0, 0.5, 1].map((k) => (
        <g key={k}>
          <path d={`M${left} ${f(y(total * k))}H${right}`} stroke="var(--line)" strokeDasharray={k === 0 ? undefined : "2 3"} />
          <text x={left - 4} y={f(y(total * k) + 3)} textAnchor="end" fontSize="8" fill="var(--faint)">
            {Math.round(total * k)}
          </text>
        </g>
      ))}
      {targetDay !== null && targetDay >= first && (
        <g>
          <path d={`M${f(x(targetDay))} ${top - 4}V${bottom}`} stroke="var(--warn)" strokeWidth={1.2} strokeDasharray="3 3" />
          <text x={f(x(targetDay))} y={top - 6 < 6 ? 8 : top - 6} textAnchor={x(targetDay) > right - 30 ? "end" : "middle"} fontSize="8" fontWeight="700" fill="var(--warn)">
            목표 {dayLabel(targetDay)}
          </text>
        </g>
      )}
      {area && <path d={area} fill={color} fillOpacity={0.14} />}
      {cumulative.length > 1 && <polyline points={pts} fill="none" stroke={color} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />}
      {etaDay !== null && etaDay > today && now < total && (
        <g>
          <path d={`M${f(x(today))} ${f(y(now))}L${f(x(etaDay))} ${f(y(total))}`} stroke={color} strokeWidth={1.6} strokeDasharray="4 4" opacity={0.8} />
          <circle cx={f(x(etaDay))} cy={f(y(total))} r={3.5} fill="var(--surface)" stroke={color} strokeWidth={2} />
          <text x={f(Math.min(x(etaDay), right))} y={f(y(total) + 13)} textAnchor="end" fontSize="8" fontWeight="700" fill={color} stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">
            예상 완강 {dayLabel(etaDay)}
          </text>
        </g>
      )}
      <circle cx={f(x(today))} cy={f(y(now))} r={4} fill={color} />
      {ticks.map((d, i) => (
        <text key={i} x={f(x(d))} y={H - 8} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} fontSize="8" fill="var(--faint)">
          {d === today ? "오늘" : dayLabel(d)}
        </text>
      ))}
    </svg>
  );
}

/** 요일별 평균 강 수 */
export function WeekdayCount({ avgs, color }: { avgs: number[]; color: string }) {
  const H = 120;
  const [left, right, top, bottom] = [8, W - 8, 16, H - 20];
  const max = Math.max(0.5, ...avgs);
  const slot = (right - left) / 7;
  const best = avgs.indexOf(Math.max(...avgs));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="요일별 평균 강의 수">
      <path d={`M${left} ${bottom}H${right}`} stroke="var(--line)" />
      {avgs.map((v, i) => {
        const h = (v / max) * (bottom - top);
        const x = left + slot * i + slot * 0.2;
        return (
          <g key={i}>
            <rect x={f(x)} y={f(bottom - h)} width={f(slot * 0.6)} height={f(h)} rx={3} fill={color} opacity={i === best && v > 0 ? 1 : 0.45} />
            {v > 0 && (
              <text x={f(x + slot * 0.3)} y={f(bottom - h - 4)} textAnchor="middle" fontSize="8" fill="var(--muted)">
                {Math.round(v * 10) / 10}
              </text>
            )}
            <text x={f(x + slot * 0.3)} y={H - 6} textAnchor="middle" fontSize="9" fill="var(--faint)">
              {WEEKDAYS[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
