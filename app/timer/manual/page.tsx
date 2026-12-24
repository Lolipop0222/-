"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, CircleCheck, Circle, Clock3, PenLine, Plus, Trash2, X } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { AppLoader } from "@/components/BrandLoader";
import { useStudy } from "@/components/StudyProvider";
import SubjectPicker, { type SubjectChoice } from "@/components/SubjectPicker";
import { Badge, Card, ErrorText, PrimaryButton, Segmented, SubHeader } from "@/components/ui";
import { hm } from "@/lib/format";
import { MANUAL_MESSAGE, addEtcSession, addManualSession, deleteManualSession, isLastNight, isLateNight, loadSessionsSince, type StudySession } from "@/lib/study";
import { ETC, SUBJECTS, SUBJECT_COLOR, subjectLabel } from "@/lib/subjects";
import { MAX_PRESETS, addPreset, deletePreset, loadPresets, type PresetStore, type TimePreset } from "@/lib/timePresets";
import { addTask, isPlannerMissing, loadTasks, secondsByTask, updateTask, type Task } from "@/lib/planner";
import { requestTitleCheck } from "@/lib/titles";
import { addLectures, linkManualSession, loadLogs, useActiveCourses } from "@/lib/lectures";
import { koreanError } from "@/lib/supabase";
import { useNow } from "@/lib/useNow";

const KST = 9 * 3600_000;
const DAY = 24 * 3600_000;
/** 오늘 0시(한국) ms */
const kstMidnight = (t: number) => t - ((t + KST) % DAY);
const hhmm = (ms: number) => new Date(ms + KST).toISOString().slice(11, 16);
const mdText = (ms: number) => {
  const d = new Date(ms + KST);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};
/** "19:30" → 그날 0시부터 몇 ms */
const timeMs = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return ((h || 0) * 60 + (m || 0)) * 60_000;
};

const DAYS = ["오늘", "어제"] as const;
type DayKey = (typeof DAYS)[number];

/**
 * 공부 시간 직접 입력 (2026-11-22, 사용자: "대전고는 전자기기 금지라 몇 시 몇 분부터 몇 시 몇 분까지 입력하면 반영되게, 타이머는 그대로").
 * 서버 규칙(11-manual.sql): 오늘·어제만, 1분~4시간, 다른 기록과 안 겹치게, 하루 16시간까지. 기타는 기타 기록으로 들어간다(합계 제외).
 * 끝 시각이 시작보다 이르면 다음 날로 본다 (예: 23:00~01:00).
 * 자정을 넘겨서 넣을 때 (2026-12-25): 「오늘」로 두고 23:51~00:00을 넣으면 어젯밤으로 알아서 넣는다(lib/study.ts isLastNight).
 * 플래너 과제 (사용자: "일과 = 플래너에 적은 하루에 할 공부"): 그날 과제를 골라 이어 붙이면(task_id) 과목이 채워지고 플래너에 그 과제 시간이 쌓인다.
 *   여기서 새 과제도 적을 수 있고, 기록하면서 완료로 표시할 수 있다.
 * 내 일과(lib/timePresets.ts, 계정 저장): 자주 쓰는 시간대를 저장해 두고 한 번에 채운다 — 그날 이미 기록된 일과는 ✓.
 * 기타는 활동 이름(학원·독서 등)을 적을 수 있다 → 기타 기록 label.
 */
