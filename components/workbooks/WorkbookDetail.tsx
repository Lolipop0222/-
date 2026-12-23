"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, ArrowLeft, BarChart3, BookOpen, ListChecks, Pause, PenLine, Pencil, Play, RotateCcw, Trash2 } from "lucide-react";
import { Badge, Card, ErrorText } from "@/components/ui";
import WbPicker, { type WbChoice } from "@/components/workbooks/WbPicker";
import WrongSheet from "@/components/workbooks/WrongSheet";
import { updateTask } from "@/lib/planner";
import { dayToYmd, mdOf, ymdToDay } from "@/lib/lectures";
import { CAUSES, RESULT_MARK, baseInterval, intervalsText, setItemState, type ReviewItem } from "@/lib/review";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { koreanError } from "@/lib/supabase";
import type { ReviewData } from "@/lib/useReview";
import {
  achieved,
  achievedText,
  addWbTask,
  bookProgress,
  deleteWorkbook,
  dueItemsOf,
  notifyWorkbooks,
  numLabel,
  planOf,
  planText,
  progressText,
  setWorkbookArchived,
  startNextRound,
  unitOf,
  type WbTask,
  type Workbook,
} from "@/lib/workbooks";

/**
 * 문제집 하나 — 진도, 오늘 분량, 복습 단계 분포, 오답 목록(잠시 빼기), 푼 기록(채점), 관리.
 */
