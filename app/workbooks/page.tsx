"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BarChart3, BookOpen, ChevronDown, ChevronRight, PenLine, Plus, Settings2 } from "lucide-react";
import { AppLoader } from "@/components/BrandLoader";
import { Card, ErrorText, SubHeader } from "@/components/ui";
import GradeSheet from "@/components/workbooks/GradeSheet";
import WorkbookDetail from "@/components/workbooks/WorkbookDetail";
import WorkbookForm from "@/components/workbooks/WorkbookForm";
import { dayToYmd, mdOf, ymdToDay } from "@/lib/lectures";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { useReview } from "@/lib/useReview";
import { bookProgress, planOf, planText, type WbTask, type Workbook } from "@/lib/workbooks";

type View = { kind: "list" } | { kind: "book"; id: string } | { kind: "new" } | { kind: "edit"; id: string };

function readView(): View {
  const q = new URLSearchParams(window.location.search);
  if (q.get("new")) return { kind: "new" };
  if (q.get("edit")) return { kind: "edit", id: q.get("edit")! };
  if (q.get("b")) return { kind: "book", id: q.get("b")! };
  return { kind: "list" };
}
const viewUrl = (v: View) => (v.kind === "list" ? window.location.pathname : v.kind === "new" ? "?new=1" : v.kind === "edit" ? `?edit=${v.id}` : `?b=${v.id}`);

/**
 * 문제집 (2026-12-10, supabase/parts/13-workbooks.sql) — 문제집을 등록하고 데일리 루틴에 달면 "하루 N문제/N쪽"이
 * 이어서 풀기로 플래너에 들어간다. 다 풀고 채점하면 △·×가 복습 사다리(기본 1·7·21일 …, 복습 설정에서 바꿈)에 올라 /review에 나온다.
 */
