"use client";

import { useState } from "react";
import { RESULT_MARK, RESULT_NAME, type Result } from "@/lib/review";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { okRate, tallyN, weekLabel, type Analysis, type CauseRow, type HardRow, type RoundRow, type Tally, type UnitRow, type WeekRow } from "@/lib/wbAnalysis";
import { baseInterval } from "@/lib/review";
import { numLabel } from "@/lib/workbooks";

/**
 * 오답 분석 그래프 (app/workbooks/analysis). 색은 토큰만 — ○ live · △ warn · × danger(늘 기호와 같이),
 * 크기(오답 수·원인 수)는 강조색 한 가지 진하기로.
 */

const RC: Record<Result, string> = { o: "var(--live)", tri: "var(--warn)", x: "var(--danger)" };
const ORDER: Result[] = ["o", "tri", "x"];
const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);

export function ResultLegend() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
      {ORDER.map((r) => (
        <span key={r} className="flex items-center gap-1">
          <span className="grid size-3.5 place-items-center rounded-sm text-[9px] font-bold text-bg" style={{ background: RC[r] }}>
            {RESULT_MARK[r]}
          </span>
          {RESULT_NAME[r]}
        </span>
      ))}
    </div>
  );
}

/** ○△× 비율 막대 (100%) — 칸 사이 2px */
function ResultBar({ t, label }: { t: Tally; label: string }) {
  const n = tallyN(t);
  return (
    <div className="flex h-5 w-full gap-[2px] overflow-hidden rounded-md bg-surface-2">
      {n > 0 &&
        ORDER.filter((r) => t[r] > 0).map((r) => (
          <div
            key={r}
            className="grid h-full min-w-[3px] place-items-center text-[10px] font-bold text-bg"
            style={{ width: `${(t[r] / n) * 100}%`, background: RC[r] }}
            title={`${label} ${RESULT_NAME[r]} ${t[r]}개 (${Math.round((t[r] / n) * 100)}%)`}
          >
            {t[r] / n >= 0.12 ? RESULT_MARK[r] : ""}
          </div>
        ))}
    </div>
  );
}

