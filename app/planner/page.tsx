"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { BookOpen, Check, ChevronLeft, ChevronRight, MonitorPlay, PenLine, Play, Square, X } from "lucide-react";
import GradeSheet from "@/components/workbooks/GradeSheet";
import WrongSheet from "@/components/workbooks/WrongSheet";
import { useReview } from "@/lib/useReview";
import { achieved, achievedText, amountText, todoItemsOf, notifyWorkbooks, planOf, planText, useActiveWorkbooks, type WbTask, type Workbook } from "@/lib/workbooks";
import WbPicker, { type WbChoice } from "@/components/workbooks/WbPicker";
import { ThemeIcon } from "@/lib/themeIcons";
import { useAuth } from "@/components/AuthProvider";
import SubjectPicker, { type SubjectChoice } from "@/components/SubjectPicker";
import { useStudy } from "@/components/StudyProvider";
import { SubHeader } from "@/components/ui";
import { daysUntil, ddayLabel, kstToday } from "@/lib/dday";
import { WEEKDAYS, fromYmd, hm } from "@/lib/format";
import { TIMETABLE_HOURS, addDays, secondsByTask, timetableFills, totalSeconds, type CellFill, type Task, type TaskPatch } from "@/lib/planner";
import { SUBJECTS, SUBJECT_COLOR, subjectLabel, type Track } from "@/lib/subjects";
import { useDdays } from "@/lib/useDdays";
import { usePlanner, type PlannerState } from "@/lib/usePlanner";
import { dayToYmd, useActiveCourses, type Course } from "@/lib/lectures";

/**
 * 플래너 — 종이 플래너(YEAR/MONTH/DAY · D-DAY · COMMENT · TOTAL TIME · TASKS · TIMETABLE · MEMO) 그대로.
 * TASKS에 적은 과제로 타이머를 켜면 그 과목 공부 시간이 되고, TIMETABLE은 공부 기록으로 저절로 칠해진다.
 */
