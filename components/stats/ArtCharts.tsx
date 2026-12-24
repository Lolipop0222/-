"use client";

/**
 * 공부 통계 — 아트로 보기 (2026-12-06, 사용자: "가독성이 조금 떨어지더라도 창의적이고 아름답게 내 공부 시간을 표시").
 * 공부 도시 · 공부 음파 · 공부 행성계. (나이테·과목 꽃은 사용자가 별로라고 해서 뺐다 — 커밋 0927e32에 있음) 정확한 숫자보다 "느낌"을 보여 주는 그림이라 카드마다 읽는 법을 적는다.
 * SVG 직접, 색은 토큰과 과목 색(var(--s-*))만. 무작위처럼 보이는 모양은 날짜로 만든 고정 값(hash)이라 그릴 때마다 같다.
 */

import { useId } from "react";
import { dayLabel, hmText, minuteOfDay, weekdayOf, type BySubject, type DayStat, type Rec } from "@/lib/stats";
import { RANKED_SUBJECTS, SUBJECT_COLOR, type RankedSubject } from "@/lib/subjects";

const W = 320;
const f = (n: number) => +n.toFixed(2);
const DAY = 86_400_000;
const KST = 9 * 3600_000;

/** 0~1 고정 난수 (같은 i면 같은 값) */
const hash = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const topSubject = (by: BySubject): RankedSubject | null => {
  let best: RankedSubject | null = null;
  for (const s of RANKED_SUBJECTS) if (by[s] > 0 && (!best || by[s] > by[best])) best = s;
  return best;
};

/** 날짜별 합계를 주(월요일)별로 묶는다 */
function byWeek(days: DayStat[]): DayStat[] {
  const out: DayStat[] = [];
  for (const d of days) {
    const mon = d.day - weekdayOf(d.day);
    let w = out[out.length - 1];
    if (!w || w.day !== mon) {
      w = { day: mon, total: 0, by: Object.fromEntries(RANKED_SUBJECTS.map((s) => [s, 0])) as BySubject };
      out.push(w);
    }
    w.total += d.total;
    for (const s of RANKED_SUBJECTS) w.by[s] += d.by[s];
  }
  return out;
}

// ───────────────────────── 공부 도시 ─────────────────────────
const NICE_MIN = [5, 10, 15, 20, 30, 60, 90, 120, 180, 240, 360, 480, 600];

