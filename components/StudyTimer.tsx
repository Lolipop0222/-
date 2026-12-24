"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { MonitorPlay, PenLine, Play, Square } from "lucide-react";
import { ThemeIcon } from "@/lib/themeIcons";
import { useAuth } from "@/components/AuthProvider";
import { useTheme } from "@/components/ThemeProvider";
import TimerScene, { HourMarks, hasTimerScene } from "@/components/TimerScene";
import { useStudy } from "@/components/StudyProvider";
import { kstToday } from "@/lib/dday";
import { hm, hms } from "@/lib/format";
import { ETC, RANKED_SUBJECTS, SUBJECTS, SUBJECT_COLOR, canLecture, detailsFor, missingTrackFor, type Subject } from "@/lib/subjects";
import { usePlanner } from "@/lib/usePlanner";
import { canTellScreenOff } from "@/lib/screenAway";
import { addLectures, loadLogs, useActiveCourses } from "@/lib/lectures";

/**
 * 공부 타이머. 시작·정지는 서버 시각으로 기록된다 (components/StudyProvider.tsx).
 * 배경은 검정, 숫자는 흰색으로 크게 — 자습실에서 어둡게 쓰는 화면.
 */
const noSub = () => () => {};

export default function StudyTimer() {
  const study = useStudy();
  // 안드로이드 APK(새 버전)만 화면 꺼짐을 가린다 — 서버 렌더에서는 false
  const screenOk = useSyncExternalStore(noSub, canTellScreenOff, () => false);
  const auth = useAuth();
  const { theme } = useTheme();
  const scene = hasTimerScene(theme); // 과목 테마면 그 과목다운 시계 판
  const track = auth.status === "ready" ? auth.profile.track ?? null : null;
  const grade = auth.status === "ready" ? auth.profile.grade : null;
  const [picked, setPicked] = useState<Subject>("수학");
  const [pickedDetail, setPickedDetail] = useState<string | null>(null); // 세부 항목 (계열에 따라 목록이 다름)
  const [pickedLecture, setPickedLecture] = useState(false); // 인강 — 공부 합계·순위 제외
  const [taskId, setTaskId] = useState<string | null>(null); // 연결할 플래너 과제
  const [courseId, setCourseId] = useState<string | null>(null); // 인강을 이어 붙일 커리 (인강 탭, lib/lectures.ts)
  const [askCourse, setAskCourse] = useState<string | null>(null); // 방금 끝낸 인강 → "몇 강 들었나요?"
  const [asked, setAsked] = useState<string | null>(null);
  const courses = useActiveCourses();
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setToday(kstToday()), 0);
    return () => clearTimeout(id);
  }, []);
  const planner = usePlanner(today);
  const openTasks = planner.tasks.filter((t) => !t.done || t.id === taskId);
  const runningTask = planner.tasks.find((t) => t.id === study.running?.task_id);
  const subject = study.running?.subject ?? picked;
  const detail = study.running ? study.running.detail : pickedDetail;
  const lecture = study.running ? study.running.lecture : pickedLecture;
  const running = !!study.running;
  const details = detailsFor(grade, track, picked); // 학년(2학년은 계열까지)에 따라 다르다
  // 2학년인데 계열을 아직 안 골라서 세부 항목이 덜 나오면 안내
  const needTrack = missingTrackFor(grade, track, picked);

  function pickSubject(s: Subject) {
    setPicked(s);
    setPickedDetail(null);
    setCourseId(null);
    if (!canLecture(s)) setPickedLecture(false);
  }

  // 홈 화면 「빠른 시작」 위젯 (2026-12-06): 앱이 꺼져 있었으면 /timer?start=과목, 켜져 있었으면 NativeBridge가 맡겨 둔 과목
  const [quick, setQuick] = useState<string | null>(null);
  useEffect(() => {
    const take = () => {
      const w = window as Window & { __dpPendingStart?: string | null };
      let s = w.__dpPendingStart ?? null;
      w.__dpPendingStart = null;
      const url = new URL(location.href);
      if (url.searchParams.has("start")) {
        s = s ?? url.searchParams.get("start");
        url.searchParams.delete("start");
        history.replaceState(history.state, "", url.pathname + url.search);
      }
      if (s) setQuick(s);
    };
    const id = setTimeout(take, 0);
    window.addEventListener("dp-quick-start", take);
    return () => {
      clearTimeout(id);
      window.removeEventListener("dp-quick-start", take);
    };
  }, []);
  useEffect(() => {
    if (!quick || !study.ready || study.busy) return;
    const id = setTimeout(() => {
      setQuick(null);
      const s = (RANKED_SUBJECTS as readonly string[]).includes(quick) ? (quick as Subject) : null;
      if (!s) return;
      if (study.running) return; // 이미 공부 중이면 그대로 (실수로 눌러도 기록이 끊기지 않게)
      pickSubject(s);
      setTaskId(null);
      study.start(s, {});
    }, 0);
    return () => clearTimeout(id);
  });

  const subjectCourses = courses.filter((c) => c.subject === picked);
  const pickedCourse = pickedLecture ? (subjectCourses.find((c) => c.id === courseId) ?? null) : null;
  const askedCourse = courses.find((c) => c.id === askCourse) ?? null;
  const runningCourse = courses.find((c) => c.id === study.running?.course_id) ?? null;

  async function stop() {
    const r = study.running;
    await study.stop();
    if (r?.lecture && r.course_id) {
      setAskCourse(r.course_id);
      setAsked(null);
    }
  }

  async function logLectures(n: number) {
    if (!askCourse) return;
    try {
      const day = kstToday();
      await addLectures(await loadLogs(), askCourse, day, n);
      setAsked(`${n}강 기록했어요`);
    } catch {
      setAsked("기록하지 못했어요 — 인강 탭에서 적어 주세요");
    }
    setTimeout(() => setAskCourse(null), 1800);
  }

  function pickTask(id: string | null) {
    setTaskId(id);
    const t = planner.tasks.find((x) => x.id === id);
    if (t?.subject) {
      // 과제의 과목·세부 항목·인강으로 맞춘다
      setPicked(t.subject);
      setPickedDetail(t.detail ?? null);
      setPickedLecture(!!t.lecture && canLecture(t.subject));
      setCourseId(t.course_id ?? null); // 커리를 단 과제면 그 커리로 (기록은 서버가 과제를 보고 잇는다)
    }
  }

  return (
    <section className="bg-stage text-stage-text px-5 pb-8 pt-[calc(env(safe-area-inset-top)+20px)]">
      <div className="flex items-center justify-between">
        <h1 className="text-[17px] font-semibold text-muted">일품타</h1>
        <Link href="/planner" className="ml-auto mr-2 flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-semibold text-muted">
          <ThemeIcon slot="planner" size={14} /> 플래너
        </Link>
        {running && (
          <span className="flex items-center gap-1.5 rounded-full bg-live-soft px-2.5 py-1 text-[12px] font-semibold text-live">
            <span className="live-dot size-1.5 rounded-full bg-live" />
            공부 중
          </span>
        )}
      </div>

      {/* 과제 연결 (플래너 TASKS) — 고르면 그 과제의 과목으로 맞춰진다 */}
      {!running && openTasks.length > 0 && (
        <div className="no-scrollbar -mx-5 mt-5 flex gap-2 overflow-x-auto px-5">
          <TaskChip active={taskId === null} onClick={() => pickTask(null)} label="과제 없이" />
          {openTasks.map((t) => (
            <TaskChip key={t.id} active={taskId === t.id} onClick={() => pickTask(t.id)} label={t.title} color={t.subject ? SUBJECT_COLOR[t.subject] : undefined} />
          ))}
        </div>
      )}

      {/* 과목 선택 (공부 중에는 바꿀 수 없다) */}
      <div className="mt-5 grid grid-cols-4 gap-2">
        {SUBJECTS.map((s) => {
          const active = s === subject;
          return (
            <button
              key={s}
              disabled={running || study.busy}
              onClick={() => pickSubject(s)}
              className={`rounded-full border py-2 text-[14px] font-semibold transition-colors ${
                active ? "border-transparent text-on-subject" : "border-line text-muted disabled:opacity-30"
              }`}
              style={active ? { background: SUBJECT_COLOR[s] } : undefined}
            >
              {s}
            </button>
          );
        })}
      </div>

      {/* 세부 항목 + 인강 (공부 중에는 바꿀 수 없다) */}
      {!running && (details.length > 0 || canLecture(picked) || needTrack) && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="세부 항목">
          {details.map((d) => {
            const on = pickedDetail === d;
            return (
              <button
                key={d}
                type="button"
                disabled={study.busy}
                aria-pressed={on}
                onClick={() => setPickedDetail(on ? null : d)}
                className={`rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition-colors ${on ? "border-transparent text-on-subject" : "border-line text-muted"}`}
                style={on ? { background: SUBJECT_COLOR[picked] } : undefined}
              >
                {d}
              </button>
            );
          })}
          {canLecture(picked) && (
            <button
              type="button"
              disabled={study.busy}
              aria-pressed={pickedLecture}
              onClick={() => setPickedLecture((v) => !v)}
              className={`lecture-chip flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold ${pickedLecture ? "border-text text-text" : "border-dashed border-line text-muted"}`}
              style={pickedLecture ? ({ "--chip": SUBJECT_COLOR[picked] } as CSSProperties) : undefined}
            >
              <MonitorPlay size={13} /> 인강
            </button>
          )}
          {needTrack && (
            <Link href="/me/track" className="rounded-lg px-2 py-1.5 text-[12px] font-semibold text-accent underline underline-offset-2">
              계열을 고르면 세부 과목이 나와요
            </Link>
          )}
        </div>
      )}
      {/* 인강이면 커리 고르기 (인강 탭에서 등록한 커리 — 들은 시간이 그 커리에 쌓인다) */}
      {!running && pickedLecture && canLecture(picked) && subjectCourses.length > 0 && (
        <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5" aria-label="커리">
          <TaskChip active={courseId === null} onClick={() => setCourseId(null)} label="커리 없이" />
          {subjectCourses.map((c) => (
            <TaskChip
              key={c.id}
              active={courseId === c.id}
              onClick={() => {
                setCourseId(c.id);
                if (c.detail) setPickedDetail(c.detail);
              }}
              label={c.title}
              color={SUBJECT_COLOR[c.subject]}
            />
          ))}
        </div>
      )}
      {!running && pickedLecture && canLecture(picked) && (
        <p className="mt-2 text-[12px] text-faint">
          인강은 TIMETABLE에 표시되고 레벨 경험치에 들어가요. 총 공부 시간·순위에는 안 들어가요.{" "}
          <Link href="/lectures" className="font-semibold text-muted underline underline-offset-2">
            인강 탭
          </Link>
        </p>
      )}

      {/* 큰 숫자 */}
      <div className={`${scene ? "pb-6 pt-5" : "py-12"} text-center`}>
        <p className="text-[14px] font-medium" style={{ color: SUBJECT_COLOR[subject] }}>
          {subject}
          {detail && <span> · {detail}</span>}
          {lecture && <span className="text-muted"> · 인강</span>}
          {running && runningTask && <span className="text-muted"> · {runningTask.title}</span>}
          {running && runningCourse && <span className="text-muted"> · {runningCourse.title}</span>}
        </p>
        {scene ? (
          <>
            <div className="relative mx-auto mt-3 aspect-square w-[min(256px,66vw)]">
              <TimerScene theme={theme} sec={study.elapsed} running={running} />
              {running && <span key={study.running?.id} className="ts-burst" aria-hidden />}
              <div className="absolute inset-0 grid place-items-center">
                <p className="ts-digits num rounded-2xl bg-stage/85 px-3 py-1 text-[clamp(32px,10.4vw,42px)] font-bold leading-none text-stage-text">{hms(study.elapsed)}</p>
              </div>
            </div>
            <HourMarks theme={theme} hours={Math.floor(study.elapsed / 3600)} />
          </>
        ) : (
          <p className="num mt-2 text-[64px] font-bold leading-none text-stage-text">{hms(study.elapsed)}</p>
        )}
        <p className="mt-4 flex items-center justify-center gap-1 text-[13px] text-faint">
          <ThemeIcon slot="away" size={14} /> 이탈 {running ? study.awayCount : 0}회 · 30초 넘게 벗어나면 자동 정지
        </p>
        {screenOk && <p className="mt-1 text-center text-[12px] text-faint">화면만 끄는 건 괜찮아요 — 꺼 둔 동안에도 시간이 흘러요</p>}
      </div>

      {subject === ETC && (
        <p className="mb-4 text-center text-[12px] text-faint">
          기타는 순위·공부 합계에 안 들어가요 ·{" "}
          <Link href="/timer/etc" className="font-semibold text-muted underline underline-offset-2">
            기타 기록 보기·고치기
          </Link>
        </p>
      )}
      {study.notice && <p className="mb-4 rounded-xl bg-warn-soft px-4 py-3 text-center text-[13px] text-warn">{study.notice}</p>}

      {/* 시작 / 정지 */}
      <div className="flex justify-center">
        {running ? (
          <button
            onClick={stop}
            disabled={study.busy}
            aria-label="정지"
            className="timer-btn is-stop grid size-24 place-items-center rounded-full bg-danger text-bg shadow-[0_0_0_10px_var(--danger-soft)] active:scale-95 disabled:opacity-50"
          >
            <Square size={30} fill="currentColor" />
          </button>
        ) : (
          <button
            onClick={() =>
              study.start(picked, {
                taskId,
                detail: details.includes(pickedDetail ?? "") ? pickedDetail : null,
                lecture: pickedLecture && canLecture(picked),
                courseId: pickedCourse?.id ?? null,
              })
            }
            disabled={study.busy || !study.ready}
            aria-label="시작"
            className="timer-btn is-start grid size-24 place-items-center rounded-full bg-text text-bg shadow-[0_0_0_10px_color-mix(in_srgb,var(--text)_10%,transparent)] active:scale-95 disabled:opacity-50"
          >
            <Play size={34} fill="currentColor" className="ml-1" />
          </button>
        )}
      </div>

      {/* 방금 끝낸 인강 → 그 커리에 몇 강 들었는지 */}
      {!running && askedCourse && (
        <div className="mt-6 rounded-2xl border border-line bg-surface p-4 text-center">
          {asked ? (
            <p className="text-[14px] font-semibold text-live">{asked}</p>
          ) : (
            <>
              <p className="text-[14px] font-semibold text-text">「{askedCourse.title}」 몇 강 들었나요?</p>
              <div className="mt-3 grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4].map((n) => (
                  <button key={n} type="button" onClick={() => logLectures(n)} className="h-10 rounded-xl bg-accent text-[14px] font-bold text-bg active:scale-95">
                    {n}강
                  </button>
                ))}
                <button type="button" onClick={() => setAskCourse(null)} className="h-10 rounded-xl bg-surface-2 text-[12px] font-semibold text-muted">
                  나중에
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* 전자기기 금지인 야자 시간 — 끝나고 시간을 직접 적는다 (2026-11-22) */}
      {!running && (
        <Link href="/timer/manual" className="mx-auto mt-6 flex w-fit items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-muted active:bg-surface-2">
          <PenLine size={15} className="text-accent" /> 휴대폰 없이 공부했나요? 시간 직접 입력
        </Link>
      )}

      {/* 오늘 / 이번 주 */}
      <div className="mt-8 grid grid-cols-2 divide-x divide-line rounded-2xl bg-surface">
        <div className="p-4 text-center">
          <p className="text-[12px] text-muted">오늘 총 공부</p>
          <p className="num mt-1 text-[18px] font-bold">{hm(study.summary.todaySec)}</p>
        </div>
        <div className="p-4 text-center">
          <p className="text-[12px] text-muted">이번 주 총합</p>
          <p className="num mt-1 text-[18px] font-bold">{hm(study.summary.weekSec)}</p>
        </div>
      </div>

      {/* 오늘 과목별 */}
      <ul className="mt-3 grid grid-cols-4 gap-2 text-center">
        {SUBJECTS.map((s) => (
          <li key={s} className="rounded-xl bg-surface px-1 py-2.5">
            <p className="text-[11px] font-semibold" style={{ color: SUBJECT_COLOR[s] }}>
              {s}
            </p>
            <p className="num mt-0.5 text-[12px] text-muted">{shortHm(study.summary.todayBySubject[s])}</p>
          </li>
        ))}
        <li className="rounded-xl bg-surface px-1 py-2.5" title="인강은 총 공부 시간에 들어가지 않아요">
          <p className="flex items-center justify-center gap-0.5 text-[11px] font-semibold text-muted">
            <MonitorPlay size={11} /> 인강
          </p>
          <p className="num mt-0.5 text-[12px] text-faint">{shortHm(study.summary.todayLectureSec)}</p>
        </li>
      </ul>
    </section>
  );
}

function TaskChip({ active, onClick, label, color }: { active: boolean; onClick: () => void; label: string; color?: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex max-w-[180px] shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-[13px] font-medium ${
        active ? "border-accent bg-accent-soft text-text" : "border-line text-muted"
      }`}
    >
      {color && <span className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />}
      <span className="truncate">{label}</span>
    </button>
  );
}

/** 5400 → "1:30", 300 → "5분", 0 → "-" */
function shortHm(sec: number) {
  if (sec < 60) return "-";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, "0")}` : `${m}분`;
}
