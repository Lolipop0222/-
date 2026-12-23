"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, X } from "lucide-react";
import { dayToYmd } from "@/lib/lectures";
import {
  CAUSES,
  RESULT_MARK,
  fixItem,
  loadWbAttempts,
  patchOf,
  unfixItem,
  wrongDays,
  type ItemPatch,
  type Result,
  type ReviewItem,
  type WbAttempt,
} from "@/lib/review";
import { koreanError } from "@/lib/supabase";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { WEEKDAYS } from "@/lib/format";
import type { ReviewData } from "@/lib/useReview";
import { bookNo, dueItemsOf, finishReviewTasks, todayItemsOf, perUnit, rangeLabel, type Workbook } from "@/lib/workbooks";

const CAUSE_SHORT: Record<string, string> = Object.fromEntries(CAUSES.map((c) => [c.key, c.label.replace(" 부족", "").replace(" 실수", "")]));

function dayText(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return `${m}/${d}(${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

type ChipState =
  | { kind: "todo"; due: boolean } // 아직 (due = 오늘 할 차례)
  | { kind: "fixed"; undoable: boolean } // 오늘 고침
  | { kind: "again"; result: Result } // 오늘 카드로 다시 풀었는데 또 틀림
  | { kind: "done" } // 정한 횟수를 다 채움
  | { kind: "paused" };

/**
 * 오답 정리·오답 복습 (2026-12-23, 사용자: "오답을 눌렀을 때 몇일차에 푼 문제들을 쭉 나열하고 오답한 문제를 클릭해서 고쳤다고 표시",
 * 이어서 "틀린 문제가 3일 뒤 오답할 차례면 그날 과제에 자동으로, 1번 오답을 진행하면 2회독 이상을 원하지 않는 한 알림과 과제에서 빼 줘").
 * 「오늘 할 오답」 = 오늘까지 다시 풀 차례가 된 문제 + 오늘 처음 풀다 틀린 문제를 푼 날(N일차)별로. 누르면 고침(= ○로 다시 푼 것) → 정한 횟수(기본 1번)를 채우면 끝.
 * 못 고친 것은 그대로 두면 다음 날 과제로 넘어간다. 「틀린 문제 전체」 = 푼 날별 모든 오답과 지금 상태(끝·다음 날짜), 미리 고쳐도 된다.
 */
export default function WrongSheet({
  wb,
  data,
  taskDone,
  onComplete,
  onClose,
}: {
  wb: Workbook;
  data: ReviewData;
  /** 오답 복습 과제에서 열었으면 그 과제가 끝났는지 (문제집 화면에서 열면 undefined) */
  taskDone?: boolean;
  /** 오늘 할 오답을 다 하거나 「과제 완료」를 누르면 */
  onComplete?: () => void;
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

  const items = useMemo(
    () => data.items.filter((i) => i.workbook_id === wb.id).map((i) => over.get(i.id) ?? i),
    [data.items, wb.id, over],
  );
  const due = dueItemsOf(wb.id, items, todayYmd);
  const fixedToday = items.filter((i) => i.last_reviewed === todayYmd);
  const [view, setView] = useState<"today" | "all">(() => (todayItemsOf(wb.id, data.items, data.attempts, todayYmd).length ? "today" : "all"));

  useEffect(() => {
    let live = true;
    loadWbAttempts(wb.id)
      .then((r) => live && setAttempts(r))
      .catch((e) => live && setErr(koreanError(e)));
    return () => {
      live = false;
    };
  }, [wb.id]);

  const byNo = useMemo(() => new Map(items.map((i) => [i.number, i])), [items]);
  /** 오늘 카드로 다시 푼 결과 (이 화면에서 고친 건 ○) */
  const todayResult = new Map<number, Result>();
  for (const a of attempts ?? []) if (a.kind === "review" && a.day === todayYmd) todayResult.set(a.number, a.result);
  for (const i of items) if (undo.has(i.id)) todayResult.set(i.number, "o");

  const stateOf = (n: number): ChipState | null => {
    const it = byNo.get(n);
    if (!it) return null;
    if (it.last_reviewed === todayYmd) {
      const r = todayResult.get(n) ?? "o";
      return r === "o" ? { kind: "fixed", undoable: true } : { kind: "again", result: r };
    }
    if (it.state === "graduated") return { kind: "done" };
    if (it.state === "suspended") return { kind: "paused" };
    return { kind: "todo", due: it.due <= todayYmd || todaySet.has(n) };
  };

  const days = useMemo(() => (attempts ? wrongDays(attempts) : []), [attempts]);
  // 오늘 할 오답: 차례가 된 것 + 오늘 고친 것을, 그 문제를 (가장 최근에) 틀린 날로 묶기
  // 오늘 할 오답 = 날이 된 것 + 오늘 처음 풀다 틀린 것(바로 오답해도 됨) + 오늘 고친 것
  const fresh = todayItemsOf(wb.id, items, [...data.attempts, ...(attempts ?? []).map((a) => ({ ...a, workbook_id: wb.id }))], todayYmd);
  const todaySet = new Set([...due, ...fresh, ...fixedToday].map((i) => i.number));
  const todayDays = (() => {
    const placed = new Set<number>();
    const out: { key: string; title: string; sub: string | null; nums: { n: number; a: WbAttempt | null }[] }[] = [];
    for (const d of days) {
      const nums = d.wrong.filter((a) => todaySet.has(a.number) && !placed.has(a.number));
      nums.forEach((a) => placed.add(a.number));
      if (nums.length) out.push({ key: d.day, title: `${d.round > 1 ? `${d.round}회독 ` : ""}${d.nth}일차`, sub: dayText(d.day), nums: nums.map((a) => ({ n: a.number, a })) });
    }
    const rest = [...todaySet].filter((n) => !placed.has(n)).sort((a, b) => a - b);
    if (rest.length) out.push({ key: "rest", title: "예전에 푼 문제", sub: null, nums: rest.map((n) => ({ n, a: null })) });
    return out;
  })();

  const wrongAll = days.flatMap((d) => d.wrong);
  const doneAll = new Set(items.filter((i) => i.state === "graduated").map((i) => i.number));
  const split = perUnit(wb);
  const rounds = new Set(days.map((d) => d.round)).size > 1;
  const todayTotal = todaySet.size;
  const todayFixed = [...todaySet].filter((n) => stateOf(n)?.kind === "fixed").length;

  async function tap(n: number) {
    const it = byNo.get(n);
    const st = stateOf(n);
    if (!it || !st || busy) return;
    setErr(null);
    setBusy(it.id);
    try {
      if (st.kind === "todo") {
        const before = patchOf(it);
        const r = await fixItem(it, today, data.exam, data.load, data.settings.intervals, times);
        if (r.patch) {
          const next = { ...it, ...r.patch };
          setOver((m) => new Map(m).set(it.id, next));
          setUndo((m) => new Map(m).set(it.id, { prev: before, attemptId: r.attemptId }));
          // 오늘 할 오답을 다 했으면 오늘 오답 복습 과제를 완료로
          const left = [...todaySet].filter((n) => n !== it.number && stateOf(n)?.kind === "todo").length;
          if (left === 0 && todaySet.has(it.number)) finishToday();
        }
      } else if (st.kind === "fixed" && st.undoable) {
        const u = undo.get(it.id);
        const back = await unfixItem(it, u?.prev ?? null, u?.attemptId ?? null, today);
        setOver((m) => new Map(m).set(it.id, { ...it, ...back }));
        setUndo((m) => {
          const c = new Map(m);
          c.delete(it.id);
          return c;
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

  const label = (n: number) => {
    const b = bookNo(wb, n);
    return { top: split && b.unit ? b.unit.name : null, no: `${b.no}번` };
  };

  function chip(n: number, a: WbAttempt | null, key: string | number) {
    const st = stateOf(n);
    const it = byNo.get(n);
    const l = label(n);
    const first = a?.result ?? it?.first_result ?? "x";
    const cause = a?.cause ?? it?.cause ?? null;
    const tappable = st?.kind === "todo" || (st?.kind === "fixed" && st.undoable);
    const ok = st?.kind === "fixed" || st?.kind === "done";
    const tag =
      st?.kind === "done"
        ? "끝"
        : st?.kind === "paused"
          ? "뺌"
          : st?.kind === "again"
            ? "또 틀림"
            : st?.kind === "todo" && !st.due && it
              ? dayText(it.due).replace(/\(.\)/, "")
              : st?.kind === "todo" && times > 1 && it
                ? `${it.step + 1}/${times}`
                : null;
    return (
      <button
        key={key}
        type="button"
        disabled={!tappable || busy !== null}
        aria-pressed={st?.kind === "fixed"}
        aria-label={`${l.top ? `${l.top} ` : ""}${l.no} ${RESULT_MARK[first]}${st?.kind === "fixed" ? " 고침" : st?.kind === "done" ? " 끝" : ""}`}
        onClick={() => tap(n)}
        className={`flex min-h-10 items-center gap-1 rounded-xl border px-2.5 py-1 text-left disabled:cursor-default ${
          ok ? "border-transparent bg-live-soft text-live" : st?.kind === "todo" && st.due ? "border-accent/50 bg-bg" : "border-line bg-bg"
        } ${busy === it?.id ? "opacity-50" : ""}`}
      >
        {ok ? (
          <Check size={14} className="shrink-0" />
        ) : (
          <span className={`text-[14px] font-bold ${first === "x" ? "text-danger" : "text-warn"}`}>{RESULT_MARK[first]}</span>
        )}
        <span className="leading-tight">
          {l.top && <span className="block text-[10px] opacity-70">{l.top}</span>}
          <span className={`num text-[14px] font-semibold ${ok ? "line-through decoration-2" : ""}`}>{l.no}</span>
          {!ok && cause && <span className="ml-1 text-[11px] text-muted">{CAUSE_SHORT[cause]}</span>}
          {tag && <span className={`ml-1 text-[11px] ${st?.kind === "again" ? "text-danger" : "text-faint"}`}>{tag}</span>}
        </span>
      </button>
    );
  }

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
                : view === "today"
                  ? todayTotal
                    ? `오늘 할 오답 ${todayTotal}개 중 ${todayFixed}개 고침`
                    : "오늘 오답할 문제가 없어요"
                  : wrongAll.length
                    ? `틀린 문제 ${new Set(wrongAll.map((a) => a.number)).size}개 · 끝낸 것 ${doneAll.size}개`
                    : "아직 틀린 문제가 없어요"}
            </p>
          </div>
          <button aria-label="닫기" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full text-muted">
            <X size={20} />
          </button>
        </div>

        {view === "today" && todayTotal > 0 && (
          <div className="mx-5 mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <div className="h-full rounded-full bg-live transition-[width]" style={{ width: `${(todayFixed / todayTotal) * 100}%` }} />
          </div>
        )}

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-5">
          <div role="radiogroup" aria-label="보기" className="mb-2 flex gap-1 rounded-xl bg-surface-2 p-1 text-[13px]">
            {(
              [
                { v: "today", t: `오늘 할 오답${todayTotal ? ` ${todayTotal}` : ""}` },
                { v: "all", t: "틀린 문제 전체" },
              ] as const
            ).map((o) => (
              <button
                key={o.v}
                type="button"
                role="radio"
                aria-checked={view === o.v}
                onClick={() => setView(o.v)}
                className={`h-8 flex-1 rounded-lg font-semibold ${view === o.v ? "bg-surface text-fg shadow-sm" : "text-muted"}`}
              >
                {o.t}
              </button>
            ))}
          </div>

          <p className="mb-3 text-[12px] leading-relaxed text-faint">
            {view === "today"
              ? `다시 풀어서 맞힌 문제를 누르세요. ${times === 0 ? "정해 둔 주기 끝까지 다시 나와요." : times === 1 ? "한 번 고치면 끝이라 과제·알림에 다시 안 나와요." : `${times}번 고치면 끝이에요.`} 못 고친 건 그대로 두면 다음 날 과제로 넘어가요.`
              : "푼 날별 모든 오답이에요. 차례가 안 된 문제도 미리 고칠 수 있어요."}
            {" "}
            <Link href="/review/settings" className="font-semibold text-accent">
              몇 번 풀지 바꾸기
            </Link>
          </p>

          {completed && (
            <p className="mb-3 rounded-xl bg-live-soft px-3 py-2 text-[13px] font-semibold text-live">오늘 할 오답을 다 했어요! 오늘 오답 복습 과제를 완료로 표시했어요.</p>
          )}

          {view === "today" && due.length > 0 && (
            <Link href={`/review?b=${wb.id}`} className="mb-3 flex items-center gap-2 rounded-2xl bg-accent-soft px-4 py-2.5">
              <p className="min-w-0 flex-1 text-[13px] font-semibold text-accent">카드로 하나씩 ○△× 채점하며 풀기</p>
              <ChevronRight size={18} className="shrink-0 text-accent" />
            </Link>
          )}

          {attempts !== null && view === "today" && todayTotal === 0 && (
            <p className="py-6 text-center text-[14px] text-muted">
              {items.some((i) => i.state === "active") ? "다음 차례가 되면 그날 플래너에 오답 복습 과제가 생겨요." : "다시 풀 문제가 없어요."}
            </p>
          )}
          {attempts !== null && view === "all" && days.length === 0 && (
            <p className="py-6 text-center text-[14px] text-muted">채점한 분량이 생기면 푼 날별로 여기에 모여요.</p>
          )}

          <ul className="space-y-3 pb-2">
            {view === "today"
              ? todayDays.map((g) => (
                  <li key={g.key} className="rounded-2xl border border-line px-3.5 py-3">
                    <p className="text-[14px] font-bold">
                      {g.title}
                      {g.sub && <span className="font-normal text-muted"> · {g.sub}에 틀림</span>}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {g.nums.map(({ n, a }) => chip(n, a, n))}
                    </div>
                  </li>
                ))
              : days.map((d) => (
                  <li key={d.day} className="rounded-2xl border border-line px-3.5 py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[14px] font-bold">
                        {rounds && <span className="text-accent">{d.round}회독 </span>}
                        {d.nth}일차 <span className="font-normal text-muted">· {dayText(d.day)}</span>
                      </p>
                      <p className="min-w-0 truncate text-[12px] text-muted">
                        {rangeLabel(wb, d.from, d.to)} · {d.solved}문제
                      </p>
                    </div>
                    {d.wrong.length === 0 ? (
                      <p className="mt-1.5 text-[13px] text-live">○ 다 맞혔어요</p>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {d.wrong.map((a) => chip(a.number, a, a.id))}
                      </div>
                    )}
                  </li>
                ))}
          </ul>
        </div>

        {err && <p className="px-5 pt-2 text-[13px] text-danger">{err}</p>}

        <div className="flex gap-2 px-5 pt-3">
          {onComplete && taskDone === false && !completed ? (
            <>
              <button type="button" onClick={onClose} className="h-12 flex-1 rounded-2xl bg-surface-2 text-[15px] font-semibold">
                나중에
              </button>
              <button
                type="button"
                onClick={() => {
                  onComplete();
                  onClose();
                }}
                className="h-12 flex-[2] rounded-2xl bg-accent text-[15px] font-bold text-bg"
              >
                {todayTotal > todayFixed ? "여기까지 · 과제 완료" : "과제 완료"}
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