/** 건물 하나 = 하루(긴 기간은 한 주), 불 켜진 창문 하나 = 정해진 분만큼, 창문 색 = 과목 */
export function StudyCity({ days, today, w = W, h: H = 230 }: { days: DayStat[]; today: number; w?: number; h?: number }) {
  const id = useId().replace(/:/g, "");
  const weekly = days.length > 31;
  const units = weekly ? byWeek(days) : days;
  const n = units.length;
  const ground = H - 22;
  const sky = 34;
  const slot = (w - 12) / n;
  const bw = Math.max(4, slot * 0.78);
  const cols = Math.max(1, Math.min(4, Math.floor((bw - 2) / 4.2)));
  const cell = 5.6;
  const rowsMax = Math.floor((ground - sky - 10) / cell);
  const max = Math.max(1, ...units.map((u) => u.total));
  const need = max / 60 / (cols * rowsMax);
  const unit = NICE_MIN.find((m) => m >= need) ?? Math.ceil(need / 60) * 60; // 창문 하나 = unit분
  const stars = Array.from({ length: 26 }, (_, i) => ({ x: 6 + hash(i * 3.1) * (w - 12), y: 6 + hash(i * 7.7) * (ground - 80), r: 0.4 + hash(i * 1.3) * 0.9 }));
  const every = Math.max(1, Math.ceil(n / 7));
  return (
    <svg viewBox={`0 0 ${w} ${H}`} className="block h-auto w-full" role="img" aria-label="공부 도시">
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity={0.16} />
          <stop offset="1" stopColor="var(--accent)" stopOpacity={0} />
        </linearGradient>
        <mask id={`${id}moon`}>
          <circle cx={w - 34} cy={26} r={11} fill="white" />
          <circle cx={w - 29} cy={22} r={10} fill="black" />
        </mask>
      </defs>
      <rect x={0} y={0} width={w} height={ground} rx={8} fill={`url(#${id}sky)`} />
      {stars.map((s, i) => (
        <circle key={i} cx={f(s.x)} cy={f(s.y)} r={f(s.r)} fill="var(--faint)" />
      ))}
      <circle cx={w - 34} cy={26} r={11} fill="var(--brand-gold)" mask={`url(#${id}moon)`} />
      {units.map((u, i) => {
        const lit = Math.round(u.total / 60 / unit);
        const rows = Math.max(1, Math.ceil(lit / cols));
        const h = rows * cell + 6;
        const x = 6 + slot * i + (slot - bw) / 2;
        const y = ground - h;
        // 불 켜진 창문 색: 과목 비율대로 (아래층부터)
        const colors: string[] = [];
        if (lit > 0) {
          const parts = RANKED_SUBJECTS.map((s) => ({ s, v: (u.by[s] / Math.max(1, u.total)) * lit }));
          const base = parts.map((p) => Math.floor(p.v));
          let left = lit - base.reduce((a, b) => a + b, 0);
          parts
            .map((p, k) => ({ k, r: p.v - base[k] }))
            .sort((a, b) => b.r - a.r)
            .forEach(({ k }) => {
              if (left > 0) {
                base[k]++;
                left--;
              }
            });
          RANKED_SUBJECTS.forEach((s, k) => {
            for (let j = 0; j < base[k]; j++) colors.push(SUBJECT_COLOR[s]);
          });
        }
        const isToday = !weekly ? u.day === today : today - u.day < 7 && today >= u.day;
        const roof = hash(u.day);
        const ww = (bw - 2) / cols;
        return (
          <g key={u.day}>
            {roof > 0.62 && lit > 2 && <rect x={f(x + bw * 0.25)} y={f(y - 5)} width={f(bw * 0.5)} height={5} fill="var(--surface-2)" stroke="var(--line)" strokeWidth={0.5} />}
            {isToday && (
              <g>
                <path d={`M${f(x + bw / 2)} ${f(y)}V${f(y - 14)}`} stroke="var(--muted)" strokeWidth={0.8} />
                <circle className="art-blink" cx={f(x + bw / 2)} cy={f(y - 15)} r={1.8} fill="var(--danger)" />
              </g>
            )}
            <rect x={f(x)} y={f(y)} width={f(bw)} height={f(h)} rx={0.8} fill="var(--surface-2)" stroke="var(--line)" strokeWidth={0.6} />
            {Array.from({ length: rows * cols }, (_, j) => {
              const row = Math.floor(j / cols);
              const col = j % cols;
              const wx = x + 1 + col * ww + ww * 0.18;
              const wy = ground - 3 - (row + 1) * cell + cell * 0.2;
              const c = colors[j];
              return <rect key={j} x={f(wx)} y={f(wy)} width={f(ww * 0.64)} height={f(cell * 0.6)} rx={0.4} fill={c ?? "var(--line)"} opacity={c ? 0.95 : 0.6} />;
            })}
            {(i % every === 0 || i === n - 1) && (
              <text x={f(x + bw / 2)} y={H - 8} textAnchor="middle" fontSize="7.5" fill={isToday ? "var(--text)" : "var(--faint)"}>
                {isToday ? (weekly ? "이번 주" : "오늘") : dayLabel(u.day)}
              </text>
            )}
          </g>
        );
      })}
      <rect x={0} y={ground} width={w} height={1.2} fill="var(--muted)" opacity={0.6} />
      <text x={8} y={14} fontSize="8.5" fill="var(--muted)">
        창문 하나 = {unit >= 60 ? `${unit / 60}시간` : `${unit}분`}
      </text>
    </svg>
  );
}

// ───────────────────────── 공부 음파 ─────────────────────────
const BARS = 96;