export default function WorkbooksPage() {
  const rv = useReview();
  const [view, setView] = useState<View>({ kind: "list" });
  const depth = useRef(0);
  const [grading, setGrading] = useState<WbTask | null>(null);
  // 플래너 없이 푼 만큼 바로 기록 (2026-12-21)
  const [recording, setRecording] = useState<Workbook | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    const sync = () => setView(readView());
    const id = setTimeout(sync, 0);
    window.addEventListener("popstate", sync);
    return () => {
      clearTimeout(id);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  const go = useCallback((v: View, replace = false) => {
    if (replace) window.history.replaceState(null, "", viewUrl(v));
    else {
      window.history.pushState(null, "", viewUrl(v));
      depth.current++;
    }
    setView(v);
    window.scrollTo(0, 0);
  }, []);
  const back = useCallback(() => {
    if (depth.current > 0) {
      depth.current--;
      window.history.back();
    } else {
      window.history.replaceState(null, "", window.location.pathname);
      setView({ kind: "list" });
    }
  }, []);

  const d = rv.data;
  if (!d) {
    return (
      <>
        <SubHeader title="문제집" back="/planner" />
        {rv.error ? (
          <div className="px-5">
            <ErrorText>{rv.error}</ErrorText>
          </div>
        ) : (
          <AppLoader label="문제집 불러오는 중…" />
        )}
      </>
    );
  }

  const sheet = grading && d.wbs.get(grading.workbook_id) && (
    <GradeSheet
      task={grading}
      wb={d.wbs.get(grading.workbook_id)!}
      tasks={d.tasks}
      items={d.items}
      today={d.today}
      exam={d.exam}
      intervals={d.settings.intervals}
      onClose={() => setGrading(null)}
      onDone={() => setGrading(null)}
    />
  );
  const recordSheet = recording && (
    <GradeSheet
      free
      task={{ id: "", title: recording.title, done: false, workbook_id: recording.id, wb_mode: "problems", wb_amount: 1, wb_from: null, wb_to: null, wb_page_from: null, wb_page_to: null }}
      wb={d.wbs.get(recording.id) ?? recording}
      tasks={d.tasks}
      items={d.items}
      today={d.today}
      exam={d.exam}
      intervals={d.settings.intervals}
      onClose={() => setRecording(null)}
      onDone={() => setRecording(null)}
    />
  );

  if (view.kind === "new" || view.kind === "edit") {
    const wb = view.kind === "edit" ? (d.wbs.get(view.id) ?? null) : null;
    return (
      <>
        <header className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 bg-bg/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-lg">
          <button type="button" onClick={back} aria-label="뒤로" className="grid size-10 place-items-center rounded-full text-muted active:bg-surface-2">
            <ArrowLeft size={22} />
          </button>
          <h1 className="text-[17px] font-semibold">{wb ? "문제집 고치기" : "문제집 등록"}</h1>
        </header>
        <div className="px-5 pb-10 pt-2">
          {rv.missing ? (
            <Missing />
          ) : (
            <WorkbookForm
              key={wb?.id ?? "new"}
              wb={wb}
              hasRecords={!!wb && (d.tasks.some((t) => t.workbook_id === wb.id && t.done && t.wb_mode !== "review") || d.items.some((i) => i.workbook_id === wb.id))}
              onCancel={back} onDone={(id) => (wb ? back() : go({ kind: "book", id }, true))} />
          )}
        </div>
      </>
    );
  }

  if (view.kind === "book") {
    const wb = d.wbs.get(view.id);
    if (wb) {
      return (
        <>
          <WorkbookDetail wb={wb} data={d} onBack={back} onEdit={() => go({ kind: "edit", id: wb.id })} onGrade={setGrading} onRecord={() => setRecording(wb)} />
          {sheet}
          {recordSheet}
        </>
      );
    }
  }

  const q = d.queue;
  const active = d.workbooks.filter((w) => !w.archived);
  const archived = d.workbooks.filter((w) => w.archived);
  const todayYmd = dayToYmd(d.today);

  return (
    <>
      <SubHeader
        title="문제집"
        back="/planner"
        right={
          <button onClick={() => go({ kind: "new" })} className="mr-2 flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-[13px] font-bold text-bg">
            <Plus size={15} /> 등록
          </button>
        }
      />
      <div className="space-y-4 px-5 pb-10 pt-1">
        {rv.missing ? (
          <Missing />
        ) : (
          <>
            {/* 오늘의 복습 */}
            <Link href="/review" className="block">
              <Card className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-muted">오늘의 복습</p>
                  <p className="num mt-0.5 text-[24px] font-bold leading-tight">
                    {q.count}문제 <span className="text-[14px] font-semibold text-muted">· 약 {Math.max(q.count ? 1 : 0, Math.round(q.estSec / 60))}분</span>
                  </p>
                  <p className="mt-1 truncate text-[12px] text-muted">
                    {q.count === 0
                      ? "오늘 다시 풀 문제가 없어요"
                      : q.bySubject.map((g) => `${g.subject} ${g.items.length}`).join(" · ")}
                    {q.overflow > 0 ? ` · 내일로 ${q.overflow}` : ""}
                  </p>
                  {d.exam && (
                    <p className="mt-0.5 text-[12px] text-faint">
                      목표 {d.exam.name} D-{d.exam.day - d.today}
                      {q.lastCheck ? " · 마지막 점검 중" : ""}
                    </p>
                  )}
                </div>
                <ChevronRight size={20} className="shrink-0 text-faint" />
              </Card>
            </Link>

            {/* 채점할 분량 */}
            {d.ungraded.length > 0 && (
              <Card>
                <p className="mb-1 text-[14px] font-bold">채점할 분량</p>
                <p className="mb-2 text-[12px] text-muted">채점해야 틀린 문제가 복습으로 들어가요. 7일이 지나면 목록에서 빠져요.</p>
                <ul className="divide-y divide-line">
                  {d.ungraded.map((t) => {
                    const wb = d.wbs.get(t.workbook_id)!;
                    return (
                      <li key={t.id} className="flex items-center gap-2 py-2 text-[13px]">
                        <span className="size-1.5 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[wb.subject] }} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{wb.title}</p>
                          <p className="num truncate text-[12px] text-muted">
                            {t.task_date === todayYmd ? "오늘" : mdOf(ymdToDay(t.task_date))} · {planText(planOf(wb, t, d.tasks), t.wb_mode, wb)}
                          </p>
                        </div>
                        <button onClick={() => setGrading(t)} className="shrink-0 rounded-lg bg-warn-soft px-2.5 py-1 text-[12px] font-bold text-warn">
                          채점
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}

            {/* 문제집 목록 */}
            {active.length === 0 ? (
              <Card className="text-center">
                <BookOpen size={28} className="mx-auto text-faint" />
                <p className="mt-2 text-[14px] font-semibold">아직 등록한 문제집이 없어요</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">
                  문제집을 등록하고 데일리 루틴에 달면 「하루 10문제」처럼 날마다 이어서 풀 분량이 플래너에 들어가요. 다 풀고 채점하면 틀린 문제를 정해 둔 주기(기본 1일·7일·21일)로 다시 풀게 해 줘요.
                </p>
                <button onClick={() => go({ kind: "new" })} className="mt-3 h-11 w-full rounded-xl bg-accent text-[14px] font-bold text-bg">
                  문제집 등록
                </button>
              </Card>
            ) : (
              <ul className="space-y-2.5">
                {active.map((wb) => {
                  const { pct, text: progText } = bookProgress(wb, d.tasks);
                  const its = d.items.filter((i) => i.workbook_id === wb.id);
                  const live = its.filter((i) => i.state === "active").length;
                  const grad = its.filter((i) => i.state === "graduated").length;
                  const todayT = d.tasks.find((t) => t.workbook_id === wb.id && t.task_date === todayYmd && !t.wb_direct && t.wb_mode !== "review");
                  return (
                    <li key={wb.id} className="relative">
                      <button onClick={() => go({ kind: "book", id: wb.id })} className="w-full rounded-2xl border border-line bg-surface px-4 pb-3 pt-3 text-left">
                        <div className="flex items-center gap-2">
                          <span className="size-2 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[wb.subject] }} />
                          <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{wb.title}</p>
                          {wb.round > 1 && <span className="shrink-0 rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">{wb.round}회독</span>}
                          <span className="num shrink-0 text-[13px] font-bold">{pct}%</span>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: SUBJECT_COLOR[wb.subject] }} />
                        </div>
                        <p className="num mt-1.5 flex flex-wrap gap-x-2 text-[12px] text-muted">
                          <span>{progText}</span>
                          {(live > 0 || grad > 0) && (
                            <span>
                              · 복습 {live}
                              {grad ? ` · 졸업 ${grad}` : ""}
                            </span>
                          )}
                          {todayT && <span className="text-accent">· 오늘 {planText(planOf(wb, todayT, d.tasks), todayT.wb_mode, wb)}</span>}
                        </p>
                        {pct < 100 && <span className="block h-8" aria-hidden />}
                      </button>
                      {pct < 100 && (
                        <button
                          onClick={() => setRecording(wb)}
                          aria-label={`${wb.title} 푼 만큼 기록`}
                          className="absolute bottom-3 right-4 flex h-8 items-center gap-1 rounded-lg bg-accent-soft px-2.5 text-[12px] font-bold text-accent"
                        >
                          <PenLine size={13} /> 푼 만큼 기록
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {archived.length > 0 && (
              <div>
                <button onClick={() => setShowArchived(!showArchived)} className="flex items-center gap-1 text-[13px] font-semibold text-muted">
                  보관함 {archived.length} <ChevronDown size={15} className={showArchived ? "rotate-180" : ""} />
                </button>
                {showArchived && (
                  <ul className="mt-2 space-y-1.5">
                    {archived.map((wb) => (
                      <li key={wb.id}>
                        <button onClick={() => go({ kind: "book", id: wb.id })} className="flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2 text-left text-[14px] text-muted">
                          <span className="size-1.5 rounded-full" style={{ background: SUBJECT_COLOR[wb.subject] }} />
                          <span className="truncate">{wb.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {d.items.length > 0 && (
              <Link href="/workbooks/analysis" className="block">
                <Card className="flex items-center gap-3">
                  <BarChart3 size={22} className="shrink-0 text-accent" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-bold">오답 분석</p>
                    <p className="truncate text-[12px] text-muted">어느 단원·어떤 이유로 많이 틀리는지, 회독마다 정답률 변화</p>
                  </div>
                  <ChevronRight size={20} className="shrink-0 text-faint" />
                </Card>
              </Link>
            )}

            <Link href="/review/settings" className="flex items-center justify-center gap-1.5 py-2 text-[13px] font-semibold text-muted">
              <Settings2 size={15} /> 복습 설정 (하루 시간·알림·목표 시험)
            </Link>
          </>
        )}
      </div>
      {sheet}
      {recordSheet}
    </>
  );
}

function Missing() {
  return (
    <Card>
      <p className="text-[14px] font-semibold">문제집은 아직 준비 중이에요</p>
      <p className="mt-1 text-[12px] text-muted">데이터베이스 업데이트(13-workbooks)가 필요해요.</p>
    </Card>
  );
}
