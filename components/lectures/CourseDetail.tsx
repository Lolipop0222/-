"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, ArrowLeft, Link2, Minus, Pencil, Plus, Trash2, Unlink } from "lucide-react";
import { BurnUp, CountBars, ProgressMosaic, ProgressRing, WeekdayCount, WeeklyPace } from "@/components/lectures/LectureCharts";
import { Badge, Card, ErrorText } from "@/components/ui";
import { hm } from "@/lib/format";
import {
  addLectures,
  courseStats,
  dayToYmd,
  deleteCourse,
  loadCourseTasks,
  mosaicCells,
  weeklyCourse,
  mdOf,
  paceText,
  setDayCount,
  setSessionCourse,
  updateCourse,
  weekdayName,
  ymdToDay,
  type Course,
  type CourseTask,
  type LectureLog,
} from "@/lib/lectures";
import { kstDayNo } from "@/lib/stats";
import type { StudySession } from "@/lib/study";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { koreanError } from "@/lib/supabase";

const KST = 9 * 3600_000;
const STATUS_TONE = { live: "bg-live-soft text-live", warn: "bg-warn-soft text-warn", danger: "bg-danger-soft text-danger", accent: "bg-accent-soft text-accent" } as const;
const timeOf = (iso: string) => new Date(Date.parse(iso) + KST).toISOString().slice(11, 16);

/**
 * 인강 커리 하나 — 진도·오늘 기록·완강 예상·목표 대비·그래프·날짜별 기록·인강 기록 잇기·관리.
 * 숫자는 lib/lectures.ts courseStats.
 */
