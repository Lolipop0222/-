"use client";

import { BookOpen, Minus, Plus } from "lucide-react";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { type WbMode, type Workbook } from "@/lib/workbooks";

export type WbChoice = { workbookId: string; mode: WbMode; amount: number };

const LIMIT: Record<WbMode, number> = { problems: 300, pages: 50, review: 1 };
const MODES: { m: WbMode; label: string }[] = [
  { m: "problems", label: "문제" },
  { m: "pages", label: "쪽" },
  { m: "review", label: "오답" },
];

/**
 * 루틴·과제에 문제집 달기 — 문제집 칩 → 하루 문제 수 / 쪽 수 (쪽은 쪽만 — 쪽 안 문제 번호는 짐작하지 않고 채점할 때 적는다)
 * 또는 「오답 복습」(2026-12-23, 사용자: "과제에서 문제집 오답을 루틴으로 추가") — 그날 이 문제집에서 다시 풀 날이 된 틀린 문제.
 */
export default function WbPicker({
  workbooks,
  value,
  onChange,
  compact,
}: {
  workbooks: Workbook[];
  value: WbChoice | null;
  onChange: (v: WbChoice | null) => void;
  /** 플래너 과제 적기 — 「인강 커리」 칩처럼 작게, 앞에 「문제집」 이름표 */
  compact?: boolean;
}) {
  const wb = value ? workbooks.find((w) => w.id === value.workbookId) : null;
  const setAmount = (n: number) => value && onChange({ ...value, amount: Math.max(1, Math.min(LIMIT[value.mode], n || 1)) });
  return (
    <div className="space-y-2">
      <div className={`flex flex-wrap gap-1.5 ${compact ? "items-center" : ""}`}>
        {compact && (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-muted">
            <BookOpen size={12} /> 문제집
          </span>
        )}
        {workbooks.map((w) => {
          const on = value?.workbookId === w.id;
          return (
            <button
              type="button"
              key={w.id}
              aria-pressed={on}
              onClick={() => onChange(on ? null : { workbookId: w.id, mode: value?.mode ?? "problems", amount: value?.amount ?? (value?.mode === "review" ? 1 : 10) })}
              className={`flex items-center gap-1 rounded-lg border font-semibold ${compact ? "max-w-[12rem] px-2 py-0.5 text-[11px]" : "max-w-[14rem] px-2 py-1 text-[12px]"} ${on ? "border-text bg-surface-2 text-text" : "border-line text-muted"}`}
            >
              <span className="size-1.5 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[w.subject] }} />
              <span className="truncate">{w.title}</span>
            </button>
          );
        })}
      </div>
      {value && wb && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-2">
          <div className="grid w-full grid-cols-3 rounded-lg border border-line bg-bg p-0.5 text-[13px] font-semibold" role="radiogroup" aria-label="하루에 할 것">
            {MODES.map(({ m, label }) => (
              <button
                type="button"
                key={m}
                role="radio"
                aria-checked={value.mode === m}
                onClick={() =>
                  onChange({
                    ...value,
                    mode: m,
                    amount:
                      m === "review"
                        ? 1
                        : Math.min(LIMIT[m], value.mode === "review" ? (m === "pages" ? 3 : 10) : m === "pages" && value.mode !== "pages" ? Math.max(1, Math.min(value.amount, 4)) : value.amount),
                  })
                }
                className={`h-8 rounded-md px-2 ${value.mode === m ? "bg-accent text-bg" : "text-muted"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {value.mode !== "review" ? (
            <>
              <span className="text-[13px] font-semibold text-muted">하루</span>
              <div className="flex items-center rounded-lg border border-line bg-bg">
                <button type="button" aria-label="하나 줄이기" onClick={() => setAmount(value.amount - 1)} className="grid size-9 place-items-center text-muted">
                  <Minus size={15} />
                </button>
                <input
                  aria-label="하루 분량"
                  inputMode="numeric"
                  value={value.amount}
                  onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "").slice(0, 3)))}
                  className="num h-9 w-11 bg-transparent text-center text-[15px] font-bold outline-none"
                />
                <button type="button" aria-label="하나 늘리기" onClick={() => setAmount(value.amount + 1)} className="grid size-9 place-items-center text-muted">
                  <Plus size={15} />
                </button>
              </div>
              <span className="text-[13px] font-semibold text-muted">{value.mode === "pages" ? "쪽" : "문제"}</span>
              {value.mode === "pages" && <p className="w-full text-[11px] text-faint">쪽으로 정하면 쪽만 이어서 나와요. 푼 문제 번호는 채점할 때 직접 적어요.</p>}
            </>
          ) : (
            <p className="w-full text-[11px] leading-relaxed text-faint">
              체크하면 이 문제집에서 틀린 문제(△·×)가 푼 날(1일차, 2일차…)별로 나와요. 다시 풀어서 맞힌 문제를 누르면 끝이에요. 오늘 틀린 문제도 바로 할 수 있어요.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
