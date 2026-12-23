"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, X } from "lucide-react";
import { CAUSES, RESULT_MARK, loadFirstAttempts, setFixed, wrongDays, type FirstAttempt } from "@/lib/review";
import { koreanError } from "@/lib/supabase";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { WEEKDAYS } from "@/lib/format";
import { bookNo, notifyWorkbooks, perUnit, rangeLabel, type Workbook } from "@/lib/workbooks";

const CAUSE_SHORT: Record<string, string> = Object.fromEntries(CAUSES.map((c) => [c.key, c.label.replace(" 부족", "").replace(" 실수", "")]));

function dayText(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return `${m}/${d}(${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

/**
 * 오답 정리 (2026-12-23, 사용자: "오답을 눌렀을 때 몇일차에 푼 문제들을 쭉 나열하고 오답한 문제를 클릭해서 고쳤다고 표시").
 * 첫 풀이에서 △·×였던 문제를 푼 날(N일차)별로 보여 주고, 누르면 고쳤다고 표시한다(review_attempts.fixed_at).
 * 고친 표시는 복습 일정과 따로 — 복습할 날이 된 문제는 위의 「카드로 다시 풀기」로.
 */
export default function WrongSheet({
  wb,
  due,
  taskDone,
  onComplete,
  onClose,
}: {
  wb: Workbook;
  /** 오늘까지 복습할 날이 된 이 문제집 문제 수 */
  due: number;
  /** 오답 복습 과제에서 열었으면 그 과제가 끝났는지 (문제집 화면에서 열면 undefined) */
  taskDone?: boolean;
  onComplete?: () => void;
  onClose: () => void;
}) {
  const [list, setList] = useState<FirstAttempt[] | null>(null);
  const [ready, setReady] = useState(true);
  const [all, setAll] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    loadFirstAttempts(wb.id)
      .then((r) => {
        if (!live) return;
        setList(r.list);
        setReady(r.fixedReady);
      })
      .catch((e) => live && setErr(koreanError(e)));
    return () => {
      live = false;
    };
  }, [wb.id]);

  const days = useMemo(() => (list ? wrongDays(list) : []), [list]);
  const wrongAll = days.flatMap((d) => d.wrong);
  const fixedN = wrongAll.filter((a) => a.fixed_at).length;
  const shown = all ? days : days.filter((d) => d.wrong.some((a) => !a.fixed_at));
  const split = perUnit(wb);
  const rounds = new Set(days.map((d) => d.round)).size > 1;

  async function toggle(ids: number[], fixed: boolean) {
    if (!ready) return setErr("고친 표시는 데이터베이스 업데이트(13-workbooks 다시 실행)가 필요해요");
    const at = fixed ? new Date().toISOString() : null;
    const before = list;
    setList((l) => l && l.map((a) => (ids.includes(a.id) ? { ...a, fixed_at: at } : a)));
    setErr(null);
    try {
      await setFixed(ids, fixed);
      notifyWorkbooks();
    } catch (e) {
      setList(before);
      setErr(koreanError(e));
    }
  }

  const label = (n: number) => {
    const b = bookNo(wb, n);
    return split && b.unit ? { top: b.unit.name, no: `${b.no}번` } : { top: null, no: `${b.no}번` };
  };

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
              <span className="truncate">{wb.title} 오답 정리</span>
            </p>
            <p className="mt-0.5 text-[12px] text-muted">
              {list === null ? "불러오는 중…" : wrongAll.length ? `틀린 문제 ${wrongAll.length}개 중 ${fixedN}개 고침` : "아직 틀린 문제가 없어요"}
              <span className="text-faint"> · 고친 문제를 누르세요</span>
            </p>
          </div>
          <button aria-label="닫기" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full text-muted">
            <X size={20} />
          </button>
        </div>

        {wrongAll.length > 0 && (
          <div className="mx-5 mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <div className="h-full rounded-full bg-live transition-[width]" style={{ width: `${(fixedN / wrongAll.length) * 100}%` }} />
          </div>
        )}

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-5">
          {due > 0 && (
            <Link href={`/review?b=${wb.id}`} className="mb-3 flex items-center gap-2 rounded-2xl bg-accent-soft px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-accent">복습할 날이 된 {due}문제</p>
                <p className="text-[12px] text-muted">정해 둔 복습 주기대로 카드로 다시 풀기</p>
              </div>
              <ChevronRight size={18} className="shrink-0 text-accent" />
            </Link>
          )}

          {days.length > 0 && (
            <div role="radiogroup" aria-label="보기" className="mb-2 flex gap-1 rounded-xl bg-surface-2 p-1 text-[13px]">
              {[
                { v: false, t: "안 고친 것만" },
                { v: true, t: "푼 날 전부" },
              ].map((o) => (
                <button
                  key={o.t}
                  type="button"
                  role="radio"
                  aria-checked={all === o.v}
                  onClick={() => setAll(o.v)}
                  className={`h-8 flex-1 rounded-lg font-semibold ${all === o.v ? "bg-surface text-fg shadow-sm" : "text-muted"}`}
                >
                  {o.t}
                </button>
              ))}
            </div>
          )}

          {list !== null && shown.length === 0 && (
            <p className="py-8 text-center text-[14px] text-muted">
              {days.length === 0 ? "채점한 분량이 생기면 푼 날별로 여기에 모여요." : "고칠 문제가 없어요. 다 고쳤어요!"}
            </p>
          )}

          <ul className="space-y-3 pb-2">
            {shown.map((d) => {
              const left = d.wrong.filter((a) => !a.fixed_at);
              return (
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
                    <>
                      <p className="mt-0.5 text-[12px] text-faint">
                        틀림 {d.wrong.length}
                        {left.length ? ` · 남은 ${left.length}` : " · 다 고쳤어요"}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {d.wrong.map((a) => {
                          const l = label(a.number);
                          const fixed = !!a.fixed_at;
                          return (
                            <button
                              key={a.id}
                              type="button"
                              aria-pressed={fixed}
                              aria-label={`${l.top ? `${l.top} ` : ""}${l.no} ${RESULT_MARK[a.result]}${fixed ? " 고침" : ""}`}
                              onClick={() => toggle([a.id], !fixed)}
                              className={`flex min-h-10 items-center gap-1 rounded-xl border px-2.5 py-1 text-left ${
                                fixed ? "border-transparent bg-live-soft text-live" : "border-line bg-bg"
                              }`}
                            >
                              {fixed ? (
                                <Check size={14} className="shrink-0" />
                              ) : (
                                <span className={`text-[14px] font-bold ${a.result === "x" ? "text-danger" : "text-warn"}`}>{RESULT_MARK[a.result]}</span>
                              )}
                              <span className="leading-tight">
                                {l.top && <span className="block text-[10px] opacity-70">{l.top}</span>}
                                <span className={`num text-[14px] font-semibold ${fixed ? "line-through decoration-2" : ""}`}>{l.no}</span>
                                {a.cause && !fixed && <span className="ml-1 text-[11px] text-muted">{CAUSE_SHORT[a.cause]}</span>}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      {left.length > 1 && (
                        <button type="button" onClick={() => toggle(left.map((a) => a.id), true)} className="mt-2 text-[12px] font-semibold text-accent">
                          이 날 {left.length}문제 모두 고쳤어요
                        </button>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        {err && <p className="px-5 pt-2 text-[13px] text-danger">{err}</p>}

        <div className="flex gap-2 px-5 pt-3">
          {onComplete && taskDone === false ? (
            <>
              <button type="button" onClick={onClose} className="h-12 flex-1 rounded-2xl bg-surface-2 text-[15px] font-semibold">
                나중에
              </button>
              <button type="button" onClick={onComplete} className="h-12 flex-[2] rounded-2xl bg-accent text-[15px] font-bold text-bg">
                {wrongAll.length > 0 && fixedN === wrongAll.length ? "다 고쳤어요 · 과제 완료" : "오늘 오답 정리 끝 · 과제 완료"}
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