export default function PlannerPage() {
  const study = useStudy();
  const ddays = useDdays();
  const [today, setToday] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const p = usePlanner(date);

  // 날짜·현재 시각은 브라우저에서만 정한다
  useEffect(() => {
    const t = kstToday();
    const id = setTimeout(() => {
      setToday(t);
      setDate(t);
      setNow(Date.now());
    }, 0);
    return () => clearTimeout(id);
  }, []);
  // 공부 중이면 과제 시간·TOTAL TIME이 흐르게
  useEffect(() => {
    if (!study.running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [study.running]);

  const sessions = useMemo(() => {
    // 저장된 기록 + 지금 진행 중인 세션 (목록을 다시 받기 전에도 바로 보이게)
    const r = study.running;
    return r && !p.sessions.some((s) => s.id === r.id) ? [...p.sessions, r] : p.sessions;
  }, [p.sessions, study.running]);
  const total = totalSeconds(sessions, p.dayStart, now);
  const byTask = secondsByTask(sessions, p.dayStart, now);
  const cells = useMemo(() => timetableFills(sessions, p.dayStart, now), [sessions, p.dayStart, now]);
  const nextDday = ddays.items.find((i) => i.kind === "exam" || daysUntil(i.date, ddays.today) >= 0);

  if (!date || !today) return <SubHeader title="플래너" />;
  const d = fromYmd(date);
  const isToday = date === today;

  return (
    <>
      <SubHeader title="플래너" right={
          <div className="mr-2 flex gap-1.5">
            <Link href="/workbooks" className="flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-semibold text-muted">
              <BookOpen size={14} /> 문제집
            </Link>
            <Link href="/planner/routines" className="flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-semibold text-muted">
              <ThemeIcon slot="routine" size={14} /> 루틴
            </Link>
          </div>
        } />

      <div className="px-4 pb-6">
        {/* YEAR / MONTH / DAY · D-DAY */}
        <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-3">
          <Field label="YEAR / MONTH / DAY">
            <div className="flex items-center gap-1">
              <button aria-label="전날" onClick={() => setDate(addDays(date, -1))} className="-ml-1 grid size-7 place-items-center rounded-full text-muted active:bg-surface-2">
                <ChevronLeft size={18} />
              </button>
              <span className="num text-[16px] font-semibold">
                {d.getFullYear()} / {String(d.getMonth() + 1).padStart(2, "0")} / {String(d.getDate()).padStart(2, "0")}
                <span className="ml-1 text-muted">({WEEKDAYS[d.getDay()]})</span>
              </span>
              <button aria-label="다음 날" onClick={() => setDate(addDays(date, 1))} className="grid size-7 place-items-center rounded-full text-muted active:bg-surface-2">
                <ChevronRight size={18} />
              </button>
              {!isToday && (
                <button onClick={() => setDate(today)} className="ml-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                  오늘
                </button>
              )}
            </div>
          </Field>
          <Field label="D-DAY">
            <Link href="/dday" className="block max-w-[120px] truncate text-right text-[14px]">
              {nextDday ? (
                <>
                  <span className="num font-bold text-accent">{ddayLabel(Math.max(0, daysUntil(nextDday.date, ddays.today)))}</span>{" "}
                  <span className="text-muted">{nextDday.title}</span>
                </>
              ) : (
                <span className="text-faint">–</span>
              )}
            </Link>
          </Field>

          {/* COMMENT · TOTAL TIME */}
          <Field label="COMMENT">
            <CommentInput key={`${date}:${p.ready}`} value={p.day.comment} disabled={p.unavailable} onSave={(comment) => p.saveDay({ comment })} />
          </Field>
          <Field label="TOTAL TIME">
            <p className="num text-right text-[20px] font-bold">{hm(total)}</p>
          </Field>
        </div>

        {p.unavailable && (
          <p className="mt-4 rounded-xl bg-warn-soft px-3 py-2.5 text-[13px] text-warn">과제·루틴 저장은 아직 준비 중이에요. TIMETABLE과 TOTAL TIME은 지금도 공부 기록으로 채워져요.</p>
        )}
        {p.error && <p className="mt-4 rounded-xl bg-danger-soft px-3 py-2.5 text-[13px] text-danger">{p.error}</p>}

        {/* TASKS + MEMO | TIMETABLE */}
        <div className="mt-5 grid grid-cols-[1fr_112px] gap-2.5 min-[380px]:grid-cols-[1fr_128px] min-[380px]:gap-3">
          <div className="min-w-0">
            <Label>TASKS</Label>
            <TaskList p={p} byTask={byTask} isToday={isToday} />
            <div className="mt-5">
              <Label>MEMO</Label>
              <MemoInput key={`${date}:${p.ready}`} value={p.day.memo} disabled={p.unavailable} onSave={(memo) => p.saveDay({ memo })} />
            </div>
          </div>
          <div>
            <Label>TIMETABLE</Label>
            <Timetable cells={cells} />
            <Link href="/timer/manual" className="mt-2 flex items-center justify-center gap-1 rounded-lg border border-dashed border-line py-1.5 text-[11px] font-semibold text-muted active:bg-surface-2">
              <PenLine size={12} /> 시간 직접 입력
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="planner-label mb-1.5 border-b border-line pb-1 text-[10px] font-semibold tracking-[0.12em] text-faint">{children}</p>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="planner-label text-[10px] font-semibold tracking-[0.12em] text-faint">{label}</p>
      <div className="mt-1 border-b border-line pb-1.5">{children}</div>
    </div>
  );
}

function CommentInput({ value, disabled, onSave }: { value: string; disabled: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(value); // 날짜가 바뀌거나 불러오면 key로 새로 그려서 처음 값을 맞춘다
  return (
    <input
      value={v}
      disabled={disabled}
      maxLength={100}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      placeholder="오늘의 한마디"
      className="w-full bg-transparent text-[14px] outline-none placeholder:text-faint disabled:opacity-50"
    />
  );
}

function MemoInput({ value, disabled, onSave }: { value: string; disabled: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(value); // 날짜가 바뀌거나 불러오면 key로 새로 그려서 처음 값을 맞춘다
  return (
    <textarea
      value={v}
      disabled={disabled}
      maxLength={1000}
      rows={4}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v)}
      placeholder="메모"
      className="memo-paper w-full resize-none bg-[repeating-linear-gradient(transparent,transparent_27px,var(--line)_27px,var(--line)_28px)] bg-transparent text-[14px] leading-[28px] outline-none placeholder:text-faint disabled:opacity-50"
    />
  );
}

// ───────────────────────── TASKS ─────────────────────────

function TaskList({ p, byTask, isToday }: { p: PlannerState; byTask: Map<string, number>; isToday: boolean }) {
  const study = useStudy();
  const auth = useAuth();
  const track = auth.status === "ready" ? auth.profile.track ?? null : null;
  const grade = auth.status === "ready" ? auth.profile.grade : null;
  const [draft, setDraft] = useState("");
  // 과목·세부 항목·인강은 학생이 직접 고른다 (자동으로 정하지 않음)
  const [choice, setChoice] = useState<SubjectChoice>({ subject: null, detail: null, lecture: false, courseId: null });
  const [editing, setEditing] = useState<Task | null>(null);
  const [needSubject, setNeedSubject] = useState(false);
  const courses = useActiveCourses(); // 인강 커리 (인강 탭) — 과제에 달면 그 시간이 커리 인강 시간이 된다
  const courseTitle = (id: string | null | undefined) => courses.find((c) => c.id === id)?.title ?? null;
  // 문제집 (2026-12-21, 사용자: "과제 적기에서 문제집이 없어, 인강은 있는데") — 고르면 하루 분량(문제·쪽)과 과목이 문제집 것으로
  const workbooks = useActiveWorkbooks();
  const [wbChoice, setWbChoice] = useState<WbChoice | null>(null);
  const [open, setOpen] = useState(false);
  const chosenWb = wbChoice ? workbooks.find((w) => w.id === wbChoice.workbookId) ?? null : null;
  // 문제집 과제 (13-workbooks.sql) — 오늘 분량 범위를 보여 주고, 끝내면 채점 화면
  const hasWb = p.tasks.some((t) => t.workbook_id);
  const rv = useReview();
  const [grading, setGrading] = useState<Task | null>(null);
  const [fixing, setFixing] = useState<Task | null>(null);
  const asWb = (t: Task): WbTask => ({
    id: t.id,
    task_date: t.task_date,
    title: t.title,
    done: t.done,
    workbook_id: t.workbook_id!,
    wb_mode: t.wb_mode ?? "problems",
    wb_amount: t.wb_amount ?? 10,
    wb_from: t.wb_from ?? null,
    wb_to: t.wb_to ?? null,
    wb_page_to: t.wb_page_to ?? null,
    wb_page_from: t.wb_page_from ?? null,
    wb_graded: !!t.wb_graded,
  });
  const wbLine = (t: Task) => {
    const wb = t.workbook_id ? rv.data?.wbs.get(t.workbook_id) : null;
    if (!wb || !rv.data) return null;
    if (t.wb_mode === "review") {
      // 오답 복습 과제 (2026-12-23) — 오늘 다시 풀 날이 된 그 문제집 문제 수
      const ymd = dayToYmd(rv.data.today);
      // 오늘 다시 풀어 맞힌 문제 수 (오답 시트에서 누른 만큼)
      const did = t.task_date === ymd ? new Set(rv.data.attempts.filter((a) => a.workbook_id === wb.id && a.kind === "review" && a.result === "o" && a.day === ymd).map((a) => a.number)).size : 0;
      if (t.done) return did ? `오늘 ${did}문제 오답함` : "오답 정리 끝";
      const todo = todoItemsOf(wb.id, rv.data.items, ymd);
      const w = todo.filter((i) => i.step === 0).length;
      const r = todo.length - w;
      if (!todo.length) return did ? `오늘 ${did}문제 오답함` : "눌러서 틀린 문제 보기";
      return [w ? `오답 ${w}문제` : null, r ? `회독 ${r}문제` : null, did ? `오늘 ${did}문제 함` : null].filter(Boolean).join(" · ");
    }
    const text = planText(planOf(wb, asWb(t), rv.data.tasks), t.wb_mode ?? "problems", wb);
    const a = achievedText(achieved(wb, asWb(t)));
    return a ? `${text} · ${a.text}` : text;
  };
  /** 과제를 누르면 — 오답 과제는 바로 틀린 문제 목록 (2026-12-23 사용자: "과제 칸에서 문제들이 딱 뜨고 오답한 만큼 눌러서 체크"), 나머지는 편집 */
  function openTask(t: Task) {
    setNeedSubject(false);
    const waiting = !rv.data && !rv.missing;
    if (t.wb_mode === "review" && t.workbook_id && (waiting || rv.data?.wbs.has(t.workbook_id))) setFixing(t);
    else setEditing(t);
  }
  function check(t: Task) {
    const wb = t.workbook_id ? rv.data?.wbs.get(t.workbook_id) : null;
    if (t.wb_mode === "review") {
      // 오답 정리 시트 (2026-12-23): 푼 날별 틀린 문제 → 고친 것 표시, 복습할 날이 된 문제는 카드로. 끝낸 과제는 체크만 풀기
      if (!t.done && wb) return setFixing(t);
      p.update(t.id, { done: !t.done });
      return;
    }
    if (!t.done && wb) return setGrading(t);
    if (t.done && t.workbook_id) {
      // 채점한 과제는 범위를 남기고(복습은 그대로), 안 한 과제는 범위도 지운다
      p.update(t.id, t.wb_graded ? { done: false } : { done: false, wb_from: null, wb_to: null, wb_page_from: null, wb_page_to: null }).then(notifyWorkbooks);
      return;
    }
    p.update(t.id, { done: !t.done });
  }

  async function submit() {
    const title = draft.trim() || (chosenWb ? (wbChoice?.mode === "review" ? `${chosenWb.title.slice(0, 52)} 오답` : chosenWb.title.slice(0, 60)) : "");
    if (!title) return;
    const extra = chosenWb && wbChoice
      ? { wb: { workbookId: chosenWb.id, subject: chosenWb.subject, detail: chosenWb.detail, mode: wbChoice.mode, amount: wbChoice.amount } }
      : { detail: choice.detail, lecture: choice.lecture, courseId: choice.courseId ?? null };
    if (await p.add(title, chosenWb ? chosenWb.subject : choice.subject, extra)) {
      setDraft("");
      setChoice({ subject: null, detail: null, lecture: false, courseId: null });
      setWbChoice(null);
      setOpen(false);
      if (chosenWb) notifyWorkbooks(); // 오늘 범위 계산(useReview)이 새 과제를 보게
    }
  }

  function toggleTimer(t: Task) {
    if (study.running?.task_id === t.id) return study.stop();
    if (!t.subject) {
      setNeedSubject(true);
      setEditing(t);
      return;
    }
    study.start(t.subject, { taskId: t.id, detail: t.detail, lecture: t.lecture });
  }

  return (
    <>
      <ul>
        {p.tasks.map((t) => {
          const running = study.running?.task_id === t.id;
          const sec = byTask.get(t.id) ?? 0;
          return (
            <li key={t.id} className={`flex items-center gap-2 border-b border-line py-2 ${running ? "bg-live-soft" : ""}`}>
              <button
                aria-label={t.done ? `${t.title} 완료 취소` : `${t.title} 완료`}
                onClick={() => check(t)}
                data-done={t.done || undefined}
                className={`task-check grid size-5 shrink-0 place-items-center rounded border ${t.done ? "border-accent bg-accent text-bg" : "border-dashed border-faint"}`}
              >
                {t.done && <Check size={14} strokeWidth={3} />}
              </button>
              <button onClick={() => openTask(t)} className="min-w-0 flex-1 text-left">
                <p className={`line-clamp-2 text-[14px] leading-snug ${t.done ? "task-done text-faint line-through" : ""}`}>{t.title}</p>
                <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted">
                  {t.subject ? (
                    <span className="flex min-w-0 items-center gap-1">
                      <span className="size-1.5 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[t.subject] }} />
                      <span className="truncate">{courseTitle(t.course_id) ?? subjectLabel(t.subject, t.detail)}</span>
                      {t.lecture && <MonitorPlay size={11} className="shrink-0 text-faint" aria-label="인강" />}
                    </span>
                  ) : (
                    <span className="text-faint">과목 없음</span>
                  )}
                  {sec >= 60 && <span className="num shrink-0 whitespace-nowrap">· {hm(sec)}</span>}
                  {t.routine_id && <ThemeIcon slot="routine" size={11} className="text-faint" aria-label="루틴" />}
                </p>
                {t.workbook_id && (
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-accent">
                    <BookOpen size={11} className="shrink-0" />
                    <span className="num truncate">{wbLine(t) ?? "문제집"}</span>
                  </p>
                )}
              </button>
              {t.done && t.workbook_id && t.wb_mode !== "review" && !t.wb_graded && rv.data?.wbs.has(t.workbook_id) && (
                <button onClick={() => setGrading(t)} className="shrink-0 rounded-lg bg-warn-soft px-2 py-1 text-[11px] font-bold text-warn">
                  채점
                </button>
              )}
              {isToday && (
                <button
                  aria-label={running ? `${t.title} 타이머 정지` : `${t.title} 타이머 시작`}
                  disabled={study.busy}
                  onClick={() => toggleTimer(t)}
                  className={`grid size-8 shrink-0 place-items-center rounded-full ${running ? "bg-danger text-bg" : "bg-surface-2 text-text"} disabled:opacity-40`}
                >
                  {running ? <Square size={12} fill="currentColor" /> : <Play size={13} fill="currentColor" className="ml-0.5" />}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {/* 과제 적기 */}
      {!p.unavailable && (
        <form
          className="border-b border-line py-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={60}
            placeholder={chosenWb ? `이름 — 비워 두면 「${chosenWb.title}${wbChoice?.mode === "review" ? " 오답" : ""}」` : "+ 과제 적기 (예: 미적분 문제집 2장)"}
            className="w-full bg-transparent text-[14px] outline-none placeholder:text-faint"
          />
          {!draft.trim() && !open && workbooks.length > 0 && (
            <button type="button" onClick={() => setOpen(true)} className="mt-1.5 flex items-center gap-1 rounded-lg bg-surface-2 px-2 py-1 text-[11px] font-semibold text-muted">
              <BookOpen size={12} /> 문제집 분량·오답 추가
            </button>
          )}
          {(draft.trim() || open) && (
            <div className="mt-2 space-y-2">
              {workbooks.length > 0 && <WbPicker compact workbooks={workbooks} value={wbChoice} onChange={setWbChoice} />}
              {chosenWb ? (
                <p className="flex items-center gap-1 text-[11px] text-muted">
                  <span className="size-1.5 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[chosenWb.subject] }} />
                  과목은 문제집 과목({subjectLabel(chosenWb.subject, chosenWb.detail)})으로 정해져요.{" "}
                  {wbChoice?.mode === "review" ? "체크하면 푼 날별로 틀린 문제가 나와요. 고친 문제를 눌러 표시해요." : "풀 범위는 지난번 푼 곳 다음부터 이어져요."}
                </p>
              ) : (
                <SubjectPicker value={choice} onChange={setChoice} track={track} grade={grade} courses={courses} />
              )}
              <div className="flex justify-end gap-2">
                {open && !draft.trim() && (
                  <button type="button" onClick={() => (setOpen(false), setWbChoice(null))} className="rounded-lg px-3 py-1 text-[12px] font-semibold text-muted">
                    닫기
                  </button>
                )}
                <button disabled={!draft.trim() && !chosenWb} className="rounded-lg bg-accent px-3 py-1 text-[12px] font-bold text-bg disabled:opacity-40">
                  추가
                </button>
              </div>
            </div>
          )}
        </form>
      )}
      {p.ready && p.tasks.length === 0 && !draft && !p.unavailable && (
        <p className="py-3 text-[12px] leading-relaxed text-faint">오늘 할 공부를 적어 보세요. 과목을 골라 두면 ▶로 그 과목 타이머를 바로 켤 수 있어요.</p>
      )}

      {grading && rv.data && grading.workbook_id && rv.data.wbs.get(grading.workbook_id) && (
        <GradeSheet
          task={asWb(grading)}
          wb={rv.data.wbs.get(grading.workbook_id)!}
          tasks={rv.data.tasks}
          items={rv.data.items}
          today={rv.data.today}
          exam={rv.data.exam}
          intervals={rv.data.settings.intervals}
          onClose={() => setGrading(null)}
          onDone={(r) => {
            p.update(grading.id, { done: true, ...r });
            setGrading(null);
          }}
        />
      )}
      {fixing && rv.data && fixing.workbook_id && rv.data.wbs.get(fixing.workbook_id) && (
        <WrongSheet
          wb={rv.data.wbs.get(fixing.workbook_id)!}
          data={rv.data}
          taskDone={fixing.done}
          onClose={() => setFixing(null)}
          onComplete={() => {
            p.update(fixing.id, { done: true });
            setFixing({ ...fixing, done: true });
          }}
          onEdit={() => {
            setEditing(fixing);
            setFixing(null);
          }}
        />
      )}
      {hasWb && rv.missing && <p className="py-2 text-[11px] text-faint">문제집 기능은 데이터베이스 업데이트가 필요해요.</p>}

      {editing && (
        <TaskSheet
          task={p.tasks.find((t) => t.id === editing.id) ?? editing}
          needSubject={needSubject}
          canStart={isToday}
          track={track}
          grade={grade}
          courses={courses}
          workbooks={workbooks}
          onClose={() => setEditing(null)}
          onSave={(patch) => p.update(editing.id, patch).then(() => "workbook_id" in patch && notifyWorkbooks())}
          onDelete={() => (p.remove(editing), setEditing(null))}
          onStart={(t) => (t.subject && study.start(t.subject, { taskId: t.id, detail: t.detail, lecture: t.lecture }), setEditing(null))}
        />
      )}
    </>
  );
}

function TaskSheet({
  task,
  needSubject,
  canStart,
  track,
  grade,
  courses,
  workbooks,
  onClose,
  onSave,
  onDelete,
  onStart,
}: {
  task: Task;
  needSubject: boolean;
  canStart: boolean;
  track: Track | null;
  grade: number | null;
  courses: Course[];
  workbooks: Workbook[];
  onClose: () => void;
  onSave: (patch: TaskPatch) => void;
  onDelete: () => void;
  onStart: (t: Task) => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [choice, setChoice] = useState<SubjectChoice>({ subject: task.subject, detail: task.detail, lecture: task.lecture, courseId: task.course_id ?? null });
  const [wbChoice, setWbChoice] = useState<WbChoice | null>(
    task.workbook_id ? { workbookId: task.workbook_id, mode: task.wb_mode ?? "problems", amount: task.wb_amount ?? 10 } : null,
  );
  const wbList = workbooks; // 보관한 문제집은 목록에 없다 — 그런 과제는 다른 문제집을 고르기 전까지 그대로
  const chosenWb = wbChoice ? wbList.find((w) => w.id === wbChoice.workbookId) ?? null : null;
  // 끝낸 문제집 과제는 범위가 박혀 있어 문제집을 바꾸지 않는다 (체크를 풀면 바꿀 수 있음)
  const wbLocked = !!task.workbook_id && task.done;
  const subject = chosenWb ? chosenWb.subject : wbChoice ? task.subject : choice.subject;

  function close() {
    const patch: TaskPatch = {};
    if (title.trim() && title.trim() !== task.title) patch.title = title.trim();
    const wbId = wbChoice?.workbookId ?? null;
    if (!wbLocked && (wbId !== (task.workbook_id ?? null) || (wbChoice && (wbChoice.mode !== task.wb_mode || wbChoice.amount !== task.wb_amount)))) {
      patch.workbook_id = wbId;
      patch.wb_mode = wbChoice?.mode ?? null;
      patch.wb_amount = wbChoice?.amount ?? null;
      if (chosenWb) {
        // 화면에 먼저 — DB 트리거도 같은 값으로 맞춘다
        patch.subject = chosenWb.subject;
        patch.detail = chosenWb.detail;
        patch.lecture = false;
        patch.course_id = null;
      }
    }
    if (!wbChoice) {
      if ((choice.courseId ?? null) !== (task.course_id ?? null)) patch.course_id = choice.courseId ?? null;
      if (choice.subject !== task.subject) patch.subject = choice.subject;
      if (choice.detail !== task.detail) patch.detail = choice.detail;
      if (choice.lecture !== task.lecture) patch.lecture = choice.lecture;
    }
    if (Object.keys(patch).length) onSave(patch);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={close}>
      <div
        role="dialog"
        aria-label="과제 편집"
        className="mx-auto w-full max-w-md rounded-t-3xl border-t border-line bg-surface p-5 pb-[calc(env(safe-area-inset-bottom)+20px)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <p className="text-[16px] font-bold">과제</p>
          <button aria-label="닫기" onClick={close} className="grid size-8 place-items-center rounded-full text-muted">
            <X size={20} />
          </button>
        </div>
        <input
          value={title}
          maxLength={60}
          onChange={(e) => setTitle(e.target.value)}
          className="h-12 w-full rounded-xl border border-line bg-bg px-4 text-[15px] outline-none focus:border-accent"
        />
        <p className={`mb-2 mt-4 text-[13px] font-medium ${needSubject && !subject ? "text-warn" : "text-muted"}`}>
          {needSubject && !subject
            ? "타이머를 켜려면 과목을 먼저 골라 주세요"
            : "과목 — 이 과제로 잰 시간이 이 과목 공부 시간이 돼요. 인강 커리를 고르면 그 커리 인강 시간으로 쌓여요 (인강은 순공 합계 제외)"}
        </p>
        {workbooks.length > 0 && !wbLocked && (
          <div className="mb-2">
            <WbPicker compact workbooks={wbList} value={wbChoice} onChange={setWbChoice} />
          </div>
        )}
        {wbLocked && chosenWb && wbChoice && (
          <p className="mb-2 flex items-center gap-1 text-[12px] text-muted">
            <BookOpen size={12} className="shrink-0" /> 「{chosenWb.title}」 {amountText(wbChoice.mode, wbChoice.amount)} — 끝낸 분량이라 문제집은 바꿀 수 없어요
          </p>
        )}
        {wbChoice ? (
          !wbLocked && chosenWb && (
            <p className="flex items-center gap-1 text-[12px] text-muted">
              <span className="size-1.5 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[chosenWb.subject] }} />
              과목은 문제집 과목({subjectLabel(chosenWb.subject, chosenWb.detail)})으로 정해져요
            </p>
          )
        ) : (
          <SubjectPicker value={choice} onChange={setChoice} track={track} grade={grade} courses={courses} />
        )}
        <div className="mt-6 grid grid-cols-2 gap-2.5">
          <button onClick={onDelete} className="h-12 rounded-xl border border-line text-[14px] font-semibold text-danger">
            {task.routine_id || (task.wb_mode === "review" && task.workbook_id) ? "오늘만 지우기" : "지우기"}
          </button>
          {canStart ? (
            <button
              disabled={!subject}
              onClick={() => {
                close();
                onStart(
                  chosenWb
                    ? { ...task, subject: chosenWb.subject, detail: chosenWb.detail, lecture: false, course_id: null }
                    : wbChoice
                      ? task
                      : { ...task, subject: choice.subject, detail: choice.detail, lecture: choice.lecture, course_id: choice.courseId ?? null },
                );
              }}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-accent text-[14px] font-bold text-bg disabled:opacity-40"
            >
              <Play size={14} fill="currentColor" /> 이 과제로 공부 시작
            </button>
          ) : (
            <button onClick={close} className="h-12 rounded-xl bg-accent text-[14px] font-bold text-bg">
              저장
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── TIMETABLE ─────────────────────────

function Timetable({ cells }: { cells: CellFill[][][] }) {
  return (
    <div className="border-l border-line">
      {TIMETABLE_HOURS.map((h, row) => (
        <div key={h} className="flex h-[22px] border-b border-line">
          <span className="num w-5 shrink-0 pr-0.5 text-right text-[10px] leading-[22px] text-faint">{h % 12 === 0 ? 12 : h % 12}</span>
          {cells[row].map((fills, c) => (
            <span key={c} className="relative flex-1 overflow-hidden border-l border-dashed border-line">
              {fills.map((f) => (
                <span
                  key={f.key}
                  className={`tt-fill ${f.lecture ? "hatch" : ""} ${f.live ? "tt-live" : ""}`}
                  style={
                    {
                      left: `${f.left * 100}%`,
                      width: `${f.width * 100}%`,
                      "--c": SUBJECT_COLOR[f.subject],
                      background: f.lecture ? undefined : SUBJECT_COLOR[f.subject],
                    } as CSSProperties
                  }
                />
              ))}
            </span>
          ))}
        </div>
      ))}
      <div className="mt-2 flex flex-wrap gap-x-2 gap-y-0.5 pl-1">
        {SUBJECTS.map((s) => (
          <span key={s} className="flex items-center gap-1 text-[10px] text-faint">
            <span className="size-1.5 rounded-full" style={{ background: SUBJECT_COLOR[s] }} />
            {s}
          </span>
        ))}
        <span className="flex items-center gap-1 text-[10px] text-faint">
          <span className="hatch inline-block h-1.5 w-3 rounded-sm" style={{ "--c": "var(--muted)" } as CSSProperties} />
          인강(합계 제외)
        </span>
      </div>
    </div>
  );
}