export default function CourseDetail({
  course,
  logs,
  sessions,
  today,
  onBack,
  onEdit,
  onChanged,
  setLogs,
}: {
  course: Course;
  logs: LectureLog[];
  sessions: StudySession[];
  today: number;
  onBack: () => void;
  onEdit: () => void;
  onChanged: () => Promise<void>;
  setLogs: (f: (l: LectureLog[]) => LectureLog[]) => void;
}) {
  const st = useMemo(() => courseStats(course, logs, sessions, today), [course, logs, sessions, today]);
  const color = SUBJECT_COLOR[course.subject];
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [otherDay, setOtherDay] = useState(dayToYmd(today - 1));
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [tasks, setTasks] = useState<CourseTask[] | null>(null);
  useEffect(() => {
    let alive = true;
    loadCourseTasks(course.id).then((t) => alive && setTasks(t));
    return () => {
      alive = false;
    };
  }, [course.id]);
  const taskSec = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of sessions) if (s.task_id && s.ended_at && (s.duration ?? 0) <= 14400) m.set(s.task_id, (m.get(s.task_id) ?? 0) + (s.duration ?? 0));
    return m;
  }, [sessions]);

  async function change(day: string, n: number) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await addLectures(logs, course.id, day, n);
      setLogs((l) => {
        const rest = l.filter((x) => !(x.course_id === course.id && x.day === day));
        return next > 0 ? [...rest, { course_id: course.id, day, count: next }] : rest;
      });
    } catch (e) {
      setError(koreanError(e));
    } finally {
      setBusy(false);
    }
  }

  async function setCount(day: string, n: number) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await setDayCount(course.id, day, n);
      setLogs((l) => {
        const rest = l.filter((x) => !(x.course_id === course.id && x.day === day));
        return n > 0 ? [...rest, { course_id: course.id, day, count: n }] : rest;
      });
    } catch (e) {
      setError(koreanError(e));
    } finally {
      setBusy(false);
    }
  }

  async function link(s: StudySession, on: boolean) {
    setError(null);
    try {
      const ok = await setSessionCourse(s.id, on ? course.id : null);
      if (!ok) setError("이 기록은 이을 수 없어요 (같은 과목의 인강 기록만 돼요)");
      await onChanged();
    } catch (e) {
      setError(koreanError(e));
    }
  }

  async function archive() {
    try {
      await updateCourse(course.id, { archived: !course.archived });
      await onChanged();
    } catch (e) {
      setError(koreanError(e));
    }
  }

  async function remove() {
    if (!confirm(`「${course.title}」 커리를 지울까요? 들은 강의 기록도 지워져요. (인강 공부 시간 기록은 남아요)`)) return;
    try {
      await deleteCourse(course.id);
      onBack();
      await onChanged();
    } catch (e) {
      setError(koreanError(e));
    }
  }

  const todayYmd = dayToYmd(today);
  const myLogs = logs.filter((l) => l.course_id === course.id).sort((a, b) => b.day.localeCompare(a.day));
  const linked = sessions.filter((s) => s.course_id === course.id).sort((a, b) => b.started_at.localeCompare(a.started_at));
  const unlinked = sessions
    .filter((s) => !s.course_id && s.subject === course.subject && s.ended_at && kstDayNo(Date.parse(s.started_at)) >= today - 13)
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
  const otherCount = logs.find((l) => l.course_id === course.id && l.day === otherDay)?.count ?? 0;
  const finished = st.remaining === 0;

  // 목표 대비 한 줄
  let status: { tone: "live" | "warn" | "danger" | "accent"; text: string } | null = null;
  if (finished) status = { tone: "live", text: `완강했어요! 🎉 ${st.etaDay !== null ? `${mdOf(st.etaDay)}에 끝났어요` : ""}` };
  else if (st.targetDay !== null) {
    if (st.daysLeft !== null && st.daysLeft <= 0) status = { tone: "danger", text: `목표일(${mdOf(st.targetDay)})이 지났어요. 남은 ${st.remaining}강` };
    else if (st.slack === null) status = { tone: "accent", text: `목표일 ${mdOf(st.targetDay)}까지 하루 ${paceText(st.neededPace ?? 0)}강씩 들으면 돼요` };
    else if (st.slack >= 3) status = { tone: "live", text: `지금 속도면 목표보다 ${st.slack}일 빨리 끝나요 · 하루 ${paceText(st.neededPace ?? 0)}강이면 충분해요` };
    else if (st.slack >= 0) status = { tone: "accent", text: `지금 속도면 목표일에 딱 맞춰 끝나요 · 하루 ${paceText(st.neededPace ?? 0)}강 유지` };
    else status = { tone: "warn", text: `지금 속도면 목표보다 ${-st.slack}일 늦어요 · 하루 ${paceText(st.neededPace ?? 0)}강으로 올려야 해요` };
  }

  return (
    <>
      <header className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 bg-bg/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-lg">
        <button type="button" onClick={onBack} aria-label="인강 목록으로" className="grid size-10 place-items-center rounded-full text-muted active:bg-surface-2">
          <ArrowLeft size={22} />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[17px] font-semibold">{course.title}</h1>
        <button type="button" onClick={onEdit} aria-label="커리 고치기" className="grid size-10 place-items-center rounded-full text-muted active:bg-surface-2">
          <Pencil size={19} />
        </button>
      </header>
      <div className="space-y-4 px-5 pb-10 pt-1">
        {error && <ErrorText>{error}</ErrorText>}

        {/* 진도 */}
        <Card className="flex items-center gap-4">
          <ProgressRing pct={st.pct} color={color} size={118} label={`${Math.floor(st.pct)}%`} sub={`${st.done}/${course.total}강`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-1">
              <span className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-on-subject" style={{ background: color }}>
                {course.subject}
              </span>
              {course.detail && <Badge>{course.detail}</Badge>}
              {course.archived && <Badge tone="warn">보관함</Badge>}
            </div>
            {course.teacher && <p className="mt-1.5 truncate text-[13px] text-muted">{course.teacher} 선생님</p>}
            <p className="mt-1 text-[22px] font-bold leading-tight">{finished ? "완강" : `남은 ${st.remaining}강`}</p>
            <p className="mt-0.5 text-[12px] text-faint">
              {course.base_count > 0 ? `등록 전 ${course.base_count}강 · ` : ""}
              {st.linkedSec > 0 ? `인강 ${hm(st.linkedSec)}` : "인강 시간 0분"}
            </p>
          </div>
        </Card>
        {status && <p className={`rounded-xl px-3.5 py-2.5 text-[13px] font-medium ${STATUS_TONE[status.tone]}`}>{status.text}</p>}

        {/* 오늘 기록 */}
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[15px] font-bold">오늘 들은 강의</p>
              <p className="text-[12px] text-muted">{mdOf(today)} ({weekdayName(today)})</p>
            </div>
            <Stepper value={st.todayCount} onMinus={() => change(todayYmd, -1)} onPlus={() => change(todayYmd, 1)} busy={busy} max={finished} />
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                disabled={busy || st.remaining < n}
                onClick={() => change(todayYmd, n)}
                className="h-11 rounded-xl bg-accent text-[15px] font-bold text-bg active:scale-[0.98] disabled:opacity-30"
              >
                +{n}강
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
            <span className="shrink-0 text-[12px] text-muted">다른 날</span>
            <input
              type="date"
              value={otherDay}
              max={dayToYmd(today - 1)}
              onChange={(e) => e.target.value && setOtherDay(e.target.value)}
              className="num h-9 min-w-[8.5rem] flex-1 rounded-lg border border-line bg-surface px-2 text-[13px] outline-none focus:border-accent"
            />
            <Stepper value={otherCount} onMinus={() => setCount(otherDay, otherCount - 1)} onPlus={() => setCount(otherDay, otherCount + 1)} busy={busy} max={finished} small />
          </div>
        </Card>

        {/* 숫자 */}
        <div className="grid grid-cols-2 gap-2.5">
          <Kpi
            label="예상 완강일"
            value={finished ? "완강" : st.etaDay !== null ? mdOf(st.etaDay) : "-"}
            hint={finished ? "" : st.etaDays !== null ? `이 속도로 ${st.etaDays}일 뒤 (${st.paceBasis} 기준)` : "기록이 쌓이면 계산돼요"}
          />
          <Kpi label="하루 평균" value={`${paceText(st.pace7)}강`} hint={`최근 7일 · 전체 평균 ${paceText(st.paceAll)}강`} />
          <Kpi
            label="남은 강의"
            value={`${st.remaining}강`}
            hint={st.remainingSec !== null && st.remainingSec > 0 ? `약 ${hm(st.remainingSec)} 남음 (실제 1강 시간으로)` : finished ? "다 들었어요" : "플래너로 공부하면 남은 시간도 보여요"}
          />
          <Kpi label="들은 시간" value={hm(st.linkedSec)} hint={st.linkedSessions ? `인강 기록 ${st.linkedSessions}번 (플래너·타이머)` : "플래너 과제에 이 커리를 달고 공부해요"} />
          <Kpi label="1강 평균" value={st.secPerLecture ? hm(st.secPerLecture) : "-"} hint={st.secPerLecture ? "그날 들은 시간 ÷ 그날 들은 강 수" : "시간이 쌓이면 계산돼요"} />
          <Kpi label="공부한 날" value={`${st.activeDays}일`} hint={st.streak ? `${st.streak}일 연속 듣는 중` : `시작 ${mdOf(ymdToDay(course.start_date))}`} />
          <Kpi label="이번 주" value={`${st.weekCount}강`} hint="월요일부터" />
          <Kpi label="최고 기록" value={st.bestDay ? `${st.bestDay.count}강` : "-"} hint={st.bestDay ? mdOf(st.bestDay.day) : ""} />
        </div>

        <ChartCard title="진도 모자이크" note={`칸 하나 = 1강 · 색 덩어리 = 같은 날 들은 강${course.base_count ? " · 옅은 칸 = 등록 전" : ""} · 반짝이는 칸 = 다음 강`}>
          <ProgressMosaic cells={mosaicCells(course, logs)} color={color} today={today} />
        </ChartCard>

        <ChartCard title="진도 그래프" note="실선 = 지금까지 · 점선 = 이 속도로 들었을 때">
          <BurnUp cumulative={st.cumulative} total={course.total} today={today} etaDay={finished ? null : st.etaDay} targetDay={st.targetDay} color={color} />
        </ChartCard>
        <ChartCard title="주별 페이스" note={st.neededPace !== null && Number.isFinite(st.neededPace) ? "최근 8주 · 주황 점선 = 목표일에 맞추려면 한 주에 들어야 할 강 수" : "최근 8주 · 한 주에 들은 강 수"}>
          <WeeklyPace weeks={weeklyCourse(course, logs, today, 8)} needed={!finished && st.neededPace !== null && Number.isFinite(st.neededPace) ? st.neededPace * 7 : null} color={color} />
        </ChartCard>

        <ChartCard title="날짜별 들은 강의" note="최근 4주 · 점선은 평균">
          <CountBars days={st.daily.map((d) => ({ day: d.day, total: d.count }))} today={today} color={color} />
        </ChartCard>
        <ChartCard title="요일별 평균" note="이 커리를 시작한 뒤 요일마다 평균 몇 강">
          <WeekdayCount avgs={st.weekdayAvg} color={color} />
        </ChartCard>

        {/* 날짜별 기록 */}
        <Card>
          <p className="text-[15px] font-bold">기록</p>
          {myLogs.length === 0 ? (
            <p className="mt-2 text-[13px] text-faint">아직 기록이 없어요. 들은 날 「+1강」을 눌러 주세요.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {(showAllLogs ? myLogs : myLogs.slice(0, 7)).map((l) => {
                const d = ymdToDay(l.day);
                return (
                  <li key={l.day} className="flex items-center gap-2 py-2">
                    <span className="num flex-1 text-[13px]">
                      {mdOf(d)} <span className="text-faint">({weekdayName(d)})</span>
                    </span>
                    <Stepper value={l.count} onMinus={() => setCount(l.day, l.count - 1)} onPlus={() => setCount(l.day, l.count + 1)} busy={busy} max={finished} small />
                  </li>
                );
              })}
            </ul>
          )}
          {myLogs.length > 7 && (
            <button type="button" onClick={() => setShowAllLogs((v) => !v)} className="mt-1 text-[12px] font-semibold text-muted underline underline-offset-2">
              {showAllLogs ? "접기" : `전체 ${myLogs.length}일 보기`}
            </button>
          )}
        </Card>

        {/* 플래너 과제 */}
        <Card>
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold">플래너 과제</p>
            <Link href="/planner" className="text-[12px] font-semibold text-accent">
              플래너 열기
            </Link>
          </div>
          <p className="mt-0.5 text-[12px] leading-relaxed text-muted">플래너에서 과제를 적을 때 「인강 커리」로 이 커리를 고르면, 그 과제로 공부한 시간이 여기 인강 시간으로 쌓여요.</p>
          {tasks && tasks.length > 0 ? (
            <ul className="mt-2 divide-y divide-line">
              {tasks.slice(0, 10).map((t) => {
                const d = ymdToDay(t.task_date);
                const sec = taskSec.get(t.id) ?? 0;
                return (
                  <li key={t.id} className="flex items-center gap-2 py-2">
                    <span className={`size-2 shrink-0 rounded-full ${t.done ? "" : "border border-faint"}`} style={t.done ? { background: color } : undefined} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[13px] ${t.done ? "text-muted line-through" : ""}`}>{t.title}</span>
                      <span className="num block text-[11px] text-faint">
                        {mdOf(d)} ({weekdayName(d)})
                      </span>
                    </span>
                    <span className="num shrink-0 text-[13px] font-semibold">{sec ? hm(sec) : "-"}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            tasks && <p className="mt-2 text-[13px] text-faint">아직 이 커리로 적은 과제가 없어요.</p>
          )}
        </Card>

        {/* 인강 기록 잇기 */}
        <Card>
          <p className="text-[15px] font-bold">인강 공부 기록</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-muted">플래너 과제·타이머·직접 입력으로 이 커리에 이어진 인강 기록이에요. 안 이어진 기록은 「잇기」로 붙여요.</p>
          {linked.length > 0 && (
            <ul className="mt-2 divide-y divide-line">
              {linked.slice(0, 10).map((s) => (
                <SessionRow key={s.id} s={s} action={<IconBtn label="잇기 풀기" onClick={() => link(s, false)} icon={<Unlink size={15} />} />} />
              ))}
            </ul>
          )}
          {unlinked.length > 0 && (
            <>
              <p className="mt-3 text-[12px] font-semibold text-muted">최근 2주 · 아직 안 이은 {course.subject} 인강 기록</p>
              <ul className="mt-1 divide-y divide-line">
                {unlinked.slice(0, 10).map((s) => (
                  <SessionRow
                    key={s.id}
                    s={s}
                    action={
                      <button type="button" onClick={() => link(s, true)} className="flex shrink-0 items-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[12px] font-semibold text-accent">
                        <Link2 size={13} /> 잇기
                      </button>
                    }
                  />
                ))}
              </ul>
            </>
          )}
          {linked.length === 0 && unlinked.length === 0 && <p className="mt-2 text-[13px] text-faint">이 커리를 단 플래너 과제로 공부하면 자동으로 이어져요.</p>}
        </Card>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={archive} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-surface-2 text-[13px] font-semibold text-muted">
            {course.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />} {course.archived ? "다시 꺼내기" : "보관하기"}
          </button>
          <button type="button" onClick={remove} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-danger-soft text-[13px] font-semibold text-danger">
            <Trash2 size={16} /> 커리 지우기
          </button>
        </div>
      </div>
    </>
  );
}

function Stepper({ value, onMinus, onPlus, busy, max, small }: { value: number; onMinus: () => void; onPlus: () => void; busy: boolean; max: boolean; small?: boolean }) {
  const b = `grid ${small ? "size-8" : "size-10"} place-items-center rounded-full bg-surface-2 text-muted active:scale-95 disabled:opacity-30`;
  return (
    <div className="flex shrink-0 items-center gap-2">
      <button type="button" aria-label="1강 빼기" onClick={onMinus} disabled={busy || value <= 0} className={b}>
        <Minus size={small ? 14 : 16} />
      </button>
      <span className={`num ${small ? "w-10 text-[14px]" : "w-12 text-[20px]"} text-center font-bold`}>{value}강</span>
      <button type="button" aria-label="1강 더하기" onClick={onPlus} disabled={busy || max} className={b}>
        <Plus size={small ? 14 : 16} />
      </button>
    </div>
  );
}

function SessionRow({ s, action }: { s: StudySession; action: ReactNode }) {
  const d = kstDayNo(Date.parse(s.started_at));
  return (
    <li className="flex items-center gap-2 py-2">
      <span className="min-w-0 flex-1">
        <span className="num block text-[13px]">
          {mdOf(d)} {timeOf(s.started_at)}~{s.ended_at ? timeOf(s.ended_at) : ""}
        </span>
        <span className="block truncate text-[11px] text-muted">
          {s.detail ?? s.subject}
          {s.manual ? " · 직접 입력" : " · 타이머"}
        </span>
      </span>
      <span className="num shrink-0 text-[13px] font-semibold">{hm(s.duration ?? 0)}</span>
      {action}
    </li>
  );
}

function IconBtn({ label, onClick, icon }: { label: string; onClick: () => void; icon: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="grid size-8 shrink-0 place-items-center rounded-full text-faint active:bg-surface-2">
      {icon}
    </button>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card flush className="min-w-0 p-3.5">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="num mt-0.5 truncate text-[19px] font-bold">{value}</p>
      {hint && <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-faint">{hint}</p>}
    </Card>
  );
}

function ChartCard({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="text-[15px] font-bold">{title}</h2>
      {note && <p className="mb-2 mt-0.5 text-[12px] text-muted">{note}</p>}
      {children}
    </Card>
  );
}
