"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { CAUSES, RESULT_MARK, finishTask, type Cause, type Graded, type Result, type ReviewItem, type Target } from "@/lib/review";
import { koreanError } from "@/lib/supabase";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { hasPages, pageOf, planOf, planText, problemNumbers, type WbTask, type Workbook } from "@/lib/workbooks";

const NEXT: Record<Result, Result> = { o: "x", x: "tri", tri: "o" };

/**
 * 하루 분량 채점 (설계서 2절) — 분량 안의 문제 번호가 뜨고 기본은 ○, 틀린 문제만 누른다(한 번 ×, 두 번 △, 세 번 ○).
 * ×·△에는 오답 원인(선택). 저장하면 과제가 끝나고 △·×는 내일 복습으로 들어간다. "채점은 나중에"는 푼 범위만 남김.
 */
export default function GradeSheet({
  task,
  wb,
  tasks,
  items,
  today,
  exam,
  onClose,
  onDone,
}: {
  task: Pick<WbTask, "id" | "done" | "wb_mode" | "wb_amount" | "wb_from" | "wb_to" | "wb_page_to" | "workbook_id" | "title">;
  wb: Workbook;
  tasks: WbTask[];
  items: ReviewItem[];
  today: number;
  exam: Target | null;
  onClose: () => void;
  /** 저장된 범위 — 플래너가 자기 목록에 바로 반영 */
  onDone: (r: { wb_from: number; wb_to: number; wb_page_to: number | null; wb_graded: boolean }) => void;
}) {
  const plan = useMemo(() => planOf(wb, task, tasks), [wb, task, tasks]);
  const all = useMemo(() => problemNumbers(wb.units), [wb]);
  const [from, setFrom] = useState(String(plan.from || all[0] || 1));
  const [to, setTo] = useState(String(plan.to || all[0] || 1));
  const pagesOn = task.wb_mode === "pages" && hasPages(wb);
  const [pageTo, setPageTo] = useState(plan.pageTo ? String(plan.pageTo) : "");
  const [marks, setMarks] = useState<Map<number, Result>>(new Map());
  const [causes, setCauses] = useState<Map<number, Cause>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const f = Number(from);
  const t = Number(to);
  const valid = Number.isInteger(f) && Number.isInteger(t) && f >= 1 && t >= f;
  const numbers = valid ? all.filter((n) => n >= f && n <= t).slice(0, 400) : [];
  const marked = numbers.filter((n) => (marks.get(n) ?? "o") !== "o");
  const count = (r: Result) => numbers.filter((n) => (marks.get(n) ?? "o") === r).length;

  async function save(grade: boolean) {
    if (!valid || numbers.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    const graded: Graded[] | null = grade ? numbers.map((n) => ({ number: n, result: marks.get(n) ?? "o", cause: causes.get(n) ?? null })) : null;
    const pt = pagesOn ? Number(pageTo) || null : pageOf(wb, numbers[numbers.length - 1]);
    try {
      const range = { from: numbers[0], to: numbers[numbers.length - 1], pageTo: pt };
      await finishTask({ id: task.id, workbook_id: wb.id }, wb, range, graded, today, exam, items);
      onDone({ wb_from: range.from, wb_to: range.to, wb_page_to: range.pageTo, wb_graded: !!graded });
    } catch (e) {
      setError(koreanError(e));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-label="채점"
        className="mx-auto flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-3xl border-t border-line bg-surface pb-[calc(env(safe-area-inset-bottom)+16px)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 px-5 pt-5">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[16px] font-bold">
              <span className="size-2 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[wb.subject] }} />
              <span className="truncate">{wb.title} 채점</span>
            </p>
            <p className="mt-0.5 text-[12px] text-muted">오늘 분량 {planText(plan, task.wb_mode)}</p>
          </div>
          <button aria-label="닫기" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full text-muted">
            <X size={20} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pt-4">
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-muted">실제로 푼 범위</p>
            <div className="flex flex-wrap items-center gap-2 text-[14px]">
              <NumInput label="시작 번호" value={from} onChange={setFrom} />
              <span className="text-faint">~</span>
              <NumInput label="끝 번호" value={to} onChange={setTo} />
              <span className="text-muted">번</span>
              {pagesOn && (
                <>
                  <span className="ml-2 text-muted">p.</span>
                  <NumInput label="끝 쪽" value={pageTo} onChange={setPageTo} />
                  <span className="text-muted">까지</span>
                </>
              )}
            </div>
            {!valid && <p className="mt-1 text-[12px] text-danger">번호를 확인해 주세요</p>}
            {pagesOn && <p className="mt-1 text-[11px] text-faint">쪽마다 문제 수는 짐작이에요. 실제로 푼 번호로 고쳐 주세요.</p>}
          </div>

          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <p className="text-[12px] font-medium text-muted">틀리거나 헷갈린 문제만 누르세요</p>
              <p className="num shrink-0 text-[12px] text-muted">
                ○ {count("o")} · △ {count("tri")} · × {count("x")}
              </p>
            </div>
            <p className="mb-2 text-[11px] leading-relaxed text-faint">한 번 누르면 × 실패(틀렸거나 해설을 봄), 두 번은 △ 애매(맞혔지만 오래 막히거나 찍음), 세 번은 ○로 돌아와요.</p>
            <div className="grid grid-cols-6 gap-1.5">
              {numbers.map((n) => {
                const r = marks.get(n) ?? "o";
                return (
                  <button
                    type="button"
                    key={n}
                    aria-label={`${n}번 ${RESULT_MARK[r]}`}
                    onClick={() => setMarks((m) => new Map(m).set(n, NEXT[r]))}
                    className={`num flex h-11 flex-col items-center justify-center rounded-lg border text-[13px] font-semibold leading-none ${
                      r === "x" ? "border-danger bg-danger-soft text-danger" : r === "tri" ? "border-warn bg-warn-soft text-warn" : "border-line text-text"
                    }`}
                  >
                    {n}
                    <span className="mt-0.5 text-[11px]">{RESULT_MARK[r]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {marked.length > 0 && (
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-muted">
                오답 원인 <span className="text-faint">(선택)</span>
              </p>
              <ul className="space-y-1.5">
                {marked.map((n) => (
                  <li key={n} className="flex items-center gap-2">
                    <span className={`num w-12 shrink-0 text-[13px] font-semibold ${marks.get(n) === "x" ? "text-danger" : "text-warn"}`}>
                      {n}번 {RESULT_MARK[marks.get(n)!]}
                    </span>
                    <div className="flex min-w-0 flex-wrap gap-1">
                      {CAUSES.map((c) => {
                        const on = causes.get(n) === c.key;
                        return (
                          <button
                            type="button"
                            key={c.key}
                            aria-pressed={on}
                            onClick={() =>
                              setCauses((m) => {
                                const x = new Map(m);
                                if (on) x.delete(n);
                                else x.set(n, c.key);
                                return x;
                              })
                            }
                            className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${on ? "border-text bg-surface-2 text-text" : "border-line text-faint"}`}
                          >
                            {c.label}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
            채점해야 복습이 만들어져요. △·×는 내일부터 1일 → 7일 → 21일 간격으로 해설 없이 다시 풀게 돼요.
          </p>
          {error && <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>}
        </div>

        <div className="grid grid-cols-[auto_1fr] gap-2 px-5 pt-3">
          <button disabled={busy || !valid} onClick={() => save(false)} className="h-12 rounded-xl border border-line px-4 text-[13px] font-semibold text-muted disabled:opacity-40">
            채점은 나중에
          </button>
          <button disabled={busy || !valid || numbers.length === 0} onClick={() => save(true)} className="h-12 rounded-xl bg-accent text-[14px] font-bold text-bg disabled:opacity-40">
            {busy ? "저장 중…" : marked.length ? `채점 저장 · 복습 ${marked.length}문제` : "모두 ○ — 채점 저장"}
          </button>
        </div>
      </div>
    </div>
  );
}

function NumInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
      className="num h-10 w-16 rounded-lg border border-line bg-bg px-2 text-center text-[15px] outline-none focus:border-accent"
    />
  );
}
