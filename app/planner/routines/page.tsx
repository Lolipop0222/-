"use client";

import { AppLoader } from "@/components/BrandLoader";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, MonitorPlay, Trash2 } from "lucide-react";
import WbPicker, { type WbChoice } from "@/components/workbooks/WbPicker";
import { amountText, useActiveWorkbooks } from "@/lib/workbooks";
import { ThemeIcon } from "@/lib/themeIcons";
import { Card, SubHeader } from "@/components/ui";
import { WEEKDAYS } from "@/lib/format";
import { addRoutine, deleteRoutine, isPlannerMissing, listRoutines, updateRoutine, type Routine } from "@/lib/planner";
import { SUBJECTS, SUBJECT_COLOR, type Subject } from "@/lib/subjects";
import { koreanError } from "@/lib/supabase";
import { useActiveCourses, type Course } from "@/lib/lectures";

// 월요일부터 보여 준다 (값은 0=일 … 6=토)
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const PRESETS: { label: string; days: number[] }[] = [
  { label: "매일", days: [0, 1, 2, 3, 4, 5, 6] },
  { label: "평일", days: [1, 2, 3, 4, 5] },
  { label: "주말", days: [0, 6] },
];

/** 데일리 루틴 — 매일(또는 정한 요일마다) 플래너에 자동으로 들어가는 과제 */
export default function RoutinesPage() {
  const [routines, setRoutines] = useState<Routine[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState<Subject | null>(null);
  const [days, setDays] = useState<number[]>(PRESETS[0].days);
  const [busy, setBusy] = useState(false);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [wbEditing, setWbEditing] = useState<string | null>(null);
  const [wb, setWb] = useState<WbChoice | null>(null);
  const courses = useActiveCourses();
  const workbooks = useActiveWorkbooks();
  const wbOf = (id: string | null | undefined) => (id ? (workbooks.find((w) => w.id === id) ?? null) : null);
  const pickedSubject = subject;
  const courseOf = (id: string | null | undefined) => (id ? (courses.find((c) => c.id === id) ?? null) : null);

  const fail = (e: unknown) => (isPlannerMissing(e) ? setUnavailable(true) : setError(koreanError(e)));

  useEffect(() => {
    listRoutines().then(setRoutines, (e) => {
      setRoutines([]);
      if (isPlannerMissing(e)) setUnavailable(true);
      else setError(koreanError(e));
    });
  }, []);

  const titleOk = !!title.trim() || !!wb;
  async function add() {
    if (!titleOk || days.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const book = wbOf(wb?.workbookId)?.title ?? "";
      const name = title.trim() || (wb?.mode === "review" ? `${book.slice(0, 52)} 오답 복습` : book);
      const r = await addRoutine(name, wb ? (wbOf(wb.workbookId)?.subject ?? pickedSubject) : pickedSubject, [...days].sort(), wb ? null : courseId, wb);
      setRoutines((list) => [...(list ?? []), r]);
      setTitle("");
      setSubject(null);
      setCourseId(null);
      setWb(null);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function patch(r: Routine, p: Partial<Routine>) {
    setRoutines((list) => list?.map((x) => (x.id === r.id ? { ...x, ...p } : x)) ?? null);
    try {
      await updateRoutine(r.id, p);
    } catch (e) {
      setRoutines((list) => list?.map((x) => (x.id === r.id ? r : x)) ?? null);
      fail(e);
    }
  }

  async function remove(r: Routine) {
    setRoutines((list) => list?.filter((x) => x.id !== r.id) ?? null);
    try {
      await deleteRoutine(r.id);
    } catch (e) {
      setRoutines((list) => [...(list ?? []), r]);
      fail(e);
    }
  }

  return (
    <>
      <SubHeader title="데일리 루틴" back="/planner" />
      <div className="space-y-4 px-5 pt-1">
        <p className="text-[13px] leading-relaxed text-muted">매일 하는 공부를 한 번만 적어 두면, 고른 요일마다 플래너 TASKS에 자동으로 들어가요.</p>

        {unavailable ? (
          <Card>
            <p className="text-[13px] text-faint">데일리 루틴은 아직 준비 중이에요.</p>
          </Card>
        ) : (
          <Card>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={60}
                placeholder={wb ? `비우면 「${wbOf(wb.workbookId)?.title ?? "문제집"}${wb.mode === "review" ? " 오답 복습" : ""}」` : "예: 영단어 30개, 비문학 3지문, 수학 오답노트"}
                className="h-12 w-full rounded-xl border border-line bg-bg px-4 text-[15px] outline-none placeholder:text-faint focus:border-accent"
              />
              <div>
                <p className="mb-1.5 flex items-center gap-1 text-[12px] font-medium text-muted">
                  <BookOpen size={13} /> 문제집 <span className="text-faint">(선택)</span>
                  <Link href="/workbooks?new=1" className="ml-auto text-[11px] font-semibold text-accent">
                    + 문제집 등록
                  </Link>
                </p>
                {workbooks.length > 0 ? (
                  <WbPicker
                    workbooks={workbooks}
                    value={wb}
                    onChange={(v) => {
                      setWb(v);
                      if (v) {
                        setCourseId(null);
                        setSubject(wbOf(v.workbookId)?.subject ?? null);
                      }
                    }}
                  />
                ) : (
                  <p className="text-[12px] text-faint">문제집을 등록하면 「하루 10문제」·「하루 3쪽」처럼 분량을 정하고, 틀린 문제는 복습으로 다시 나와요.</p>
                )}
              </div>
              {courses.length > 0 && !wb && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1 text-[12px] font-medium text-muted">
                    <MonitorPlay size={13} /> 인강 커리 <span className="text-faint">(선택)</span>
                  </p>
                  <CourseChips
                    courses={courses}
                    value={courseId}
                    onPick={(c) => {
                      setCourseId(c?.id ?? null);
                      if (c) setSubject(c.subject);
                    }}
                  />
                </div>
              )}
              {!wb && (
                <div>
                  <p className="mb-1.5 text-[12px] font-medium text-muted">
                    과목 <span className="text-faint">(선택)</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {SUBJECTS.map((s) => (
                      <button
                        type="button"
                        key={s}
                        onClick={() => {
                          setSubject(pickedSubject === s ? null : s);
                          if (courseOf(courseId)?.subject !== s || pickedSubject === s) setCourseId(null);
                        }}
                        className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${pickedSubject === s ? "border-transparent text-on-subject" : "border-line text-muted"}`}
                        style={pickedSubject === s ? { background: SUBJECT_COLOR[s] } : undefined}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-[12px] font-medium text-muted">요일</p>
                  <div className="flex gap-1">
                    {PRESETS.map((pr) => (
                      <button
                        type="button"
                        key={pr.label}
                        onClick={() => setDays(pr.days)}
                        className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted"
                      >
                        {pr.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {ORDER.map((d) => {
                    const on = days.includes(d);
                    return (
                      <button
                        type="button"
                        key={d}
                        aria-pressed={on}
                        onClick={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])}
                        className={`h-9 rounded-lg text-[13px] font-semibold ${on ? "bg-accent text-bg" : "bg-surface-2 text-faint"}`}
                      >
                        {WEEKDAYS[d]}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                disabled={!titleOk || days.length === 0 || busy}
                className="h-12 w-full rounded-xl bg-accent text-[15px] font-bold text-bg active:scale-[0.98] disabled:opacity-40"
              >
                루틴 추가
              </button>
            </form>
            {error && <p className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>}
          </Card>
        )}

        {routines === null ? (
          <AppLoader />
        ) : routines.length === 0 ? (
          !unavailable && <p className="py-8 text-center text-[14px] text-faint">아직 루틴이 없어요</p>
        ) : (
          <ul className="space-y-2.5">
            {routines.map((r) => {
              const course = courseOf(r.course_id);
              const book = wbOf(r.workbook_id);
              return (
                <li key={r.id} className={`rounded-2xl border border-line bg-surface px-4 py-3 ${r.active ? "" : "opacity-50"}`}>
                  <div className="flex items-center gap-3">
                    <ThemeIcon slot="routine" size={16} className="shrink-0 text-accent" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold">{r.title}</p>
                      <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
                        {r.subject && (
                          <span className="flex shrink-0 items-center gap-1">
                            <span className="size-1.5 rounded-full" style={{ background: SUBJECT_COLOR[r.subject] }} />
                            {r.subject} ·
                          </span>
                        )}
                        <span className="shrink-0">{weekdayText(r.weekdays)}</span>
                        {course && (
                          <span className="flex min-w-0 items-center gap-1">
                            · <MonitorPlay size={12} className="shrink-0" />
                            <span className="truncate">{course.title}</span>
                          </span>
                        )}
                        {r.workbook_id && (
                          <span className="flex min-w-0 items-center gap-1">
                            · <BookOpen size={12} className="shrink-0" />
                            <span className="truncate">
                              {book && book.title !== r.title ? `${book.title} · ` : ""}
                              {amountText(r.wb_mode ?? "problems", r.wb_amount ?? 10)}
                            </span>
                          </span>
                        )}
                      </p>
                    </div>
                    {(workbooks.length > 0 || r.workbook_id) && (
                      <button
                        type="button"
                        aria-label={`${r.title} 문제집 ${r.workbook_id ? "바꾸기" : "달기"}`}
                        aria-expanded={wbEditing === r.id}
                        onClick={() => {
                          setWbEditing(wbEditing === r.id ? null : r.id);
                          setEditing(null);
                        }}
                        className={`grid size-8 shrink-0 place-items-center rounded-lg active:bg-surface-2 ${r.workbook_id || wbEditing === r.id ? "text-accent" : "text-faint"}`}
                      >
                        <BookOpen size={16} />
                      </button>
                    )}
                    {courses.length > 0 && !r.workbook_id && (
                      <button
                        type="button"
                        aria-label={`${r.title} 인강 커리 ${course ? "바꾸기" : "달기"}`}
                        aria-expanded={editing === r.id}
                        onClick={() => {
                          setEditing(editing === r.id ? null : r.id);
                          setWbEditing(null);
                        }}
                        className={`grid size-8 shrink-0 place-items-center rounded-lg active:bg-surface-2 ${course || editing === r.id ? "text-accent" : "text-faint"}`}
                      >
                        <MonitorPlay size={16} />
                      </button>
                    )}
                    <button
                      role="switch"
                      aria-checked={r.active}
                      aria-label={`${r.title} 켜기/끄기`}
                      onClick={() => patch(r, { active: !r.active })}
                      className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${r.active ? "bg-accent" : "bg-line"}`}
                    >
                      <span className={`absolute top-0.5 size-5 rounded-full bg-white transition-all ${r.active ? "left-[18px]" : "left-0.5"}`} />
                    </button>
                    <button
                      aria-label={`${r.title} 삭제`}
                      onClick={() => remove(r)}
                      className="-mr-1 grid size-8 shrink-0 place-items-center rounded-lg text-faint active:bg-surface-2"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {wbEditing === r.id && (
                    <RoutineWb
                      workbooks={workbooks}
                      routine={r}
                      onSave={(v) => {
                        patch(
                          r,
                          v
                            ? {
                                workbook_id: v.workbookId,
                                wb_mode: v.mode,
                                wb_amount: v.amount,
                                course_id: null,
                                subject: wbOf(v.workbookId)?.subject ?? r.subject,
                              }
                            : {
                                workbook_id: null,
                                wb_mode: null,
                                wb_amount: null,
                              },
                        );
                        setWbEditing(null);
                      }}
                    />
                  )}
                  {editing === r.id && (
                    <div className="mt-2.5 border-t border-line pt-2.5">
                      <p className="mb-1.5 text-[12px] text-muted">이 루틴의 인강 커리 — 바꾸면 오늘부터 아직 안 끝낸 과제도 따라 바뀌어요</p>
                      <CourseChips
                        courses={courses}
                        value={r.course_id ?? null}
                        onPick={(c) => {
                          patch(r, c ? { course_id: c.id, subject: c.subject } : { course_id: null });
                          setEditing(null);
                        }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="pb-4 text-center text-[12px] text-faint">루틴을 지워도 이미 만들어진 과제와 공부 기록은 남아요</p>
      </div>
    </>
  );
}

/** 루틴에 단 문제집·분량 바꾸기 — 저장하면 오늘부터 아직 안 끝낸 과제도 따라 바뀐다 (routines_workbook_follow) */
function RoutineWb({
  workbooks,
  routine,
  onSave,
}: {
  workbooks: Parameters<typeof WbPicker>[0]["workbooks"];
  routine: Routine;
  onSave: (v: WbChoice | null) => void;
}) {
  const [v, setV] = useState<WbChoice | null>(
    routine.workbook_id
      ? {
          workbookId: routine.workbook_id,
          mode: routine.wb_mode ?? "problems",
          amount: routine.wb_amount ?? 10,
        }
      : null,
  );
  return (
    <div className="mt-2.5 space-y-2 border-t border-line pt-2.5">
      <p className="text-[12px] text-muted">이 루틴의 문제집·하루 분량 — 바꾸면 오늘부터 아직 안 끝낸 과제도 따라 바뀌어요</p>
      <WbPicker workbooks={workbooks} value={v} onChange={setV} />
      <button type="button" onClick={() => onSave(v)} className="h-10 w-full rounded-xl bg-accent text-[14px] font-bold text-bg">
        {v ? "저장" : routine.workbook_id ? "문제집 떼기" : "닫기"}
      </button>
    </div>
  );
}

function CourseChips({ courses, value, onPick }: { courses: Course[]; value: string | null; onPick: (c: Course | null) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {courses.map((c) => {
        const on = value === c.id;
        return (
          <button
            type="button"
            key={c.id}
            aria-pressed={on}
            onClick={() => onPick(on ? null : c)}
            className={`flex max-w-[14rem] items-center gap-1 rounded-lg border px-2 py-1 text-[12px] font-semibold ${on ? "border-text bg-surface-2 text-text" : "border-line text-muted"}`}
          >
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[c.subject] }} />
            <span className="truncate">{c.title}</span>
          </button>
        );
      })}
    </div>
  );
}

function weekdayText(days: number[]): string {
  const set = [...days].sort().join();
  const preset = PRESETS.find((p) => [...p.days].sort().join() === set);
  return preset
    ? preset.label
    : ORDER.filter((d) => days.includes(d))
        .map((d) => WEEKDAYS[d])
        .join("·");
}
