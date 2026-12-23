"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { dayToYmd } from "@/lib/lectures";
import { CAUSES, RESULT_MARK, fixItem, loadWbAttempts, patchOf, unfixItem, wrongDays, type ItemPatch, type Result, type ReviewItem, type WbAttempt } from "@/lib/review";
import { koreanError } from "@/lib/supabase";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { WEEKDAYS } from "@/lib/format";
import type { ReviewData } from "@/lib/useReview";
import { bookNo, finishReviewTasks, perUnit, rangeLabel, roundName, stageOf, type Workbook } from "@/lib/workbooks";

const CAUSE_SHORT: Record<string, string> = Object.fromEntries(CAUSES.map((c) => [c.key, c.label.replace(" 부족", "").replace(" 실수", "")]));

function dayText(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return `${m}/${d}(${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

/** 칩 하나의 지금 상태 */
type Chip =
  | { kind: "wrong" } // 오답 할 것
  | { kind: "round"; k: number } // 회독 할 차례
  | { kind: "wait"; k: number; due: string } // 회독 기다림
  | { kind: "fixed"; what: string } // 오늘 다시 풀어 맞힘 (되돌리기 가능)
  | { kind: "again" } // 오늘 다시 풀었는데 또 틀림
  | { kind: "done" }
  | { kind: "paused" };

/**
 * 오답 정리 (2026-12-23 다시 짬, 사용자: "틀린 걸 한번 더 푸는 건 오답, 오답 후 … n번 더 푸는 건 회독", "시스템을 단순화").
 * 푼 날(N일차)별로 틀린 문제를 보여 주고, 다시 풀어서 맞힌 문제를 누르면 끝.
 *   · 오답 = 틀리고 아직 다시 안 푼 문제 → 날짜 상관없이 바로(같은 날도) 할 수 있다
 *   · 회독 = 오답 뒤 정해 둔 만큼(설정, 기본 0번) 며칠 간격으로 한 번 더
 * 할 것을 다 하면 오답 과제를 완료로. 자동 과제·알림만 틀리고 며칠 뒤에 생긴다.
 */
export default function WrongSheet({
  wb,
  data,
  taskDone,
  onComplete,
  onEdit,
  onClose,
}: {
  wb: Workbook;
  data: ReviewData;
  /** 오답 과제에서 열었으면 그 과제가 끝났는지 (문제집 화면에서 열면 undefined) */
  taskDone?: boolean;
  /** 할 것을 다 하거나 「과제 완료」를 누르면 */
  onComplete?: () => void;
  /** 플래너에서 열었을 때 — 과제 이름 고치기·지우기 화면으로 */
  onEdit?: () => void;
  onClose: () => void;
}) {
  const today = data.today;
  const todayYmd = dayToYmd(today);
  const times = data.settings.review_times;
  const [attempts, setAttempts] = useState<WbAttempt[] | null>(null);
  const [over, setOver] = useState<Map<string, ReviewItem>>(new Map());
  const [undo, setUndo] = useState<Map<string, { prev: ItemPatch; attemptId: number | null }>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    loadWbAttempts(wb.id)
      .then((r) => live && setAttempts(r))
      .catch((e) => live && setErr(koreanError(e)));
    return () => {
      live = false;
    };
  }, [wb.id]);

  const items = useMemo(() => data.items.filter((i) => i.workbook_id === wb.id).map((i) => over.get(i.id) ?? i), [data.items, wb.id, over]);
  const byNo = new Map(items.map((i) => [i.number, i]));
  /** 오늘 다시 푼 결과 */
  const todayResult = new Map<number, Result>();
  for (const a of attempts ?? []) if (a.kind === "review" && a.day === todayYmd) todayResult.set(a.number, a.result);
  for (const i of items) if (undo.has(i.id)) todayResult.set(i.number, "o");

  const chipOf = (n: number): Chip | null => {
    const it = byNo.get(n);
    if (!it) return null;
    if (it.last_reviewed === todayYmd && it.state !== "suspended") {
      if ((todayResult.get(n) ?? "o") !== "o") return { kind: "again" };
      return { kind: "fixed", what: it.step <= 1 ? "오답" : roundName(it.step - 1) };
    }
    const st = stageOf(it, todayYmd);
    if (st === "wrong") return { kind: "wrong" };
    if (st === "round") return { kind: "round", k: it.step };
    if (st === "wait") return { kind: "wait", k: it.step, due: it.due };
    return { kind: st };
  };
  const isTodo = (c: Chip | null) => c?.kind === "wrong" || c?.kind === "round";
  const showInTodo = (c: Chip | null) => isTodo(c) || c?.kind === "fixed" || c?.kind === "again";

  // 푼 날별 틀린 문제 (같은 문제는 가장 최근에 틀린 날 한 곳에)
  const days = useMemo(() => (attempts ? wrongDays(attempts, wb.round) : []), [attempts, wb.round]);
  const groups = (() => {
    const placed = new Set<number>();
    const out: { key: string; title: string; sub: string | null; range: string | null; solved: number; nums: { n: number; a: WbAttempt | null }[] }[] = [];
    const rounds = new Set(days.map((d) => d.round)).size > 1;
    for (const d of days) {
      const nums = d.wrong.filter((a) => !placed.has(a.number) && byNo.has(a.number));
      nums.forEach((a) => placed.add(a.number));
      out.push({
        key: d.day,
        title: `${rounds ? `${d.round}회독 ` : ""}${d.nth}일차`,
        sub: dayText(d.day),
        range: rangeLabel(wb, d.from, d.to),
        solved: d.solved,
        nums: nums.map((a) => ({ n: a.number, a })),
      });
    }
    const rest = items.filter((i) => !placed.has(i.number)).map((i) => i.number).sort((x, y) => x - y);
    if (rest.length) out.push({ key: "rest", title: "푼 날을 모르는 문제", sub: null, range: null, solved: 0, nums: rest.map((n) => ({ n, a: null })) });
    return out;
  })();

  const chips = items.map((i) => chipOf(i.number));
  const nWrong = chips.filter((c) => c?.kind === "wrong").length;
  const nRound = chips.filter((c) => c?.kind === "round").length;
  const nFixed = chips.filter((c) => c?.kind === "fixed").length;
  const nTodo = nWrong + nRound;
  const nDone = chips.filter((c) => c?.kind === "done").length;
  const showAll = all || (attempts !== null && nTodo + nFixed === 0);
  const split = perUnit(wb);

  async function tap(n: number) {
    const it = byNo.get(n);
    const c = chipOf(n);
    if (!it || !c || busy) return;
    setErr(null);
    setBusy(it.id);
    try {
      if (isTodo(c)) {
        const before = patchOf(it);
        const r = await fixItem(it, today, data.exam, data.load, data.settings.intervals, times);
        if (r.patch) {
          setOver((m) => new Map(m).set(it.id, { ...it, ...r.patch }));
          setUndo((m) => new Map(m).set(it.id, { prev: before, attemptId: r.attemptId }));
          const left = items.filter((x) => x.id !== it.id && isTodo(chipOf(x.number))).length;
          if (left === 0) finishToday();
        }
      } else if (c.kind === "fixed") {
        const u = undo.get(it.id);
        const back = await unfixItem(it, u?.prev ?? null, u?.attemptId ?? null, today);
        setOver((m) => new Map(m).set(it.id, { ...it, ...back }));
        setUndo((m) => {
          const x = new Map(m);
          x.delete(it.id);
          return x;
        });
      }
    } catch (e) {
      setErr(koreanError(e));
    } finally {
      setBusy(null);
    }
  }

  function finishToday() {
    setCompleted(true);
    if (onComplete) {
      if (taskDone === false) onComplete();
    } else finishReviewTasks(data.tasks, (id) => (id === wb.id ? 0 : 1), todayYmd).catch(() => {});
  }

  function chip(n: number, a: WbAttempt | null) {
    const c = chipOf(n);
    const it = byNo.get(n);
    const b = bookNo(wb, n);
    const top = split && b.unit ? b.unit.name : null;
    const first = a?.result ?? it?.first_result ?? "x";
    const cause = a?.cause ?? it?.cause ?? null;
    const tappable = isTodo(c) || c?.kind === "fixed";
    const ok = c?.kind === "fixed" || c?.kind === "done";
    const tag =
      c?.kind === "round"
        ? roundName(c.k)
        : c?.kind === "wait"
          ? `${roundName(c.k)} · ${dayText(c.due).replace(/\(.\)/, "")}`
          : c?.kind === "fixed"
            ? `${c.what} 끝`
            : c?.kind === "done"
              ? "끝"
              : c?.kind === "again"
                ? "또 틀림 · 내일 다시"
                : c?.kind === "paused"
                  ? "뺌"
                  : null;
    return (
      <button
        key={n}
        type="button"
        disabled={!tappable || busy !== null}
        aria-pressed={c?.kind === "fixed"}
        aria-label={`${top ? `${top} ` : ""}${b.no}번 ${RESULT_MARK[first]}${tag ? ` ${tag}` : " 오답"}`}
        onClick={() => tap(n)}
        className={`flex min-h-10 items-center gap-1 rounded-xl border px-2.5 py-1 text-left disabled:cursor-default ${
          ok ? "border-transparent bg-live-soft text-live" : isTodo(c) ? "border-accent/60 bg-bg" : "border-line bg-bg opacity-70"
        } ${busy === it?.id ? "opacity-50" : ""}`}
      >
        {ok ? <Check size={14} className="shrink-0" /> : <span className={`text-[14px] font-bold ${first === "x" ? "text-danger" : "text-warn"}`}>{RESULT_MARK[first]}</span>}
        <span className="leading-tight">
          {top && <span className="block text-[10px] opacity-70">{top}</span>}
          <span className={`num text-[14px] font-semibold ${ok ? "line-through decoration-2" : ""}`}>{b.no}번</span>
          {!ok && c?.kind === "wrong" && cause && <span className="ml-1 text-[11px] text-muted">{CAUSE_SHORT[cause]}</span>}
          {tag && <span className={`ml-1 text-[11px] ${c?.kind === "again" ? "text-danger" : c?.kind === "round" ? "font-semibold text-accent" : "text-faint"}`}>{tag}</span>}
        </span>
      </button>
    );
  }

  const ruleText =
    times === 1
      ? "한 번 맞히면 끝 — 과제·알림에 다시 안 나와요."
      : times === 0
        ? "정해 둔 날짜마다 끝까지 다시 나와요."
        : `오답 뒤 회독 ${times - 1}번까지 하면 끝이에요.`;

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-label="오답 정리"
        className="mx-auto flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-3xl border-t border-line bg-surface pb-[calc(env(safe-area-inset-bottom)+16px)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 px-5 pt-5">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[16px] font-bold">
              <span className="size-2 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[wb.subject] }} />
              <span className="truncate">{wb.title} 오답</span>
            </p>
            <p className="mt-0.5 text-[12px] text-muted">
              {attempts === null
                ? "불러오는 중…"
                : nTodo
                  ? [nWrong ? `오답 ${nWrong}문제` : null, nRound ? `회독 ${nRound}문제` : null].filter(Boolean).join(" · ") + " 남음"
                  : nFixed
                    ? "오늘 할 건 다 했어요"
                    : items.length
                      ? "지금 할 오답이 없어요"
                      : "아직 틀린 문제가 없어요"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {onEdit && (
              <button type="button" onClick={onEdit} className="h-8 whitespace-nowrap rounded-lg px-2 text-[12px] font-semibold text-muted">
                과제 고치기
              </button>
            )}
            <button aria-label="닫기" onClick={onClose} className="grid size-8 place-items-center rounded-full text-muted">
              <X size={20} />
            </button>
          </div>
        </div>

        {nTodo + nFixed > 0 && (
          <div className="mx-5 mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <div className="h-full rounded-full bg-live transition-[width]" style={{ width: `${(nFixed / (nTodo + nFixed)) * 100}%` }} />
          </div>
        )}

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-5">
          <p className="mb-3 text-[12px] leading-relaxed text-faint">
            다시 풀어서 맞힌 문제를 누르세요. 틀린 날 바로 해도 돼요. {ruleText}{" "}
            <Link href="/review/settings" className="font-semibold text-accent">
              회독 정하기
            </Link>
          </p>

          {completed && nTodo === 0 && <p className="mb-3 rounded-xl bg-live-soft px-3 py-2 text-[13px] font-semibold text-live">다 했어요! 오답 과제를 완료로 표시했어요.</p>}

          {attempts !== null && items.length === 0 && <p className="py-6 text-center text-[14px] text-muted">채점할 때 △·×를 표시한 문제가 푼 날별로 여기 모여요.</p>}
          {attempts !== null && items.length > 0 && !showAll && nTodo === 0 && nFixed === 0 && <p className="py-4 text-center text-[14px] text-muted">지금 할 오답이 없어요.</p>}

          <ul className="space-y-3 pb-2">
            {groups.map((g) => {
              const nums = showAll ? g.nums : g.nums.filter(({ n }) => showInTodo(chipOf(n)));
              if (!showAll && nums.length === 0) return null;
              return (
                <li key={g.key} className="rounded-2xl border border-line px-3.5 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[14px] font-bold">
                      {g.title}
                      {g.sub && <span className="font-normal text-muted"> · {g.sub}</span>}
                    </p>
                    {g.range && (
                      <p className="min-w-0 truncate text-[12px] text-muted">
                        {g.range} · {g.solved}문제
                      </p>
                    )}
                  </div>
                  {nums.length === 0 ? (
                    <p className="mt-1.5 text-[13px] text-live">○ 다 맞혔어요</p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1.5">{nums.map(({ n, a }) => chip(n, a))}</div>
                  )}
                </li>
              );
            })}
          </ul>

          {attempts !== null && items.length > 0 && (
            <button type="button" onClick={() => setAll(!showAll)} className="mb-2 w-full py-1.5 text-[12px] font-semibold text-muted">
              {showAll ? "할 것만 보기" : `끝낸 문제·푼 날 전부 보기${nDone ? ` (끝 ${nDone})` : ""}`}
            </button>
          )}
        </div>

        {err && <p className="px-5 pt-2 text-[13px] text-danger">{err}</p>}

        <div className="flex gap-2 px-5 pt-3">
          {onComplete && taskDone === false && !completed ? (
            <>
              <button type="button" onClick={onClose} className="h-12 flex-1 rounded-2xl bg-surface-2 text-[15px] font-semibold">
                {nFixed ? "나중에 더" : "나중에"}
              </button>
              <button
                type="button"
                onClick={() => {
                  onComplete();
                  onClose();
                }}
                className="h-12 flex-[2] rounded-2xl bg-accent text-[15px] font-bold text-bg"
              >
                {nTodo ? "여기까지 · 과제 완료" : "과제 완료"}
              </button>
            </>
          ) : (
            <button type="button" onClick={onClose} className="h-12 flex-1 rounded-2xl bg-surface-2 text-[15px] font-semibold">
              닫기
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