/** 이 기간 전체를 한 곡처럼 — 시간 순서대로 공부한 양이 소리 크기. 막대 색 = 그 구간에 가장 많이 한 과목 */
export function StudyWave({ recs, from, to, w = W }: { recs: Rec[]; from: number; to: number; w?: number }) {
  const H = 184;
  const mid = 84;
  const amp = 58;
  const t0 = from * DAY - KST;
  const span = (to - from + 1) * DAY;
  const bin = span / BARS;
  const vals = Array.from({ length: BARS }, () => Object.fromEntries(RANKED_SUBJECTS.map((s) => [s, 0])) as BySubject);
  for (const r of recs) {
    let a = r.start;
    const end = r.start + r.sec * 1000;
    while (a < end) {
      const k = Math.floor((a - t0) / bin);
      const stop = Math.min(end, t0 + (k + 1) * bin);
      if (k >= 0 && k < BARS) vals[k][r.subject] += (stop - a) / 1000;
      a = stop;
    }
  }
  const tot = vals.map((v) => RANKED_SUBJECTS.reduce((a, s) => a + v[s], 0));
  // 살짝 부드럽게 (소리처럼 이어지게)
  const sm = tot.map((v, i) => (v * 2 + (tot[i - 1] ?? v) * 0.5 + (tot[i + 1] ?? v) * 0.5) / 3);
  const max = Math.max(1, ...sm);
  const peak = sm.indexOf(Math.max(...sm));
  const bw = (w - 12) / BARS;
  const sum = tot.reduce((a, b) => a + b, 0);
  const peakDay = Math.floor((t0 + (peak + 0.5) * bin + KST) / DAY);
  return (
    <svg viewBox={`0 0 ${w} ${H}`} className="block h-auto w-full" role="img" aria-label="공부 음파">
      <path d={`M6 ${mid}H${w - 6}`} stroke="var(--line)" strokeWidth={0.6} />
      {sm.map((v, i) => {
        const top = topSubject(vals[i]);
        const h = v > 0 ? Math.max(1.5, Math.pow(v / max, 0.7) * amp) : 0.8;
        const x = 6 + i * bw + bw * 0.18;
        return <rect key={i} x={f(x)} y={f(mid - h)} width={f(bw * 0.64)} height={f(h * 2)} rx={f(bw * 0.32)} fill={top ? SUBJECT_COLOR[top] : "var(--line)"} opacity={top ? 0.55 + 0.45 * (v / max) : 0.8} />;
      })}
      {sum > 0 && (
        <g>
          <path d={`M${f(6 + (peak + 0.5) * bw)} ${f(mid - amp - 6)}l-3 -5h6z`} fill="var(--text)" />
          <text x={f(Math.min(w - 40, Math.max(40, 6 + (peak + 0.5) * bw)))} y={f(mid - amp - 14)} textAnchor="middle" fontSize="8" fill="var(--text)">
            최고조 · {dayLabel(peakDay)}
          </text>
        </g>
      )}
      {/* 재생 막대 */}
      <g transform={`translate(0 ${H - 34})`}>
        <circle cx={16} cy={12} r={9} fill="var(--accent)" />
        <path d="M13.5 7.8v8.4l7-4.2z" fill="var(--bg)" />
        <rect x={32} y={10.8} width={w - 40} height={2.4} rx={1.2} fill="var(--line)" />
        <rect x={32} y={10.8} width={w - 40} height={2.4} rx={1.2} fill="var(--accent)" opacity={0.85} />
        <circle cx={w - 8} cy={12} r={3.6} fill="var(--text)" />
        <text x={32} y={28} fontSize="8" fill="var(--faint)">
          {dayLabel(from)}
        </text>
        <text x={w - 8} y={28} textAnchor="end" fontSize="8" fill="var(--faint)">
          {hmText(sum)} · 오늘
        </text>
      </g>
    </svg>
  );
}