export default function ManualEntryPage() {
  const auth = useAuth();
  const study = useStudy();
  const track = auth.status === "ready" ? (auth.profile.track ?? null) : null;
  const grade = auth.status === "ready" ? auth.profile.grade : null;
  const uid = auth.status === "ready" ? auth.user.id : null;

  const now = useNow();
  const [day, setDay] = useState<DayKey>("오늘");
  const [choice, setChoice] = useState<SubjectChoice>({ subject: null, detail: null, lecture: false });
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [rows, setRows] = useState<StudySession[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [etcLabel, setEtcLabel] = useState("");
  const [store, setStore] = useState<PresetStore | null>(null);
  const presets = store?.list ?? [];
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  // 플래너 과제 (그날)
  const [tasks, setTasks] = useState<Task[] | null | "missing">(null);
  const [task, setTask] = useState<Task | null>(null); // 고른 과제 — 자정이 지나 목록이 바뀌어도 그대로 둔다
  const [markDone, setMarkDone] = useState(false);
  // 인강 커리 (인강 탭) — 인강을 고르면 커리에 잇고 들은 강 수도 같이 기록
  const courses = useActiveCourses();
  const [courseId, setCourseId] = useState<string | null>(null);
  const [lecCount, setLecCount] = useState(1);
  const [newTask, setNewTask] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    loadPresets(uid).then(
      (st) => alive && setStore(st),
      () => alive && setStore({ list: [], where: "account" }),
    );
    return () => {
      alive = false;
    };
  }, [uid]);

  async function savePreset(p: Omit<TimePreset, "id">) {
    if (!uid || !store) return;
    try {
      const list = await addPreset(uid, store, p);
      setStore({ ...store, list });
      setAdding(false);
      applyPreset(p);
    } catch (e) {
      setMsg({ ok: false, text: koreanError(e) });
    }
  }

  async function removePreset(id: string) {
    if (!uid || !store) return;
    try {
      setStore({ ...store, list: await deletePreset(uid, store, id) });
    } catch (e) {
      setMsg({ ok: false, text: koreanError(e) });
    }
  }

  function applyPreset(p: Omit<TimePreset, "id">) {
    setStart(p.start);
    setEnd(p.end);
    // 과목이 정해진 플래너 과제를 골라 뒀으면 과목은 과제 것 그대로 (일과는 시각만)
    if (p.subject && !task?.subject && (SUBJECTS as readonly string[]).includes(p.subject)) setChoice({ subject: p.subject, detail: p.detail, lecture: false });
    setMsg(null);
  }

  const today0 = now === null ? null : kstMidnight(now);
  const day0 = today0 === null ? null : day === "오늘" ? today0 : today0 - DAY;
  const dateStr = day0 === null ? null : new Date(day0 + KST).toISOString().slice(0, 10);

  // 그날 플래너 과제 (루틴도 그날 과제로 넣어 둔다 — 플래너와 같음)
  useEffect(() => {
    if (!dateStr) return;
    let alive = true;
    loadTasks(dateStr).then(
      (t) => alive && setTasks(t),
      (e) => alive && setTasks(isPlannerMissing(e) ? "missing" : []),
    );
    return () => {
      alive = false;
    };
  }, [dateStr]);
  const dayTasks = Array.isArray(tasks) ? tasks : [];
  const taskList = task && !dayTasks.some((t) => t.id === task.id) ? [task, ...dayTasks] : dayTasks;
  const taskSec = useMemo(() => (day0 !== null && rows ? secondsByTask(rows, day0, now ?? 0) : new Map<string, number>()), [rows, day0, now]);

  function pickTask(t: Task) {
    if (task?.id === t.id) {
      setTask(null);
      return;
    }
    setTask(t);
    setMarkDone(false);
    if (t.subject) setChoice({ subject: t.subject, detail: t.detail, lecture: t.lecture });
    setMsg(null);
  }

  async function createTask() {
    const title = (newTask ?? "").trim();
    if (!dateStr || !title) return;
    try {
      const sub = choice.subject;
      const t = await addTask(dateStr, title.slice(0, 60), sub, { detail: choice.detail, lecture: choice.lecture });
      setTasks((x) => (Array.isArray(x) ? [...x, t] : [t]));
      setNewTask(null);
      setTask(t);
      setMarkDone(false);
    } catch (e) {
      setMsg({ ok: false, text: koreanError(e) });
    }
  }

  const reload = useCallback(async () => {
    if (today0 === null) return;
    try {
      setRows(await loadSessionsSince(today0 - DAY));
      setLoadError(null);
    } catch (e) {
      setRows([]);
      setLoadError(koreanError(e));
    }
  }, [today0]);

  useEffect(() => {
    if (today0 === null) return;
    let alive = true;
    loadSessionsSince(today0 - DAY).then(
      (r) => alive && setRows(r),
      (e) => alive && (setRows([]), setLoadError(koreanError(e))),
    );
    return () => {
      alive = false;
    };
  }, [today0, study.version]);

  /** 시각 → 실제 구간. 끝이 시작보다 이르면 다음 날, 「오늘」인데 아직 안 온 밤 시각이면 어젯밤(lastNight) */
  const spanOf = useCallback(
    (from: string, to: string) => {
      if (day0 === null || now === null || !from || !to) return null;
      let s = day0 + timeMs(from);
      let e = day0 + timeMs(to);
      if (e <= s) e += DAY;
      const lastNight = day === "오늘" && isLastNight(s, e, now);
      if (lastNight) {
        s -= DAY;
        e -= DAY;
      }
      return { s, e, sec: Math.round((e - s) / 1000), lastNight };
    },
    [day0, now, day],
  );
  const range = useMemo(() => spanOf(start, end), [spanOf, start, end]);
  const future = !!range && now !== null && range.e > now + 60_000;
  // 날짜를 잘못 고른 것 같을 때 바꾸는 단추: 낮에 「오늘」인데 아직 안 온 시각 → 어제 / 새벽에 「어제」인데 방금 지난 시각 → 오늘
  const otherDay: DayKey | null =
    !range || now === null ? null : day === "오늘" ? (future && range.e - DAY <= now ? "어제" : null) : isLateNight(now) && range.e + DAY <= now + 60_000 ? "오늘" : null;

  function changeDay(d: DayKey) {
    if (d === day) return;
    setDay(d);
    setMsg(null);
    setTasks(null);
  }

  /** 그날 이 일과 시간대에 이미 기록이 있으면 ✓ (절반 넘게 겹치면) */
  const presetDone = useCallback(
    (p: TimePreset) => {
      const span = spanOf(p.start, p.end);
      if (!span || !rows) return false;
      const { s: s0, e: e0 } = span;
      const covered = rows.reduce((acc, r) => {
        const s = Date.parse(r.started_at);
        const e = r.ended_at ? Date.parse(r.ended_at) : (now ?? s);
        return acc + Math.max(0, Math.min(e, e0) - Math.max(s, s0));
      }, 0);
      return covered * 2 >= e0 - s0;
    },
    [spanOf, rows, now],
  );

  const etcLabels = useMemo(() => [...new Set((rows ?? []).filter((r) => r.subject === ETC && r.label).map((r) => r.label as string))].slice(0, 6), [rows]);

  const dayRows = useMemo(() => {
    if (!rows || day0 === null) return [];
    // 새벽에는 어젯밤 기록도 같이 (방금 넣은 23:51~00:00이 안 보이면 안 들어간 줄 안다)
    const from = day === "오늘" && now !== null && isLateNight(now) ? day0 - 6 * 3600_000 : day0;
    return rows.filter((r) => {
      const t = Date.parse(r.started_at);
      return t < day0 + DAY && (t >= from || (!!r.ended_at && Date.parse(r.ended_at) > day0));
    });
  }, [rows, day0, day, now]);

  const clash = useMemo(() => {
    if (!range || choice.subject === ETC) return null;
    return (
      (rows ?? []).find((r) => {
        const s = Date.parse(r.started_at);
        const e = r.ended_at ? Date.parse(r.ended_at) : (now ?? 0);
        return s < range.e && e > range.s && (!r.ended_at || (r.duration ?? 0) <= 14400);
      }) ?? null
    );
  }, [range, rows, now, choice.subject]);

  const problem = !choice.subject
    ? "과목을 골라 주세요"
    : !range
      ? "시작과 끝 시각을 넣어 주세요"
      : range.sec < 60
        ? "1분 이상이어야 해요"
        : range.sec > 4 * 3600
          ? "한 번에 4시간까지 넣을 수 있어요"
          : future && now !== null
            ? `지금은 ${hhmm(now)}이에요. 아직 안 지난 시각은 넣을 수 없어요`
            : clash
              ? `${hhmm(Date.parse(clash.started_at))}~${clash.ended_at ? hhmm(Date.parse(clash.ended_at)) : "지금"} ${subjectLabel(clash.subject)} 기록과 겹쳐요`
              : null;

  const lecCourses = choice.lecture && choice.subject ? courses.filter((c) => c.subject === choice.subject) : [];
  const lecCourse = lecCourses.find((c) => c.id === courseId) ?? null;

  async function submit() {
    if (busy || problem || !range || !choice.subject) return;
    setBusy(true);
    setMsg(null);
    try {
      if (choice.subject === ETC) {
        await addEtcSession(etcLabel.trim().slice(0, 20), range.s, range.e, task?.id ?? null);
      } else {
        const r = await addManualSession(choice.subject, range.s, range.e, choice.detail, choice.lecture, task?.id ?? null);
        if (r !== "ok") {
          setMsg({ ok: false, text: MANUAL_MESSAGE[r] ?? "다시 확인해 주세요." });
          return;
        }
      }
      // 인강 → 커리에 잇고, 들은 강 수를 그날(시작한 날)에 더한다
      let lecText = "";
      if (lecCourse) {
        try {
          await linkManualSession(new Date(range.s).toISOString(), lecCourse.id);
          if (lecCount > 0) await addLectures(await loadLogs(), lecCourse.id, new Date(range.s + KST).toISOString().slice(0, 10), lecCount);
          lecText = lecCount > 0 ? ` 「${lecCourse.title}」에 ${lecCount}강 기록했어요.` : "";
        } catch (e) {
          lecText = ` (커리 기록은 못 했어요: ${koreanError(e)})`;
        }
      }
      const what = task ? `「${task.title}」` : choice.subject === ETC && etcLabel.trim() ? `기타 · ${etcLabel.trim()}` : subjectLabel(choice.subject, choice.detail, choice.lecture);
      let doneText = "";
      if (task && markDone && !task.done) {
        try {
          await updateTask(task.id, { done: true });
          setTasks((x) => (Array.isArray(x) ? x.map((t) => (t.id === task.id ? { ...t, done: true } : t)) : x));
          requestTitleCheck(); // 과제 완료 → 칭호(계획의 달인) 판정
          doneText = " 과제도 완료로 표시했어요.";
        } catch {
          doneText = " (과제 완료 표시는 플래너에서 해 주세요)";
        }
      }
      setMsg({ ok: true, text: `${range.lastNight ? `어제(${mdText(range.s)}) ` : ""}${hhmm(range.s)}~${hhmm(range.e)} ${what} ${hm(range.sec)}을 기록했어요.${doneText}${lecText}` });
      setTask(null);
      setMarkDone(false);
      setStart(end);
      setEnd("");
      await reload();
      await study.refresh(); // 홈·타이머 합계도 바로
    } catch (e) {
      const code = (e as { code?: string })?.code;
      setMsg({ ok: false, text: code === "PGRST202" ? "직접 입력은 데이터베이스 업데이트(11번 조각) 후에 쓸 수 있어요." : koreanError(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: StudySession) {
    if (!confirm(`${hhmm(Date.parse(r.started_at))}~${r.ended_at ? hhmm(Date.parse(r.ended_at)) : ""} ${subjectLabel(r.subject, r.detail, r.lecture)} 기록을 지울까요?`)) return;
    try {
      await deleteManualSession(r.id);
      await reload();
      await study.refresh();
    } catch (e) {
      setMsg({ ok: false, text: koreanError(e) });
    }
  }

  const dayTotal = dayRows.filter((r) => Date.parse(r.started_at) >= (day0 ?? 0) && r.subject !== ETC && !r.lecture && r.ended_at && (r.duration ?? 0) <= 14400).reduce((s, r) => s + (r.duration ?? 0), 0);

  return (
    <>
      <SubHeader title="공부 시간 직접 입력" back="/timer" />
      <div className="space-y-4 px-5 pb-10 pt-1">
        <p className="text-[13px] leading-relaxed text-muted">
          휴대폰을 못 쓰는 야자 시간에 공부했다면, 끝나고 <b className="text-text">몇 시 몇 분부터 몇 시 몇 분까지</b> 적어 주세요. 타이머처럼 순위·레벨·칭호에 들어가요.
        </p>

        {now === null ? (
          <AppLoader size="inline" />
        ) : (
          <Card className="space-y-4">
            <div>
              <Label>날짜</Label>
              <Segmented
                items={DAYS}
                value={day}
                onChange={(d) => {
                  if (d === day) return;
                  changeDay(d);
                  setTask(null);
                }}
              />
              <p className="mt-1.5 text-[11px] text-faint">
                {day} {day0 !== null && mdText(day0)} · 오늘과 어제 것만 넣을 수 있어요
              </p>
            </div>

            {tasks !== "missing" && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-[12px] font-semibold text-muted">플래너 과제 {dateStr && <span className="font-normal text-faint">· {mdText(day0 ?? 0)}</span>}</p>
                  <Link href="/planner" className="text-[11px] font-semibold text-faint">
                    플래너 열기
                  </Link>
                </div>
                {tasks === null ? (
                  <AppLoader size="inline" />
                ) : (
                  <div className="space-y-1.5">
                    {taskList.map((t) => {
                      const on = task?.id === t.id;
                      const sec = taskSec.get(t.id) ?? 0;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => pickTask(t)}
                          aria-pressed={on}
                          className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left ${on ? "border-accent bg-accent-soft" : "border-line"}`}
                        >
                          {t.done ? <CircleCheck size={17} className="shrink-0 text-live" /> : <Circle size={17} className="shrink-0 text-faint" />}
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate text-[13px] font-semibold ${t.done ? "text-muted line-through" : ""}`}>{t.title}</span>
                            <span className="flex items-center gap-1.5 text-[11px] text-muted">
                              {t.subject && <span className="size-2 rounded-full" style={{ background: SUBJECT_COLOR[t.subject] }} />}
                              {t.subject ? subjectLabel(t.subject, t.detail, t.lecture) : "과목 없음"}
                              {sec > 0 && <span className="num text-faint">· {hm(sec)}</span>}
                            </span>
                          </span>
                          {on && <Check size={16} className="shrink-0 text-accent" />}
                        </button>
                      );
                    })}
                    {newTask === null ? (
                      <button
                        type="button"
                        onClick={() => setNewTask("")}
                        className="flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-line py-2 text-[12px] font-semibold text-muted"
                      >
                        <Plus size={13} /> 이 날 할 공부 추가
                      </button>
                    ) : (
                      <div className="flex gap-1.5">
                        <input
                          value={newTask}
                          onChange={(e) => setNewTask(e.target.value.slice(0, 60))}
                          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), createTask())}
                          maxLength={60}
                          autoFocus
                          placeholder={choice.subject ? `할 공부 (${choice.subject})` : "할 공부 (예: 수특 3단원)"}
                          className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[13px] outline-none placeholder:text-faint focus:border-accent"
                        />
                        <button type="button" onClick={createTask} disabled={!newTask.trim()} className="h-10 shrink-0 rounded-xl bg-accent px-3 text-[13px] font-bold text-bg disabled:opacity-40">
                          추가
                        </button>
                        <button type="button" onClick={() => setNewTask(null)} aria-label="취소" className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted">
                          <X size={16} />
                        </button>
                      </div>
                    )}
                    {taskList.length === 0 && newTask === null && <p className="text-[11px] text-faint">이 날 플래너에 적은 공부가 없어요. 적어 두면 골라서 시간을 이어 붙일 수 있어요.</p>}
                    {task && !task.done && (
                      <label className="flex items-center gap-2 px-1 pt-0.5 text-[12px] text-muted">
                        <input type="checkbox" checked={markDone} onChange={(e) => setMarkDone(e.target.checked)} className="size-4 accent-[var(--accent)]" />
                        기록하면서 이 과제를 완료로 표시
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}

            <div>
              <Label>과목</Label>
              <SubjectPicker value={choice} onChange={setChoice} track={track} grade={grade} />
              {lecCourses.length > 0 && (
                <div className="mt-2 space-y-2 rounded-xl border border-line p-2.5">
                  <p className="text-[11px] font-semibold text-muted">인강 커리</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCourseId(null)}
                      className={`rounded-lg border px-2 py-1 text-[12px] font-semibold ${!lecCourse ? "border-accent bg-accent-soft text-text" : "border-line text-muted"}`}
                    >
                      커리 없이
                    </button>
                    {lecCourses.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={lecCourse?.id === c.id}
                        onClick={() => {
                          setCourseId(c.id);
                          if (c.detail && !choice.detail) setChoice({ ...choice, detail: c.detail });
                        }}
                        className={`max-w-[11rem] truncate rounded-lg border px-2 py-1 text-[12px] font-semibold ${lecCourse?.id === c.id ? "border-accent bg-accent-soft text-text" : "border-line text-muted"}`}
                      >
                        {c.title}
                      </button>
                    ))}
                  </div>
                  {lecCourse && (
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] text-muted">들은 강의 수</span>
                      <span className="flex items-center gap-2">
                        <button type="button" aria-label="1강 빼기" onClick={() => setLecCount((n) => Math.max(0, n - 1))} className="grid size-8 place-items-center rounded-full bg-surface-2 text-muted">
                          −
                        </button>
                        <span className="num w-10 text-center text-[15px] font-bold">{lecCount}강</span>
                        <button type="button" aria-label="1강 더하기" onClick={() => setLecCount((n) => Math.min(20, n + 1))} className="grid size-8 place-items-center rounded-full bg-surface-2 text-muted">
                          +
                        </button>
                      </span>
                    </div>
                  )}
                </div>
              )}
              {choice.subject === ETC && (
                <div className="mt-2 space-y-1.5">
                  <input
                    value={etcLabel}
                    onChange={(e) => setEtcLabel(e.target.value.slice(0, 20))}
                    maxLength={20}
                    placeholder="무엇을 했나요? (예: 학원, 독서, 운동)"
                    className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[14px] outline-none placeholder:text-faint focus:border-accent"
                  />
                  {etcLabels.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {etcLabels.map((l) => (
                        <button key={l} type="button" onClick={() => setEtcLabel(l)} className="rounded-md border border-line px-2 py-0.5 text-[11px] font-semibold text-muted">
                          {l}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] text-faint">기타는 순위·공부 합계에 안 들어가고 기타 기록에 들어가요.</p>
                </div>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[12px] font-semibold text-muted">내 일과</p>
                {presets.length > 0 && (
                  <button type="button" onClick={() => setEditing((v) => !v)} className="text-[11px] font-semibold text-faint">
                    {editing ? "완료" : "편집"}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => {
                  const done = presetDone(p);
                  return (
                    <span key={p.id} className="relative">
                      <button
                        type="button"
                        onClick={() => (editing ? null : applyPreset(p))}
                        aria-label={`${p.name} ${p.start}~${p.end}${done ? " (기록됨)" : ""}`}
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left ${start === p.start && end === p.end ? "border-accent bg-accent-soft" : "border-line"} ${done ? "opacity-60" : ""}`}
                      >
                        {p.subject && <span className="size-2 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[p.subject] }} />}
                        <span className="min-w-0">
                          <span className="block max-w-[9rem] truncate text-[12px] font-semibold">{p.name}</span>
                          <span className="num block text-[10px] text-muted">
                            {p.start}~{p.end}
                          </span>
                        </span>
                        {done && <Check size={13} className="shrink-0 text-live" />}
                      </button>
                      {editing && (
                        <button
                          type="button"
                          onClick={() => removePreset(p.id)}
                          aria-label={`${p.name} 일과 지우기`}
                          className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-danger text-bg"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </span>
                  );
                })}
                {!editing && store && presets.length < MAX_PRESETS && (
                  <button
                    type="button"
                    onClick={() => setAdding((v) => !v)}
                    className="flex items-center gap-1 rounded-xl border border-dashed border-line px-2.5 py-1.5 text-[12px] font-semibold text-muted"
                  >
                    <Plus size={13} /> 일과 추가
                  </button>
                )}
              </div>
              {store?.where === "device" && <p className="mt-1.5 text-[11px] text-warn">지금은 이 기기에만 저장돼요 (데이터베이스 업데이트 후 계정에 저장돼요).</p>}
              {presets.length === 0 && !adding && <p className="mt-1.5 text-[11px] text-faint">「야자 1교시 18:50~20:10」처럼 자주 쓰는 시간을 저장해 두면 한 번에 채워져요.</p>}
              {adding && (
                <PresetForm
                  start={start}
                  end={end}
                  choice={choice.subject && choice.subject !== ETC ? choice : null}
                  onCancel={() => setAdding(false)}
                  onSave={savePreset}
                />
              )}
            </div>

            <div>
              <Label>시간</Label>
              <div className="flex items-center gap-2">
                <TimeBox label="시작" value={start} onChange={setStart} />
                <span className="text-muted">~</span>
                <TimeBox label="끝" value={end} onChange={setEnd} />
              </div>
              {range && range.sec > 0 && (
                <p className="mt-2 flex items-center gap-1.5 text-[13px]">
                  <Clock3 size={14} className="text-accent" />
                  <b className="num">{hm(range.sec)}</b>
                  <span className="num text-muted">
                    {mdText(range.s)} {hhmm(range.s)} ~ {mdText(range.e) !== mdText(range.s) && `${mdText(range.e)} `}
                    {hhmm(range.e)}
                  </span>
                </p>
              )}
              {range?.lastNight && <p className="mt-1 text-[12px] text-muted">어젯밤 공부라서 어제({mdText(range.s)}) 기록으로 들어가요.</p>}
              {otherDay && range && (
                <button type="button" onClick={() => changeDay(otherDay)} className="mt-2 rounded-lg border border-accent px-2.5 py-1.5 text-[12px] font-semibold text-accent">
                  {otherDay === "어제" ? "어제" : "오늘"}({mdText(range.s + (otherDay === "어제" ? -DAY : DAY))}) 공부한 거예요
                </button>
              )}
            </div>

            {problem && range && <p className="text-[13px] text-warn">{problem}</p>}
            {msg && (msg.ok ? <p className="rounded-xl bg-live-soft px-3 py-2 text-[13px] text-live">{msg.text}</p> : <ErrorText>{msg.text}</ErrorText>)}

            <PrimaryButton onClick={submit} disabled={busy || !!problem}>
              <PenLine size={18} /> {busy ? "기록하는 중…" : "기록하기"}
            </PrimaryButton>
          </Card>
        )}

        {/* 그날 기록 — 겹치지 않게 보고 넣기 */}
        <div className="flex items-baseline justify-between px-1 pt-1">
          <h2 className="text-[15px] font-bold">
            {day} 기록 {day0 !== null && <span className="text-[12px] font-normal text-muted">{mdText(day0)}</span>}
          </h2>
          <span className="num text-[13px] text-muted">공부 합계 {hm(dayTotal)}</span>
        </div>
        {loadError && <ErrorText>{loadError}</ErrorText>}
        {rows === null ? (
          <AppLoader size="inline" />
        ) : dayRows.length === 0 ? (
          <p className="px-1 text-[13px] text-faint">아직 기록이 없어요.</p>
        ) : (
          <Card flush className="divide-y divide-line overflow-hidden">
            {[...dayRows]
              .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))
              .map((r) => (
                <div key={r.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                  <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[r.subject] }} />
                  <div className="min-w-0 flex-1">
                    <p className="num text-[14px] font-semibold">
                      {Date.parse(r.started_at) < (day0 ?? 0) && <span className="mr-1 text-[12px] font-normal text-muted">어제</span>}
                      {hhmm(Date.parse(r.started_at))}~{r.ended_at ? hhmm(Date.parse(r.ended_at)) : "지금"}
                    </p>
                    <p className="truncate text-[12px] text-muted">
                      {subjectLabel(r.subject, r.detail, r.lecture)}
                      {r.label ? ` · ${r.label}` : ""}
                    </p>
                  </div>
                  <Badge tone={r.manual ? "accent" : "neutral"}>{r.manual ? "직접 입력" : r.subject === ETC ? "기타" : r.ended_at ? "타이머" : "공부 중"}</Badge>
                  <span className="num shrink-0 whitespace-nowrap text-right text-[12px] text-muted">{r.ended_at ? hm(r.duration ?? 0) : ""}</span>
                  {r.manual ? (
                    <button type="button" onClick={() => remove(r)} aria-label="지우기" className="grid size-8 shrink-0 place-items-center rounded-full text-faint active:bg-surface-2">
                      <Trash2 size={16} />
                    </button>
                  ) : (
                    <span className="size-8 shrink-0" />
                  )}
                </div>
              ))}
          </Card>
        )}
        <p className="px-1 text-[11px] leading-relaxed text-faint">
          직접 입력한 기록은 오늘·어제 것만 지울 수 있어요(고치려면 지우고 다시 넣기). 한 번에 4시간까지, 하루 공부 16시간까지, 다른 기록과 겹치면 안 돼요. 기타 기록은{" "}
          <Link href="/timer/etc" className="underline underline-offset-2">
            기타 기록
          </Link>
          에서 고쳐요. 내 일과는 계정에 저장돼요. 정직하게 적어 주세요 — 관리자가 기록을 확인할 수 있어요.
        </p>
      </div>
    </>
  );
}

/** 내 일과 만들기: 이름 + 시각 (+ 지금 고른 과목도 같이 저장할지) */
function PresetForm({
  start,
  end,
  choice,
  onCancel,
  onSave,
}: {
  start: string;
  end: string;
  choice: SubjectChoice | null;
  onCancel: () => void;
  onSave: (p: Omit<TimePreset, "id">) => void;
}) {
  const [name, setName] = useState("");
  const [s, setS] = useState(start);
  const [e, setE] = useState(end);
  const [withSubject, setWithSubject] = useState(false);
  const ok = name.trim().length > 0 && !!s && !!e && s !== e;
  return (
    <div className="mt-2.5 space-y-2.5 rounded-2xl border border-line bg-bg p-3">
      <input
        value={name}
        onChange={(ev) => setName(ev.target.value.slice(0, 12))}
        maxLength={12}
        placeholder="일과 이름 (예: 야자 1교시)"
        className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[14px] outline-none placeholder:text-faint focus:border-accent"
      />
      <div className="flex items-center gap-2">
        <TimeBox label="시작" value={s} onChange={setS} />
        <span className="text-muted">~</span>
        <TimeBox label="끝" value={e} onChange={setE} />
      </div>
      {choice?.subject && (
        <label className="flex items-center gap-2 text-[13px] text-muted">
          <input type="checkbox" checked={withSubject} onChange={(ev) => setWithSubject(ev.target.checked)} className="size-4 accent-[var(--accent)]" />
          과목({subjectLabel(choice.subject, choice.detail)})도 같이 저장
        </label>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="h-10 flex-1 rounded-xl bg-surface-2 text-[13px] font-semibold text-muted">
          취소
        </button>
        <button
          type="button"
          disabled={!ok}
          onClick={() =>
            onSave({
              name: name.trim(),
              start: s,
              end: e,
              subject: withSubject && choice?.subject ? choice.subject : null,
              detail: withSubject && choice ? choice.detail : null,
            })
          }
          className="h-10 flex-[2] rounded-xl bg-accent text-[13px] font-bold text-bg disabled:opacity-40"
        >
          일과 저장
        </button>
      </div>
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 text-[12px] font-semibold text-muted">{children}</p>;
}

function TimeBox({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex h-14 min-w-0 flex-1 flex-col justify-center rounded-2xl border border-line bg-surface px-3 focus-within:border-accent">
      <span className="text-[10px] text-faint">{label}</span>
      <input type="time" value={value} onChange={(e) => onChange(e.target.value)} className="num w-full bg-transparent text-[17px] font-semibold text-text outline-none" />
    </label>
  );
}