export default function WorkbookDetail({
  wb,
  data,
  onBack,
  onEdit,
  onGrade,
  onRecord,
}: {
  wb: Workbook;
  data: ReviewData;
  onBack: () => void;
  onEdit: () => void;
  onGrade: (t: WbTask) => void;
  /** 플래너 없이 푼 만큼 바로 기록·채점 (2026-12-21) */
  onRecord: () => void;
}) {
  const today = data.today;
  const todayYmd = dayToYmd(today);
  const tasks = useMemo(() => data.tasks.filter((t) => t.workbook_id === wb.id), [data.tasks, wb.id]);
  const items = useMemo(() => data.items.filter((i) => i.workbook_id === wb.id).sort((a, b) => a.number - b.number), [data.items, wb.id]);
  const iv = data.settings.intervals;
  /** 복습 단계 이름 — 다음 간격으로 부른다 */
  const stepName = (s: number) => `${baseInterval(s, iv)}일`;
  const { pct, text: progText, pr } = bookProgress(wb, data.tasks);
  const todayTasks = tasks.filter((t) => t.task_date === todayYmd && !t.wb_direct); // 바로 기록은 「푼 기록」에만
  const [add, setAdd] = useState<WbChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [confirmRound, setConfirmRound] = useState(false);
  const [roundNote, setRoundNote] = useState<string | null>(null);
  const [fixing, setFixing] = useState<WbTask | "open" | null>(null);

  const active = items.filter((i) => i.state === "active");
  const graduated = items.filter((i) => i.state === "graduated").length;
  const suspended = items.filter((i) => i.state === "suspended").length;
  const L = iv.length;
  const steps = Array.from({ length: L + 1 }, (_, s) => active.filter((i) => (s === L ? i.step >= L : i.step === s)).length);
  const maxStep = Math.max(1, ...steps, graduated);
  const causeCount = CAUSES.map((c) => ({ ...c, n: items.filter((i) => i.cause === c.key).length })).filter((c) => c.n > 0);
  const graded = tasks.filter((t) => t.done && t.wb_graded && t.wb_from && t.wb_to);
  const gradedCount = graded.reduce((s, t) => s + countIn(wb, t), 0);
  const wrongRate = gradedCount ? Math.round((items.length / gradedCount) * 100) : null;

  async function run(f: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(koreanError(e));
    } finally {
      setBusy(false);
    }
  }

  const shown = showAll ? items : items.filter((i) => i.state !== "graduated").slice(0, 40);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-1 bg-bg/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-lg">
        <button
          type="button"
          onClick={onBack}
          aria-label="뒤로"
          className="grid size-10 shrink-0 place-items-center rounded-full text-muted active:bg-surface-2"
        >
          <ArrowLeft size={22} />
        </button>
        <h1 className="flex min-w-0 flex-1 items-center gap-1.5 text-[17px] font-semibold">
          <span className="size-2 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[wb.subject] }} />
          <span className="truncate">{wb.title}</span>
        </h1>
        <button
          type="button"
          onClick={onEdit}
          aria-label="문제집 고치기"
          className="grid size-10 shrink-0 place-items-center rounded-full text-muted active:bg-surface-2"
        >
          <Pencil size={18} />
        </button>
      </header>

      <div className="space-y-4 px-5 pb-10 pt-1">
        {/* 진도 */}
        <Card>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[13px] font-semibold text-muted">
              {wb.subject}
              {wb.detail ? ` · ${wb.detail}` : ""}
            </p>
            <span className="flex shrink-0 gap-1">
              {wb.round > 1 && <Badge tone="accent">{wb.round}회독</Badge>}
              {wb.archived && <Badge>보관함</Badge>}
            </span>
          </div>
          <p className="num mt-1 text-[28px] font-bold leading-tight">
            {pct}% <span className="text-[14px] font-semibold text-muted">· {progText}</span>
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: SUBJECT_COLOR[wb.subject] }} />
          </div>
          <p className="mt-2 text-[12px] text-muted">
            {pr.lastNo || pr.lastPage
              ? progressText(wb, pr) + " 풀었어요"
              : "아직 푼 분량이 없어요"}
            {pr.lastNo && unitOf(wb, pr.lastNo) ? ` · 현재 단원 ${unitOf(wb, pr.lastNo)!.name}` : ""}
          </p>
          {!wb.archived && pct < 100 && (
            <button
              onClick={onRecord}
              className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-accent text-[14px] font-bold text-bg"
            >
              <PenLine size={16} /> 푼 만큼 기록 · 채점
            </button>
          )}
          {!wb.archived && (pct >= 100 || confirmRound) && wb.round < 20 && (
            <div className="mt-3 border-t border-line pt-3">
              {confirmRound ? (
                <>
                  <p className="text-[12px] leading-relaxed text-muted">
                    {pct < 100 ? `아직 ${pct}%만 풀었어요. ` : ""}
                    {wb.round + 1}회독을 시작하면 진도가 처음부터 다시 세어지고, 플래너의 안 끝낸 분량도 1번부터 나와요. 복습 문제와 지난 회독 기록은 그대로 남아 「오답 분석」에서 회독별로 비교돼요.
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button onClick={() => setConfirmRound(false)} className="h-9 rounded-xl border border-line text-[13px] font-semibold text-muted">
                      그만두기
                    </button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const ok = await startNextRound(wb);
                          setConfirmRound(false);
                          setRoundNote(ok ? null : "회독을 쓰려면 데이터베이스 업데이트가 필요해요 (13-workbooks.sql 다시 실행).");
                        })
                      }
                      className="h-9 rounded-xl bg-accent text-[13px] font-bold text-bg disabled:opacity-40"
                    >
                      {wb.round + 1}회독 시작
                    </button>
                  </div>
                </>
              ) : (
                <button
                  onClick={() => setConfirmRound(true)}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-soft text-[13px] font-bold text-accent"
                >
                  <RotateCcw size={15} /> 다 풀었어요! {wb.round + 1}회독 시작하기
                </button>
              )}
            </div>
          )}
          {roundNote && <p className="mt-2 text-[12px] text-warn">{roundNote}</p>}
        </Card>

        {/* 오늘 분량 */}
        <Card>
          <p className="mb-2 flex items-center gap-1.5 text-[14px] font-bold">
            <BookOpen size={16} className="text-accent" /> 오늘 분량
          </p>
          {todayTasks.length > 0 ? (
            <ul className="space-y-1.5">
              {todayTasks.map((t) => (
                <li key={t.id} className="flex items-center gap-2 text-[14px]">
                  <span className={`num min-w-0 flex-1 truncate ${t.done ? "text-faint line-through" : "font-semibold"}`}>
                    {planText(planOf(wb, t, data.tasks), t.wb_mode, wb)}
                  </span>
                  <Achieved wb={wb} t={t} />
                  {t.wb_mode === "review" ? (
                    t.done ? (
                      <span className="shrink-0 text-[12px] text-faint">끝냄</span>
                    ) : (
                      <button onClick={() => setFixing(t)} className="shrink-0 rounded-lg bg-accent px-2.5 py-1 text-[12px] font-bold text-bg">
                        오답 정리
                      </button>
                    )
                  ) : !t.done ? (
                    <button onClick={() => onGrade(t)} className="shrink-0 rounded-lg bg-accent px-2.5 py-1 text-[12px] font-bold text-bg">
                      끝내기
                    </button>
                  ) : !t.wb_graded ? (
                    <button onClick={() => onGrade(t)} className="shrink-0 rounded-lg bg-warn-soft px-2.5 py-1 text-[12px] font-bold text-warn">
                      채점
                    </button>
                  ) : (
                    <span className="shrink-0 text-[12px] text-faint">채점함</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-faint">오늘 플래너에 이 문제집이 없어요. 플래너 없이 풀었으면 위의 「푼 만큼 기록」으로 남기면 돼요.</p>
          )}
          {!wb.archived && pct < 100 && (
            <div className="mt-3 border-t border-line pt-3">
              {add ? (
                <div className="space-y-2">
                  <WbPicker workbooks={[wb]} value={add} onChange={(v) => setAdd(v)} />
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await addWbTask(todayYmd, wb, add.mode, add.amount);
                        setAdd(null);
                      })
                    }
                    className="h-10 w-full rounded-xl bg-accent text-[14px] font-bold text-bg disabled:opacity-40"
                  >
                    오늘 플래너에 추가
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={() => setAdd({ workbookId: wb.id, mode: "problems", amount: 10 })}
                    className="h-9 flex-1 rounded-xl border border-line text-[13px] font-semibold text-muted"
                  >
                    + 오늘 분량 추가
                  </button>
                  <Link
                    href="/planner/routines"
                    className="flex h-9 flex-1 items-center justify-center rounded-xl border border-line text-[13px] font-semibold text-muted"
                  >
                    루틴에 달기
                  </Link>
                </div>
              )}
            </div>
          )}
        </Card>

        {/* 복습 */}
        <Card>
          <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <p className="text-[14px] font-bold">복습 단계</p>
            {items.length > 0 && (
              <span className="ml-auto flex items-center gap-3">
                <button onClick={() => setFixing("open")} className="flex items-center gap-1 text-[12px] font-semibold text-accent">
                  <ListChecks size={14} /> 오답 정리
                </button>
                <Link href={`/workbooks/analysis?b=${wb.id}`} className="flex items-center gap-1 text-[12px] font-semibold text-accent">
                  <BarChart3 size={14} /> 오답 분석
                </Link>
              </span>
            )}
            <p className="w-full text-[12px] text-muted">
              복습 중 {active.length} · 졸업 {graduated}
              {suspended ? ` · 뺀 것 ${suspended}` : ""}
            </p>
          </div>
          {items.length === 0 ? (
            <p className="text-[12px] leading-relaxed text-faint">채점할 때 △·×를 표시한 문제가 여기 쌓이고, {intervalsText(iv)} 뒤에 다시 나와요.</p>
          ) : (
            <>
              <div className="flex h-28 items-end gap-2">
                {[...steps.map((n, s) => ({ n, label: s === L ? "장기" : stepName(s) })), { n: graduated, label: "졸업" }].map((b, i, arr) => (
                  <div key={i} className="flex flex-1 flex-col items-center gap-1">
                    <span className="num text-[12px] font-semibold">{b.n}</span>
                    <div
                      className={`w-full rounded-t-md ${i === arr.length - 1 ? "bg-live" : ""}`}
                      style={{
                        height: `${Math.max(3, (b.n / maxStep) * 72)}px`,
                        background: i === arr.length - 1 ? undefined : SUBJECT_COLOR[wb.subject],
                        opacity: i === arr.length - 1 ? 1 : 0.45 + (i / Math.max(1, arr.length - 2)) * 0.55,
                      }}
                    />
                    <span className="text-[11px] text-muted">{b.label}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted">
                {wrongRate !== null && <span>채점한 문제 중 복습으로 간 비율 {wrongRate}%</span>}
                {causeCount.map((c) => (
                  <span key={c.key}>
                    {c.label} {c.n}
                  </span>
                ))}
              </div>
            </>
          )}
        </Card>

        {/* 오답 목록 */}
        {items.length > 0 && (
          <Card>
            <p className="mb-2 text-[14px] font-bold">복습 문제</p>
            <ul className="divide-y divide-line">
              {shown.map((i) => (
                <ItemRow key={i.id} item={i} wb={wb} today={today} iv={iv} busy={busy} onState={(st) => run(() => setItemState(i.id, st))} />
              ))}
            </ul>
            {(items.length > shown.length || showAll) && (
              <button onClick={() => setShowAll(!showAll)} className="mt-2 w-full py-1 text-[12px] font-semibold text-muted">
                {showAll ? "접기" : `졸업한 문제까지 전부 보기 (${items.length})`}
              </button>
            )}
          </Card>
        )}

        {/* 푼 기록 */}
        {tasks.length > 0 && (
          <Card>
            <p className="mb-2 text-[14px] font-bold">푼 기록</p>
            <ul className="divide-y divide-line">
              {[...tasks]
                .filter((t) => t.done && t.wb_mode !== "review")
                .reverse()
                .slice(0, 30)
                .map((t) => (
                  <li key={t.id} className="flex items-center gap-2 py-2 text-[13px]">
                    <span className="w-16 shrink-0 text-muted">{mdOf(ymdToDay(t.task_date))}</span>
                    <span className="num min-w-0 flex-1 truncate">
                      {planText(planOf(wb, t, data.tasks), t.wb_mode, wb)}
                      {wb.round > 1 && <span className="ml-1.5 text-[11px] text-faint">{t.wb_round ?? 1}회독</span>}
                      {t.wb_direct && <span className="ml-1.5 text-[11px] text-faint">바로 기록</span>}
                    </span>
                    <Achieved wb={wb} t={t} />
                    {t.wb_graded ? (
                      <span className="shrink-0 text-[12px] text-faint">채점함</span>
                    ) : today - ymdToDay(t.task_date) <= 7 ? (
                      <button onClick={() => onGrade(t)} className="shrink-0 rounded-lg bg-warn-soft px-2 py-0.5 text-[12px] font-bold text-warn">
                        채점
                      </button>
                    ) : (
                      <span className="shrink-0 text-[12px] text-faint">채점 안 함</span>
                    )}
                  </li>
                ))}
            </ul>
          </Card>
        )}

        {error && <ErrorText>{error}</ErrorText>}

        <div className="grid grid-cols-2 gap-2">
          <button
            disabled={busy}
            onClick={() => run(() => setWorkbookArchived(wb.id, !wb.archived))}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line text-[13px] font-semibold text-muted"
          >
            {wb.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
            {wb.archived ? "다시 꺼내기" : "보관함으로"}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              confirmDel
                ? run(async () => {
                    await deleteWorkbook(wb.id);
                    onBack();
                  })
                : setConfirmDel(true)
            }
            className={`flex h-11 items-center justify-center gap-1.5 rounded-xl border text-[13px] font-semibold ${confirmDel ? "border-danger bg-danger-soft text-danger" : "border-line text-muted"}`}
          >
            <Trash2 size={16} />
            {confirmDel ? "정말 지우기" : "지우기"}
          </button>
        </div>
        {confirmDel && <p className="text-center text-[12px] text-danger">복습 문제·풀이 기록도 모두 지워져요. 플래너 과제와 공부 시간은 남아요.</p>}
        <p className="text-center text-[11px] text-faint">보관함으로 옮기면 그 문제집의 복습이 쉬어요.</p>
        {!wb.archived && pct < 100 && !confirmRound && wb.round < 20 && (
          <button onClick={() => { setConfirmRound(true); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="mx-auto block text-[12px] font-semibold text-muted underline underline-offset-2">
            다 못 풀었지만 {wb.round + 1}회독으로 넘어가기
          </button>
        )}
      </div>
      {fixing && (
        <WrongSheet
          wb={wb}
          due={dueItemsOf(wb.id, data.items, todayYmd).length}
          taskDone={fixing === "open" ? undefined : fixing.done}
          onClose={() => setFixing(null)}
          onComplete={
            fixing === "open"
              ? undefined
              : () => {
                  const id = fixing.id;
                  setFixing(null);
                  updateTask(id, { done: true }).then(notifyWorkbooks, (e) => setError(koreanError(e)));
                }
          }
        />
      )}
    </>
  );
}

/** 목표 대비 — 덜 풀었으면 "20/30문제"를 주황으로 */
function Achieved({ wb, t }: { wb: Workbook; t: WbTask }) {
  const a = achievedText(achieved(wb, t));
  if (!a) return null;
  return <span className={`num shrink-0 text-[12px] font-semibold ${a.short ? "text-warn" : "text-faint"}`}>{a.text}</span>;
}

function countIn(wb: Workbook, t: WbTask): number {
  let n = 0;
  for (const u of wb.units) {
    const a = Math.max(u.problem_from, t.wb_from ?? 0);
    const b = Math.min(u.problem_to, t.wb_to ?? -1);
    if (b >= a) n += b - a + 1;
  }
  return n;
}

function ItemRow({
  item,
  wb,
  today,
  iv,
  busy,
  onState,
}: {
  item: ReviewItem;
  wb: Workbook;
  today: number;
  iv: number[];
  busy: boolean;
  onState: (s: ReviewItem["state"]) => void;
}) {
  const due = ymdToDay(item.due);
  const unit = wb.units.find((u) => u.id === item.unit_id) ?? unitOf(wb, item.number);
  const cause = CAUSES.find((c) => c.key === item.cause)?.label;
  return (
    <li className={`flex items-center gap-2 py-2 ${item.state !== "active" ? "opacity-55" : ""}`}>
      <span className={`num w-14 shrink-0 text-[14px] font-bold ${item.first_result === "x" ? "text-danger" : "text-warn"}`}>
        {numLabel(wb, item.number)} {item.first_result ? RESULT_MARK[item.first_result] : ""}
      </span>
      <div className="min-w-0 flex-1 text-[12px] text-muted">
        <p className="truncate">
          {unit?.name ?? ""}
          {cause ? ` · ${cause}` : ""}
        </p>
        <p className="num">
          {item.state === "graduated"
            ? "졸업"
            : item.state === "suspended"
              ? "잠시 뺌"
              : `${baseInterval(item.step, iv)}일 단계 · ${due <= today ? (due < today ? `${today - due}일 밀림` : "오늘") : `${mdOf(due)}`}`}
          {item.lapses >= 3 && <span className="ml-1 font-semibold text-danger">개념부터 다시</span>}
        </p>
      </div>
      {item.state !== "graduated" && (
        <button
          disabled={busy}
          aria-label={item.state === "suspended" ? `${numLabel(wb, item.number)} 다시 넣기` : `${numLabel(wb, item.number)} 잠시 빼기`}
          onClick={() => onState(item.state === "suspended" ? "active" : "suspended")}
          className="grid size-8 shrink-0 place-items-center rounded-lg text-faint active:bg-surface-2"
        >
          {item.state === "suspended" ? <Play size={15} /> : <Pause size={15} />}
        </button>
      )}
    </li>
  );
}
