"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { CAUSES, RESULT_MARK, cleanFirsts, finishTask, loadWbAttempts, type Cause, type Graded, type Result, type ReviewItem, type Target } from "@/lib/review";
import { koreanError } from "@/lib/supabase";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { addDirectRecord, bookNo, numLabel, perUnit, planOf, planText, problemNumbers, progressOf, rangeLabel, removeTask, unitOf, type Unit, type WbTask, type Workbook } from "@/lib/workbooks";
import { dayToYmd } from "@/lib/lectures";

const NEXT: Record<Result, Result> = { o: "x", x: "tri", tri: "o" };

export type GradeResult = { wb_from: number | null; wb_to: number | null; wb_page_from: number | null; wb_page_to: number | null; wb_graded: boolean };

/**
 * 하루 분량 채점 (설계서 2절) — 푼 문제 번호가 뜨고 기본은 ○, 틀린 문제만 누른다(한 번 ×, 두 번 △, 세 번 ○).
 * ×·△에는 오답 원인(선택). 저장하면 과제가 끝나고 △·×는 복습으로 들어간다. "채점은 나중에"는 푼 범위만 남김.
 * 2026-12-10 고침 (사용자): 쪽 분량이면 쪽 안 문제 번호를 짐작하지 않고 학생이 적는다. 다 못 풀었으면("30문제 중 20문제")
 *   어디까지 풀었는지만 적으면 그만큼만 끝낸 것으로 남고, 남은 것은 다음 분량으로 이어진다.
 * free (2026-12-21, 사용자: "굳이 task에서 추가하지 않더라도 문제집 항목에서 풀었다고 기록, 인강 +1처럼"):
 *   플래너 과제 없이 문제집 화면에서 — 지난번 다음 번호부터 몇 번까지 풀었는지 적고(+10 같은 단추) 바로 채점.
 *   저장할 때 플래너에 안 보이는 끝낸 과제(wb_direct)를 만든다.
 */