/** 회독별 / 복습 회차별 정답률 */
export function RoundChart({ rows, kind, iv }: { rows: RoundRow[]; kind: "pass" | "review"; iv: number[] }) {
  const name = (r: number) => (kind === "pass" ? `${r}회독` : `${r}회차`);
  const shown = kind === "review" ? rows.slice(0, 8) : rows;
  return (
    <div className="space-y-2.5">
      {shown.map((row, i) => {
        const rate = okRate(row.t);
        const prev = i > 0 ? okRate(shown[i - 1].t) : null;
        const diff = rate !== null && prev !== null ? Math.round((rate - prev) * 100) : null;
        return (
          <div key={row.round}>
            <div className="mb-1 flex items-baseline gap-2 text-[12px]">
              <span className="w-12 shrink-0 font-semibold">{name(row.round)}</span>
              {kind === "review" && <span className="shrink-0 text-faint">{baseInterval(row.round - 1, iv)}일 뒤</span>}
              <span className="ml-auto num shrink-0 text-muted">{tallyN(row.t)}문제</span>
              <span className="num w-11 shrink-0 text-right font-bold">{pct(rate)}</span>
              <span className={`num w-10 shrink-0 text-right text-[11px] ${diff === null ? "text-faint" : diff >= 0 ? "text-live" : "text-danger"}`}>
                {diff === null ? "" : `${diff >= 0 ? "▲" : "▼"}${Math.abs(diff)}`}
              </span>
            </div>
            <ResultBar t={row.t} label={name(row.round)} />
            {row.carry && row.carry.prev > 0 && (
              <p className="mt-1 text-[11px] text-muted">
                {row.round - 1}회독에 틀린 {row.carry.prev}문제 중 <b className="text-text">{row.carry.ok}문제({Math.round((row.carry.ok / row.carry.prev) * 100)}%)</b>를 이번엔 맞혔어요
                {row.carry.slip > 0 ? ` · 맞혔던 문제 중 ${row.carry.slip}문제는 이번에 틀림` : ""}
              </p>
            )}
            {kind === "review" && row.avgSec !== null && (
              <p className="mt-0.5 text-[11px] text-faint">한 문제 평균 {row.avgSec >= 60 ? `${Math.floor(row.avgSec / 60)}분 ${row.avgSec % 60}초` : `${row.avgSec}초`}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** 단원별 오답률 — 막대 = 그 단원 첫 풀이 중 ×(진한)·△(옅은) 비율, 0~100% 고정 눈금 */
export function UnitChart({ units, showBook }: { units: UnitRow[]; showBook: boolean }) {
  const [all, setAll] = useState(false);
  const list = all ? units : units.slice(0, 8);
  return (
    <div>
      <div className="space-y-2">
        {list.map((u) => {
          const n = tallyN(u.t);
          return (
            <div key={u.key} title={`${u.name}: 첫 풀이 ${n}문제 중 × ${u.t.x} · △ ${u.t.tri}`}>
              <div className="mb-0.5 flex items-baseline gap-2 text-[12px]">
                {showBook && <span className="size-1.5 shrink-0 translate-y-[-1px] rounded-full" style={{ background: SUBJECT_COLOR[u.wb.subject] }} />}
                <span className="min-w-0 flex-1 truncate">
                  {showBook && <span className="text-muted">{u.wb.title} · </span>}
                  <span className="font-semibold">{u.name}</span>
                </span>
                <span className="num shrink-0 text-muted">
                  {u.t.x + u.t.tri}/{n}
                </span>
                <span className="num w-10 shrink-0 text-right font-bold">{Math.round(u.rate * 100)}%</span>
              </div>
              <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-surface-2">
                {u.t.x > 0 && <div style={{ width: `${(u.t.x / n) * 100}%`, background: RC.x }} />}
                {u.t.tri > 0 && <div style={{ width: `${(u.t.tri / n) * 100}%`, background: RC.tri }} />}
              </div>
            </div>
          );
        })}
      </div>
      {units.length > 8 && (
        <button onClick={() => setAll(!all)} className="mt-2 w-full py-1 text-[12px] font-semibold text-muted">
          {all ? "접기" : `단원 ${units.length}개 모두 보기`}
        </button>
      )}
    </div>
  );
}

/** 틀린 원인 — 막대 = 그 원인으로 표시한 횟수(첫 풀이·복습 △×), 옆에 다시 틀린 비율 */
export function CauseChart({ causes }: { causes: CauseRow[] }) {
  const total = causes.reduce((s, c) => s + c.n, 0);
  const max = Math.max(1, ...causes.map((c) => c.n));
  const top = [...causes].filter((c) => c.key !== "none").sort((a, b) => b.n - a.n)[0];
  return (
    <div className="space-y-2">
      {causes
        .filter((c) => c.n > 0 || c.key !== "none")
        .map((c) => (
          <div key={c.key} title={`${c.label} ${c.n}번${c.items ? ` · 복습 문제 ${c.items}개 중 ${c.again}개 다시 틀림` : ""}`}>
            <div className="mb-0.5 flex items-baseline gap-2 text-[12px]">
              <span className={`min-w-0 flex-1 truncate ${c.key === "none" ? "text-muted" : "font-semibold"}`}>{c.label}</span>
              {c.items > 0 && <span className="shrink-0 text-[11px] text-faint">다시 틀림 {Math.round((c.again / c.items) * 100)}%</span>}
              <span className="num w-16 shrink-0 text-right">
                <b>{c.n}</b>
                <span className="text-muted"> · {total ? Math.round((c.n / total) * 100) : 0}%</span>
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full"
                style={{ width: `${(c.n / max) * 100}%`, background: c.key === "none" ? "var(--faint)" : "var(--accent)", opacity: c.key === top?.key ? 1 : 0.55 }}
              />
            </div>
          </div>
        ))}
    </div>
  );
}

/** 단원 × 원인 — 칸 진하기 = 횟수 (강조색 한 가지) */
export function CauseHeatmap({ units, showBook }: { units: UnitRow[]; showBook: boolean }) {
  const KEYS = ["concept", "idea", "calc", "time"] as const;
  const NAMES = { concept: "개념", idea: "아이디어", calc: "계산", time: "시간" };
  const rows = units
    .map((u) => ({ u, sum: KEYS.reduce((s, k) => s + u.causes[k], 0) }))
    .filter((r) => r.sum > 0)
    .sort((a, b) => b.sum - a.sum)
    .slice(0, 8);
  if (rows.length === 0) return <p className="text-[12px] text-faint">채점할 때 △·× 문제에 원인을 고르면 여기 단원별로 모여요.</p>;
  const max = Math.max(1, ...rows.flatMap((r) => KEYS.map((k) => r.u.causes[k])));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_repeat(4,2.75rem)] gap-[2px] text-[11px]">
      <span />
      {KEYS.map((k) => (
        <span key={k} className="pb-1 text-center text-muted">
          {NAMES[k]}
        </span>
      ))}
      {rows.map(({ u }) => (
        <div key={u.key} className="contents">
          <span className="flex min-w-0 items-center truncate pr-2 text-[12px]">
            <span className="truncate">{showBook ? `${u.wb.title} · ${u.name}` : u.name}</span>
          </span>
          {KEYS.map((k) => {
            const v = u.causes[k];
            return (
              <span
                key={k}
                className={`num grid h-8 place-items-center rounded-md font-semibold ${v / max > 0.55 ? "text-bg" : v ? "text-text" : "text-faint"}`}
                style={{ background: v ? `color-mix(in srgb, var(--accent) ${Math.round(18 + (v / max) * 82)}%, var(--surface-2))` : "var(--surface-2)" }}
                title={`${u.name} · ${NAMES[k]} ${v}번`}
              >
                {v || "·"}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** 주별 첫 풀이 정답률 — 선 하나, 0~100% */
export function WeekTrend({ weeks }: { weeks: WeekRow[] }) {
  const W = 320;
  const H = 130;
  const L = 30;
  const R = 8;
  const T = 10;
  const B = 22;
  const n = weeks.length;
  const x = (i: number) => L + (n <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + (1 - v) * (H - T - B);
  const pts = weeks.map((w, i) => ({ i, w, v: okRate(w.t) }));
  const segs: string[] = [];
  let cur = "";
  for (const p of pts) {
    if (p.v === null) {
      if (cur) segs.push(cur);
      cur = "";
      continue;
    }
    cur += `${cur ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`;
  }
  if (cur) segs.push(cur);
  const step = Math.ceil(n / 6);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="주별 첫 풀이 정답률">
      {[0, 0.5, 1].map((g) => (
        <g key={g}>
          <line x1={L} x2={W - R} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeWidth={1} />
          <text x={L - 6} y={y(g) + 3.5} textAnchor="end" fontSize={10} fill="var(--faint)">
            {g * 100}%
          </text>
        </g>
      ))}
      {segs.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {pts.map((p) =>
        p.v === null ? null : (
          <g key={p.i}>
            <circle cx={x(p.i)} cy={y(p.v)} r={4} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
            <circle cx={x(p.i)} cy={y(p.v)} r={12} fill="transparent">
              <title>{`${weekLabel(p.w.start)} 주: ${tallyN(p.w.t)}문제 중 ○ ${p.w.t.o} (${Math.round(p.v * 100)}%)`}</title>
            </circle>
          </g>
        ),
      )}
      {pts.map((p) =>
        (p.i % step === 0 && n - 1 - p.i >= Math.max(2, step * 0.7)) || p.i === n - 1 ? (
          <text key={`l${p.i}`} x={p.i === n - 1 ? W - 2 : x(p.i)} y={H - 6} textAnchor={p.i === n - 1 ? "end" : "middle"} fontSize={10} fill="var(--muted)">
            {p.i === n - 1 ? "이번 주" : weekLabel(p.w.start)}
          </text>
        ) : null,
      )}
    </svg>
  );
}

/** 복습 깔때기 — 틀린 문제 → 다시 풀어 봄 → 복습에서 맞힘 → 졸업 */
export function Funnel({ f }: { f: Analysis["funnel"] }) {
  const steps = [
    { label: "복습으로 간 문제", n: f.wrong },
    { label: "한 번 이상 다시 풂", n: f.reviewed },
    { label: "복습에서 ○를 받음", n: f.fixed },
    { label: "졸업 (완전히 익힘)", n: f.graduated },
  ];
  const max = Math.max(1, f.wrong);
  return (
    <div className="space-y-1.5">
      {steps.map((s, i) => (
        <div key={s.label} className="flex items-center gap-2 text-[12px]">
          <span className="w-28 shrink-0 truncate text-muted">{s.label}</span>
          <div className="h-6 min-w-0 flex-1 overflow-hidden rounded-md bg-surface-2">
            <div
              className="h-full rounded-md"
              style={{ width: `${Math.max(s.n ? 3 : 0, (s.n / max) * 100)}%`, background: i === 3 ? "var(--live)" : "var(--accent)", opacity: i === 3 ? 1 : 1 - i * 0.2 }}
              title={`${s.label} ${s.n}문제`}
            />
          </div>
          <span className="num w-14 shrink-0 text-right">
            <b>{s.n}</b>
            {i > 0 && f.wrong > 0 && <span className="text-[11px] text-muted"> {Math.round((s.n / f.wrong) * 100)}%</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

/** 자꾸 틀리는 문제 */
export function HardList({ rows, showBook }: { rows: HardRow[]; showBook: boolean }) {
  if (rows.length === 0) return <p className="text-[12px] text-faint">두 번 넘게 틀린 문제가 아직 없어요.</p>;
  return (
    <ul className="divide-y divide-line">
      {rows.map((h) => (
        <li key={`${h.wb.id}:${h.number}`} className="flex items-center gap-2 py-2 text-[13px]">
          <span className="num w-12 shrink-0 whitespace-nowrap font-bold">{numLabel(h.wb, h.number, true)}</span>
          <span className="min-w-0 flex-1 truncate text-muted">
            {showBook ? `${h.wb.title}${h.unit ? ` · ${h.unit}` : ""}` : (h.unit ?? "")}
          </span>
          <span className="num shrink-0 text-[12px]">
            {h.x > 0 && <span className="text-danger">×{h.x}</span>} {h.tri > 0 && <span className="text-warn">△{h.tri}</span>}
            <span className="text-faint"> /{h.tries}번</span>
          </span>
          {h.item && (
            <span
              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${h.item.state === "graduated" ? "bg-live-soft text-live" : h.item.lapses >= 3 ? "bg-danger-soft text-danger" : "bg-surface-2 text-muted"}`}
            >
              {h.item.state === "graduated" ? "졸업" : h.item.state === "suspended" ? "뺌" : h.item.lapses >= 3 ? "개념부터" : "복습 중"}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