// ───────────────────────── 공부 행성계 ─────────────────────────
/** 과목 = 행성. 궤도 위 위치 = 그 과목을 주로 시작한 시각(0시가 위), 크기 = 공부 시간, 위성 = 공부한 날 수 */
/** compact = 2×2 위젯용(2026-12-07 "행성 내용이 안 보여"): 바깥 궤도까지만 잘라 보이고, 행성·글자를 키우고, 0시·12시 글자는 뺀다 */
export function SubjectOrbits({ recs, by, total, compact = false }: { recs: Rec[]; by: BySubject; total: number; compact?: boolean }) {
  const id = useId().replace(/:/g, "");
  const H = 300;
  const cx = W / 2;
  const cy = H / 2;
  const max = Math.max(1, ...RANKED_SUBJECTS.map((s) => by[s]));
  const planets = RANKED_SUBJECTS.map((s, k) => {
    const mine = recs.filter((r) => r.subject === s);
    // 시작 시각의 원형 평균 (23시와 1시의 평균이 12시가 되지 않게), 시간으로 무게
    let sx = 0;
    let sy = 0;
    for (const r of mine) {
      const a = (minuteOfDay(r.start) / 1440) * Math.PI * 2;
      sx += Math.sin(a) * r.sec;
      sy += Math.cos(a) * r.sec;
    }
    const ang = mine.length ? Math.atan2(sx, sy) : (k / 6) * Math.PI * 2;
    const days = new Set(mine.map((r) => r.day)).size;
    const R = 34 + k * 19;
    const size = (by[s] > 0 ? 3 + Math.sqrt(by[s] / max) * 8.5 : 2) * (compact ? 1.45 : 1);
    const minute = Math.round(((((ang / (Math.PI * 2)) * 1440) % 1440) + 1440) % 1440);
    return { s, k, R, ang, size, days, minute, x: cx + R * Math.sin(ang), y: cy - R * Math.cos(ang), on: by[s] > 0 };
  });
  // 위젯(compact): 글자는 과목 이름만(자리가 곧 시각), 겹치면 아래로 비켜 놓는다
  const labelY = new Map<string, number>();
  if (compact) {
    const placed: { x: number; y: number }[] = [];
    for (const p of [...planets].filter((q) => q.on).sort((a, b) => a.y - b.y)) {
      let y = p.y > cy + 85 ? p.y - p.size - 6 : p.y + p.size + 16;
      // 다른 글자나 다른 행성과 겹치면 15씩 아래로
      const hit = (yy: number) =>
        placed.some((q) => Math.abs(q.x - p.x) < 34 && Math.abs(q.y - yy) < 15) ||
        planets.some((q) => q.on && q.s !== p.s && Math.abs(q.x - p.x) < q.size + 15 && Math.abs(q.y - (yy - 5)) < q.size + 6);
      for (let n = 0; n < 6 && hit(y); n++) y += 15;
      placed.push({ x: p.x, y });
      labelY.set(p.s, y);
    }
  }
  return (
    <svg viewBox={compact ? `${cx - 141} ${cy - 141} 282 282` : `0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="공부 행성계">
      <defs>
        <radialGradient id={`${id}sun`}>
          <stop offset="0" stopColor="var(--brand-gold)" stopOpacity={1} />
          <stop offset="0.55" stopColor="var(--brand-gold)" stopOpacity={0.55} />
          <stop offset="1" stopColor="var(--brand-gold)" stopOpacity={0} />
        </radialGradient>
      </defs>
      {/* 시계 눈금 (24시간) — 글자는 위·아래만 (옆은 행성 이름과 겹쳐서) */}
      {Array.from({ length: 24 }, (_, h) => {
        const a = (h / 24) * Math.PI * 2;
        const r1 = h % 6 ? 134 : 132;
        return <path key={h} d={`M${f(cx + r1 * Math.sin(a))} ${f(cy - r1 * Math.cos(a))}L${f(cx + 137 * Math.sin(a))} ${f(cy - 137 * Math.cos(a))}`} stroke="var(--faint)" strokeWidth={h % 6 ? 0.5 : 1} />;
      })}
      {!compact && (
        <>
          <text x={cx} y={9} textAnchor="middle" fontSize="8" fill="var(--faint)">
            0시
          </text>
          <text x={cx} y={H - 2} textAnchor="middle" fontSize="8" fill="var(--faint)">
            12시
          </text>
        </>
      )}
      {planets.map((p) => (
        <circle key={`o${p.s}`} cx={cx} cy={cy} r={p.R} fill="none" stroke="var(--line)" strokeWidth={0.6} strokeDasharray={p.on ? undefined : "2 3"} />
      ))}
      {/* 꼬리: 과목 몫만큼 궤도 위에 지나온 자취 */}
      {planets.map((p) => {
        if (!p.on || !total) return null;
        const sweep = Math.min(Math.PI * 1.6, (by[p.s] / total) * Math.PI * 2);
        const a0 = p.ang - sweep;
        const large = sweep > Math.PI ? 1 : 0;
        const x0 = cx + p.R * Math.sin(a0);
        const y0 = cy - p.R * Math.cos(a0);
        return <path key={`t${p.s}`} d={`M${f(x0)} ${f(y0)}A${p.R} ${p.R} 0 ${large} 1 ${f(p.x)} ${f(p.y)}`} fill="none" stroke={SUBJECT_COLOR[p.s]} strokeWidth={2.2} strokeLinecap="round" opacity={0.35} />;
      })}
      <circle cx={cx} cy={cy} r={compact ? 30 : 24} fill={`url(#${id}sun)`} />
      <circle cx={cx} cy={cy} r={compact ? 14 : 11} fill="var(--brand-gold)" />
      {planets.map((p) => (
        <g key={p.s}>
          {Array.from({ length: Math.min(12, p.days) }, (_, j) => {
            const a = (j / Math.min(12, p.days)) * Math.PI * 2 + p.k;
            const rr = p.size + (compact ? 4.5 : 3.2);
            return <circle key={j} cx={f(p.x + rr * Math.cos(a))} cy={f(p.y + rr * Math.sin(a))} r={compact ? 1.4 : 0.9} fill="var(--muted)" />;
          })}
          <circle cx={f(p.x)} cy={f(p.y)} r={f(p.size)} fill={p.on ? SUBJECT_COLOR[p.s] : "var(--surface-2)"} stroke={p.on ? "none" : "var(--line)"} />
          {p.on && <circle cx={f(p.x - p.size * 0.3)} cy={f(p.y - p.size * 0.3)} r={f(p.size * 0.35)} fill="var(--text)" opacity={0.25} />}
          {(!compact || p.on) && (
            <text x={f(p.x)} y={f(labelY.get(p.s) ?? p.y + p.size + 10.5)} textAnchor="middle" fontSize={compact ? 14 : 8} fontWeight={700} fill={p.on ? SUBJECT_COLOR[p.s] : "var(--faint)"}>
              {p.s}
              {p.on && !compact ? ` ${String(Math.floor(p.minute / 60)).padStart(2, "0")}시` : ""}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