export default function GradeSheet({
  task,
  wb,
  tasks,
  items,
  today,
  exam,
  intervals,
  free,
  onClose,
  onDone,
}: {
  /** free면 무시돼요 (아무 값) */
  task: Pick<WbTask, "id" | "done" | "wb_mode" | "wb_amount" | "wb_from" | "wb_to" | "wb_page_from" | "wb_page_to" | "workbook_id" | "title">;
  wb: Workbook;
  tasks: WbTask[];
  items: ReviewItem[];
  today: number;
  exam: Target | null;
  intervals: number[];
  /** 플래너 과제 없이 문제집 화면에서 바로 기록 */
  free?: boolean;
  onClose: () => void;
  /** 저장된 범위 — 플래너가 자기 목록에 바로 반영 */
  onDone: (r: GradeResult) => void;
}) {
  const plan = useMemo(() => planOf(wb, task, tasks), [wb, task, tasks]);
  const all = useMemo(() => problemNumbers(wb.units), [wb]);
  const pagesMode = task.wb_mode === "pages";
  const prog = useMemo(() => progressOf(wb, tasks, task.id), [wb, tasks, task.id]);
  const lastNo = prog.lastNo;
  /** 이미 끝낸 분량을 나중에 채점하는 중 */
  const later = !free && task.done;
  const nextNo = all.find((n) => n > lastNo);
  const [partial, setPartial] = useState(false);
  // 문제 번호: 문제 분량은 오늘 분량, 쪽 분량은 학생이 적는다 (시작만 지난번 다음 번호로 채워 둠)
  const [from, setFrom] = useState(
    free
      ? nextNo ? String(nextNo) : ""
      : plan.from ? String(plan.from) : pagesMode ? (nextNo ? String(nextNo) : "") : String(all[0] ?? 1),
  );
  const [to, setTo] = useState(!free && plan.to ? String(plan.to) : "");
  const [pageFrom, setPageFrom] = useState(free ? (prog.lastPage ? String(prog.lastPage + 1) : "") : plan.pageFrom ? String(plan.pageFrom) : "");
  const [pageTo, setPageTo] = useState(!free && plan.pageTo ? String(plan.pageTo) : "");
  const [marks, setMarks] = useState<Map<number, Result>>(new Map());
  const [causes, setCauses] = useState<Map<number, Cause>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 이번 회독에 이미 채점한 표시를 불러와 채운다 — 다시 채점하면 앞 채점을 바꾸는 것이라 ○로 덮이지 않게 (2026-12-23)
  const [prior, setPrior] = useState<Set<number> | null>(null);
  useEffect(() => {
    let live = true;
    loadWbAttempts(wb.id)
      .then((list) => {
        if (!live) return;
        const round = (task as { wb_round?: number | null }).wb_round ?? wb.round ?? 1;
        const old = cleanFirsts(list.map((a) => ({ ...a, workbook_id: wb.id })), () => wb.round ?? 1).filter((a) => a.kind === "first" && a.round === round);
        setMarks((m) => new Map([...old.map((a) => [a.number, a.result] as const), ...m]));
        setCauses((m) => new Map([...old.flatMap((a) => (a.cause ? [[a.number, a.cause] as const] : [])), ...m]));
        setPrior(new Set(old.map((a) => a.number)));
      })
      .catch((e) => live && setError(koreanError(e)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wb.id]);

  function choose(p: boolean) {
    setPartial(p);
    if (pagesMode) setPageTo(p ? "" : plan.pageTo ? String(plan.pageTo) : "");
    else setTo(p ? "" : plan.to ? String(plan.to) : "");
  }

  const f = Number(from);
  const t = Number(to);
  const hasNums = from !== "" && to !== "";
  const numsOk = hasNums && Number.isInteger(f) && Number.isInteger(t) && f >= 1 && t >= f;
  const numbers = numsOk ? all.filter((n) => n >= f && n <= t).slice(0, 400) : [];
  const pf = Number(pageFrom);
  const pt = Number(pageTo);
  const hasPagesIn = pageFrom !== "" || pageTo !== "";
  const pagesOk = !hasPagesIn || (pageFrom !== "" && pageTo !== "" && pf >= 1 && pt >= pf);
  // 문제 분량은 번호가 있어야, 쪽 분량은 쪽이 있어야 저장
  const pagesFilled = pageFrom !== "" && pageTo !== "" && pagesOk;
  const rangeOk = free
    ? (numsOk && numbers.length > 0 && pagesOk) || (to === "" && pagesFilled)
    : pagesMode
      ? pagesFilled && (!hasNums || (numsOk && numbers.length > 0))
      : numsOk && numbers.length > 0 && pagesOk;
  // free: 시작 번호부터 n문제 (+10 같은 단추)
  const plusTo = (k: number) => {
    const start = Number(from) || nextNo || all[0] || 1;
    const list = all.filter((n) => n >= start).slice(0, k);
    if (list.length) {
      if (from === "") setFrom(String(list[0]));
      setTo(String(list[list.length - 1]));
    }
  };
  const marked = numbers.filter((n) => (marks.get(n) ?? "o") !== "o");
  const split = perUnit(wb);
  const manyUnits = split && new Set(numbers.map((n) => unitOf(wb, n))).size > 1;
  const count = (r: Result) => numbers.filter((n) => (marks.get(n) ?? "o") === r).length;

  // 목표 대비
  const goal = task.wb_amount;
  const doneAmount = pagesMode ? (pagesOk && pageFrom && pageTo ? pt - pf + 1 : null) : numbers.length || null;
  const leftText = (() => {
    if (later || free || doneAmount === null) return null;
    if (pagesMode) {
      if (!plan.pageTo || !pageTo || pt >= plan.pageTo) return null;
      return `남은 ${plan.pageTo - pt}쪽(p.${pt + 1}${plan.pageTo > pt + 1 ? `~${plan.pageTo}` : ""})은 다음 분량으로 이어져요`;
    }
    if (!plan.to || t >= plan.to) return null;
    const rest = plan.numbers.filter((n) => n > t);
    return rest.length ? `남은 ${rest.length}문제(${rangeLabel(wb, rest[0], rest[rest.length - 1])})는 다음 분량으로 이어져요` : null;
  })();

  async function save(grade: boolean) {
    if (!rangeOk || busy) return;
    if (grade && numbers.length === 0) return;
    setBusy(true);
    setError(null);
    const graded: Graded[] | null = grade ? numbers.map((n) => ({ number: n, result: marks.get(n) ?? "o", cause: causes.get(n) ?? null })) : null;
    try {
      const range = {
        from: numbers.length ? numbers[0] : null,
        to: numbers.length ? numbers[numbers.length - 1] : null,
        pageFrom: pageFrom ? pf : null,
        pageTo: pageTo ? pt : null,
      };
      let id = task.id;
      let created: string | null = null;
      if (free) {
        const n = numbers.length || (pagesFilled ? pt - pf + 1 : 1);
        const rec = await addDirectRecord(dayToYmd(today), wb, numbers.length ? "problems" : "pages", n);
        id = created = rec.id;
      }
      try {
        await finishTask({ id, workbook_id: wb.id, wb_round: created ? wb.round : ((task as { wb_round?: number | null }).wb_round ?? null) }, wb, range, graded, today, exam, items, intervals);
      } catch (e) {
        if (created) await removeTask(created).catch(() => {});
        throw e;
      }
      onDone({ wb_from: range.from, wb_to: range.to, wb_page_from: range.pageFrom, wb_page_to: range.pageTo, wb_graded: !!graded });
    } catch (e) {
      setError(koreanError(e));
      setBusy(false);
    }
  }

  const pagesBlock = (
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-muted">
                {free ? (
                  <>
                    푼 쪽 <span className="text-faint">(선택 — 쪽으로 진도를 보면 적어 주세요)</span>
                  </>
                ) : partial ? (
                  "몇 쪽까지 풀었나요?"
                ) : (
                  "푼 쪽"
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[14px]">
                <span className="text-muted">p.</span>
                <NumInput label="시작 쪽" value={pageFrom} onChange={setPageFrom} />
                <span className="text-faint">~</span>
                <NumInput label="끝 쪽" value={pageTo} onChange={setPageTo} autoFocus={partial} />
              </div>
              {!pagesOk && <p className="mt-1 text-[12px] text-danger">쪽을 확인해 주세요</p>}
            </div>
  );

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
              <span className="truncate">{wb.title} {free ? "푼 만큼 기록" : "채점"}</span>
            </p>
            {free ? (
              <p className="mt-0.5 text-[12px] text-muted">
                {lastNo > 0 ? `지난번 ${numLabel(wb, lastNo)}까지` : "처음 푸는 문제집"}
                {prog.lastPage ? ` · p.${prog.lastPage}까지` : ""}
                {wb.round > 1 ? ` · ${wb.round}회독` : ""}
                <span className="text-faint"> · 플래너엔 안 적혀요</span>
              </p>
            ) : (
            <p className="mt-0.5 text-[12px] text-muted">
              {later ? "푼 분량" : "오늘 분량"} {planText(plan, task.wb_mode, wb)}
              {!later && (
                <span className="text-faint">
                  {" "}
                  · 목표 {goal}
                  {pagesMode ? "쪽" : "문제"}
                </span>
              )}
            </p>
            )}
          </div>
          <button aria-label="닫기" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full text-muted">
            <X size={20} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pt-4">
          {!later && !free && (
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="오늘 분량">
              {[
                { p: false, label: "다 풀었어요" },
                { p: true, label: "다 못 풀었어요" },
              ].map((o) => (
                <button
                  type="button"
                  key={o.label}
                  role="radio"
                  aria-checked={partial === o.p}
                  onClick={() => choose(o.p)}
                  className={`h-9 rounded-lg text-[13px] font-semibold ${partial === o.p ? "bg-surface text-text shadow-sm" : "text-muted"}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}

          {pagesMode && !free && pagesBlock}

          <div>
            <p className="mb-1.5 text-[12px] font-medium text-muted">
              {free ? (
                "몇 번부터 몇 번까지 풀었나요?"
              ) : pagesMode ? (
                <>
                  푼 문제 번호 <span className="text-faint">— 채점하려면 적어 주세요</span>
                </>
              ) : partial ? (
                "몇 번까지 풀었나요?"
              ) : (
                "푼 문제 번호"
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-[14px]">
              <NoField wb={wb} label="시작" value={from} onChange={setFrom} />
              <span className="text-faint">~</span>
              <NoField wb={wb} label="끝" value={to} onChange={setTo} autoFocus={(partial && !pagesMode) || free} near={from} />
              {!split && <span className="text-muted">번</span>}
            </div>
            {free && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[5, 10, 15, 20, 30].map((k) => (
                  <button
                    type="button"
                    key={k}
                    onClick={() => plusTo(k)}
                    className="num h-8 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-muted active:bg-surface-2"
                  >
                    {k}문제
                  </button>
                ))}
              </div>
            )}
            {hasNums && !numsOk && <p className="mt-1 text-[12px] text-danger">번호를 확인해 주세요</p>}
            {numsOk && numbers.length === 0 && <p className="mt-1 text-[12px] text-danger">이 문제집에 없는 번호예요</p>}
            {pagesMode && !free && lastNo > 0 && <p className="mt-1 text-[11px] text-faint">지난번엔 {numLabel(wb, lastNo)}까지 채점했어요. 개념·예제 문제는 빼고 적어도 돼요.</p>}
            {free && <p className="mt-1 text-[11px] text-faint">개념·예제 문제는 빼고 적어도 돼요. 번호 없이 쪽만 적으면 진도만 남아요.</p>}
          </div>

          {free && pagesBlock}

          {!later && !free && doneAmount !== null && (
            <p className={`rounded-xl px-3 py-2 text-[12px] leading-relaxed ${doneAmount < goal ? "bg-warn-soft text-warn" : "bg-surface-2 text-muted"}`}>
              <span className="num font-bold">
                {doneAmount}/{goal}
                {pagesMode ? "쪽" : "문제"}
              </span>
              {doneAmount < goal ? ` — 목표의 ${Math.round((doneAmount / goal) * 100)}%` : doneAmount > goal ? " — 목표보다 더 풀었어요" : " — 목표 달성"}
              {leftText && <span className="block">{leftText}</span>}
            </p>
          )}

          {numbers.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <p className="text-[12px] font-medium text-muted">틀리거나 헷갈린 문제만 누르세요</p>
                <p className="num shrink-0 text-[12px] text-muted">
                  ○ {count("o")} · △ {count("tri")} · × {count("x")}
                </p>
              </div>
              <p className="mb-2 text-[11px] leading-relaxed text-faint">
                한 번 누르면 × 실패(틀렸거나 해설을 봄), 두 번은 △ 애매(맞혔지만 오래 막히거나 찍음), 세 번은 ○로 돌아와요.
              </p>
              {prior && numbers.some((n) => prior.has(n)) && (
                <p className="mb-2 rounded-lg bg-surface-2 px-3 py-2 text-[12px] text-muted">이미 채점한 문제가 있어서 앞에 한 표시를 불러왔어요. 고치면 그 채점이 바뀌어요.</p>
              )}
              <div className="grid grid-cols-6 gap-1.5">
                {numbers.map((n, i) => {
                  const r = marks.get(n) ?? "o";
                  // 단원마다 1번부터 다시 시작하면 단원이 바뀌는 곳에 단원 이름
                  const u = split ? unitOf(wb, n) : null;
                  const head = split && (i === 0 || unitOf(wb, numbers[i - 1]) !== u);
                  return (
                    <Fragment key={n}>
                    {head && <p className="col-span-6 mt-1 truncate text-[11px] font-semibold text-muted first:mt-0">{u?.name ?? ""}</p>}
                    <button
                      type="button"
                      aria-label={`${numLabel(wb, n)} ${RESULT_MARK[r]}`}
                      onClick={() => setMarks((m) => new Map(m).set(n, NEXT[r]))}
                      className={`num flex h-11 flex-col items-center justify-center rounded-lg border text-[13px] font-semibold leading-none ${
                        r === "x" ? "border-danger bg-danger-soft text-danger" : r === "tri" ? "border-warn bg-warn-soft text-warn" : "border-line text-text"
                      }`}
                    >
                      {split ? bookNo(wb, n).no : n}
                      <span className="mt-0.5 text-[11px]">{RESULT_MARK[r]}</span>
                    </button>
                    </Fragment>
                  );
                })}
              </div>
            </div>
          )}

          {marked.length > 0 && (
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-muted">
                오답 원인 <span className="text-faint">(선택)</span>
              </p>
              <ul className="space-y-1.5">
                {marked.map((n) => (
                  <li key={n} className="flex items-center gap-2">
                    <span className={`num min-w-12 max-w-[45%] shrink-0 truncate text-[13px] font-semibold ${marks.get(n) === "x" ? "text-danger" : "text-warn"}`}>
                      {numLabel(wb, n, !manyUnits)} {RESULT_MARK[marks.get(n)!]}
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
            채점해야 오답이 생겨요. △·×는 오답 목록에 들어가고, 바로 오답해도 되고 {intervals[0]}일 뒤엔 플래너에 오답 과제가 생겨요.
          </p>
          {error && <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>}
        </div>

        <div className="grid grid-cols-[auto_1fr] gap-2 px-5 pt-3">
          {!later ? (
            <button
              disabled={busy || !rangeOk}
              onClick={() => save(false)}
              className="h-12 rounded-xl border border-line px-4 text-[13px] font-semibold text-muted disabled:opacity-40"
            >
              채점은 나중에
            </button>
          ) : (
            <span />
          )}
          <button
            disabled={busy || !prior || !rangeOk || numbers.length === 0}
            onClick={() => save(true)}
            className="h-12 rounded-xl bg-accent text-[14px] font-bold text-bg disabled:opacity-40"
          >
            {busy
              ? "저장 중…"
              : numbers.length === 0
                ? "번호를 적으면 채점할 수 있어요"
                : marked.length
                  ? `채점 저장 · 오답 ${marked.length}문제`
                  : "모두 ○ — 채점 저장"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * 문제 번호 칸 — 이어지는 문제집은 숫자 하나, 단원마다 1번부터 다시 시작하면 단원 고르기 + 책에 적힌 번호.
 * value·onChange는 저장하는 번호(단원 자리 + 책 번호)라 나머지 계산은 그대로 쓴다.
 */
function NoField({ wb, label, value, onChange, autoFocus, near }: { wb: Workbook; label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean; near?: string }) {
  const units = [...wb.units].sort((a, b) => a.ord - b.ord);
  const nearUnit = near ? unitOf(wb, Number(near)) : null;
  const [picked, setPicked] = useState<Unit | null>(null);
  if (!perUnit(wb)) return <NumInput label={`${label} 번호`} value={value} onChange={onChange} autoFocus={autoFocus} />;
  const cur = (value ? unitOf(wb, Number(value)) : null) ?? picked ?? nearUnit ?? units[0];
  const off = cur?.num_offset ?? 0;
  const local = value ? String(Number(value) - off) : "";
  return (
    <span className="flex items-center gap-1">
      <select
        aria-label={`${label} 단원`}
        value={cur?.id ?? ""}
        onChange={(e) => {
          const u = units.find((x) => x.id === e.target.value) ?? null;
          setPicked(u);
          if (u && local) onChange(String((u.num_offset ?? 0) + Math.min(Number(local), u.problem_to - (u.num_offset ?? 0))));
        }}
        className="h-10 max-w-[8.5rem] truncate rounded-lg border border-line bg-bg px-1.5 text-[13px] outline-none focus:border-accent"
      >
        {units.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </select>
      <input
        key={autoFocus ? "f" : "n"}
        autoFocus={autoFocus}
        aria-label={`${label} 번호`}
        inputMode="numeric"
        value={local}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, "").slice(0, 3);
          setPicked(cur ?? null);
          onChange(v && Number(v) > 0 ? String(off + Number(v)) : "");
        }}
        className="num h-10 w-12 rounded-lg border border-line bg-bg px-1 text-center text-[15px] outline-none focus:border-accent"
      />
      <span className="text-[13px] text-muted">번</span>
    </span>
  );
}

function NumInput({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <input
      key={autoFocus ? "f" : "n"}
      autoFocus={autoFocus}
      aria-label={label}
      inputMode="numeric"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
      className="num h-10 w-16 rounded-lg border border-line bg-bg px-2 text-center text-[15px] outline-none focus:border-accent"
    />
  );
}
