"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, Plus } from "lucide-react";
import { AppLoader } from "@/components/BrandLoader";
import CourseDetail from "@/components/lectures/CourseDetail";
import CourseForm from "@/components/lectures/CourseForm";
import { BalanceMirror, CountBars, CourseRace, LectureGrass, ProgressRing } from "@/components/lectures/LectureCharts";
import { HourClock, SubjectDonut } from "@/components/stats/Charts";
import { Card, ErrorText, PageHeader } from "@/components/ui";
import { useChartTheme } from "@/lib/chartTheme";
import { hm } from "@/lib/format";
import {
  addLectures,
  courseStats,
  dayToYmd,
  isLecturesMissing,
  lectureDaily,
  lectureHours,
  loadCourses,
  loadLectureSessions,
  loadLogs,
  mdOf,
  overallStats,
  paceText,
  weeklyBalance,
  ymdToDay,
  type Course,
  type LectureLog,
} from "@/lib/lectures";
import { chronotype, kstDayNo } from "@/lib/stats";
import { loadSessionsSince, type StudySession } from "@/lib/study";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { koreanError } from "@/lib/supabase";
import { ThemeIcon } from "@/lib/themeIcons";

const DAY = 86_400_000;
type View = { kind: "list" } | { kind: "course"; id: string } | { kind: "new" } | { kind: "edit"; id: string };

/** 주소 ?c=<id> / ?new=1 / ?edit=<id> — 안드로이드 뒤로 가기로 목록에 돌아오게 history에 남긴다 */
function readView(): View {
  const q = new URLSearchParams(window.location.search);
  if (q.get("new")) return { kind: "new" };
  if (q.get("edit")) return { kind: "edit", id: q.get("edit")! };
  if (q.get("c")) return { kind: "course", id: q.get("c")! };
  return { kind: "list" };
}
const viewUrl = (v: View) => (v.kind === "list" ? window.location.pathname : v.kind === "new" ? "?new=1" : v.kind === "edit" ? `?edit=${v.id}` : `?c=${v.id}`);

/**
 * 인강 탭 (2026-12-06, supabase/parts/12-lectures.sql) — 내가 타는 커리를 등록하고, 날마다 들은 강 수를 기록하면
 * 진도·하루 평균·예상 완강일·목표 대비·들은 시간 등을 보여 준다. 인강 시간은 순위·순공에는 안 들어가고 레벨에는 들어간다.
 */
export default function LecturesPage() {
  const [today, setToday] = useState<number | null>(null);
  const [view, setView] = useState<View>({ kind: "list" });
  const depth = useRef(0); // 이 화면 안에서 pushState 한 횟수
  const [data, setData] = useState<{ courses: Course[]; logs: LectureLog[]; sessions: StudySession[]; study: StudySession[] } | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (t: number) => {
    try {
      // study = 최근 8주 모든 공부 기록 (순공 vs 인강 비교용)
      const [courses, logs, sessions, study] = await Promise.all([
        loadCourses(),
        loadLogs(),
        loadLectureSessions((t - 400) * DAY - 9 * 3600_000),
        loadSessionsSince((t - 7 * 8) * DAY - 9 * 3600_000).catch(() => [] as StudySession[]),
      ]);
      setData({ courses, logs, sessions, study });
      setError(null);
    } catch (e) {
      if (isLecturesMissing(e)) setMissing(true);
      else setError(koreanError(e));
      setData({ courses: [], logs: [], sessions: [], study: [] });
    }
  }, []);

  useEffect(() => {
    const sync = () => setView(readView());
    const id = setTimeout(() => {
      const t = kstDayNo(Date.now());
      setToday(t);
      sync();
      load(t);
    }, 0);
    window.addEventListener("popstate", sync);
    return () => {
      clearTimeout(id);
      window.removeEventListener("popstate", sync);
    };
  }, [load]);

  const go = useCallback((v: View) => {
    window.history.pushState(null, "", viewUrl(v));
    depth.current++;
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
  const reload = useCallback(async () => {
    if (today !== null) await load(today);
  }, [today, load]);
  const setLogs = useCallback((f: (l: LectureLog[]) => LectureLog[]) => setData((d) => (d ? { ...d, logs: f(d.logs) } : d)), []);

  if (today === null || !data) {
    return (
      <>
        <PageHeader title="인강" />
        {error ? (
          <div className="px-5">
            <ErrorText>{error}</ErrorText>
          </div>
        ) : (
          <AppLoader label="커리 불러오는 중…" />
        )}
      </>
    );
  }

  if (view.kind === "new" || view.kind === "edit") {
    const course = view.kind === "edit" ? (data.courses.find((c) => c.id === view.id) ?? null) : null;
    return (
      <>
        <header className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 bg-bg/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-lg">
          <button type="button" onClick={back} aria-label="뒤로" className="grid size-10 place-items-center rounded-full text-muted active:bg-surface-2">
            <ArrowLeft size={22} />
          </button>
          <h1 className="text-[17px] font-semibold">{course ? "커리 고치기" : "커리 등록"}</h1>
        </header>
        <div className="px-5 pb-10 pt-2">
          <CourseForm
            key={course?.id ?? "new"}
            course={course}
            today={dayToYmd(today)}
            onCancel={back}
            onDone={async (c) => {
              await reload();
              if (c) {
                window.history.replaceState(null, "", `?c=${c.id}`);
                setView({ kind: "course", id: c.id });
              } else back();
            }}
          />
        </div>
      </>
    );
  }

  if (view.kind === "course") {
    const course = data.courses.find((c) => c.id === view.id);
    if (course) {
      return (
        <CourseDetail
          key={course.id}
          course={course}
          logs={data.logs}
          sessions={data.sessions}
          today={today}
          onBack={back}
          onEdit={() => go({ kind: "edit", id: course.id })}
          onChanged={reload}
          setLogs={setLogs}
        />
      );
    }
  }

  return <Overview data={data} today={today} missing={missing} error={error} onOpen={(id) => go({ kind: "course", id })} onNew={() => go({ kind: "new" })} setLogs={setLogs} />;
}

function Overview({
  data,
  today,
  missing,
  error,
  onOpen,
  onNew,
  setLogs,
}: {
  data: { courses: Course[]; logs: LectureLog[]; sessions: StudySession[]; study: StudySession[] };
  today: number;
  missing: boolean;
  error: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
  setLogs: (f: (l: LectureLog[]) => LectureLog[]) => void;
}) {
  const t = useChartTheme();
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const active = data.courses.filter((c) => !c.archived);
  const stats = useMemo(() => new Map(data.courses.map((c) => [c.id, courseStats(c, data.logs, data.sessions, today)])), [data, today]);
  const ongoing = active.filter((c) => (stats.get(c.id)?.remaining ?? 1) > 0);
  const finished = active.filter((c) => (stats.get(c.id)?.remaining ?? 1) === 0);
  const archived = data.courses.filter((c) => c.archived);
  const all = useMemo(() => overallStats(data.courses, data.logs, data.sessions, today), [data, today]);
  const grass = useMemo(() => lectureDaily(data.logs, new Set(data.courses.map((c) => c.id)), today - 16 * 7 + 1, today), [data, today]);
  const balance = useMemo(() => weeklyBalance(data.study, today, 8), [data, today]);
  const lecHours = useMemo(() => lectureHours(data.sessions), [data]);
  const colorOf = (id: string) => {
    const c = data.courses.find((x) => x.id === id);
    return c ? SUBJECT_COLOR[c.subject] : "var(--accent)";
  };

  async function plusOne(c: Course) {
    if (busy) return;
    setBusy(c.id);
    setErr(null);
    const day = dayToYmd(today);
    try {
      const next = await addLectures(data.logs, c.id, day, 1);
      setLogs((l) => [...l.filter((x) => !(x.course_id === c.id && x.day === day)), { course_id: c.id, day, count: next }]);
    } catch (e) {
      setErr(koreanError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        title="인강"
        sub={`내 커리 ${active.length}개`}
        right={
          !missing && (
            <button type="button" onClick={onNew} className="flex items-center gap-1 rounded-full bg-accent px-3.5 py-2 text-[13px] font-bold text-bg active:scale-[0.97]">
              <Plus size={15} /> 커리 등록
            </button>
          )
        }
      />
      <div className="space-y-4 px-5 pb-8">
        {missing && <p className="rounded-xl bg-warn-soft px-4 py-3 text-[13px] text-warn">인강 탭은 데이터베이스 업데이트(12번 조각) 후에 쓸 수 있어요.</p>}
        {(error || err) && <ErrorText>{error ?? err}</ErrorText>}

        {/* 오늘·이번 주 */}
        <Card>
          <div className="grid grid-cols-2 gap-3">
            <Big label="오늘" value={`${all.todayCount}강`} sub={`인강 ${hm(all.todaySec)}`} />
            <Big label="이번 주" value={`${all.weekCount}강`} sub={`인강 ${hm(all.weekSec)}`} />
          </div>
          <div className="mt-3">
            <CountBars
              days={all.daily.map((d) => ({ day: d.day, total: d.total, segments: d.by.map((b) => ({ color: colorOf(b.courseId), count: b.count })) }))}
              today={today}
              label="최근 14일 들은 강의 수"
            />
          </div>
          <p className="mt-1 text-[12px] text-muted">최근 14일 하루 평균 {paceText(all.avg14)}강 · 막대 색은 커리 과목</p>
        </Card>
        <p className="-mt-2 px-1 text-[11px] leading-relaxed text-faint">인강 시간은 순위·순공 시간에는 안 들어가고, 레벨 경험치에는 들어가요.</p>

        {/* 듣는 중 */}
        {ongoing.length === 0 && finished.length === 0 && !missing ? (
          <Card>
            <div className="flex flex-col items-center py-5 text-center">
              <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
                <ThemeIcon slot="lecture" size={24} />
              </span>
              <p className="mt-3 text-[15px] font-bold">듣고 있는 인강 커리를 등록해 보세요</p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">
                전체 강 수만 적으면 하루에 몇 강 듣는지,
                <br />이 속도면 언제 완강하는지 알려 드려요.
              </p>
              <button type="button" onClick={onNew} className="mt-4 flex items-center gap-1 rounded-full bg-accent px-4 py-2.5 text-[14px] font-bold text-bg">
                <Plus size={16} /> 커리 등록
              </button>
            </div>
          </Card>
        ) : (
          ongoing.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="px-1 text-[15px] font-bold">듣는 중</h2>
              {ongoing.map((c) => (
                <CourseCard key={c.id} c={c} st={stats.get(c.id)!} onOpen={() => onOpen(c.id)} onPlus={() => plusOne(c)} busy={busy === c.id} today={today} />
              ))}
            </section>
          )
        )}

        {finished.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="px-1 text-[15px] font-bold">완강 🎉</h2>
            {finished.map((c) => (
              <CourseCard key={c.id} c={c} st={stats.get(c.id)!} onOpen={() => onOpen(c.id)} today={today} />
            ))}
          </section>
        )}

        {ongoing.length > 0 && (
          <Card>
            <h2 className="text-[15px] font-bold">완강 레이스</h2>
            <p className="mb-3 mt-0.5 text-[12px] text-muted">동그라미 = 지금 진도 · 주황 눈금 = 목표일에 맞추려면 오늘 있어야 할 곳</p>
            <CourseRace
              lanes={ongoing.map((c) => {
                const st = stats.get(c.id)!;
                const s0 = ymdToDay(c.start_date);
                const tg = c.target_date ? ymdToDay(c.target_date) : null;
                const ghost = tg !== null && tg > s0 ? ((c.base_count + (c.total - c.base_count) * Math.min(1, Math.max(0, (today - s0 + 1) / (tg - s0 + 1)))) / c.total) * 100 : null;
                return {
                  id: c.id,
                  title: c.title,
                  color: SUBJECT_COLOR[c.subject],
                  pct: st.pct,
                  ghost,
                  label: `${Math.floor(st.pct)}%${st.etaDay !== null ? ` · 완강 ${mdOf(st.etaDay)}` : ""}`,
                  onClick: () => onOpen(c.id),
                };
              })}
            />
          </Card>
        )}

        {grass.some((d) => d.count > 0) && (
          <Card>
            <h2 className="text-[15px] font-bold">인강 잔디</h2>
            <p className="mb-2 mt-0.5 text-[12px] text-muted">최근 16주 · 칸이 진할수록 그날 많이 들었어요</p>
            <LectureGrass days={grass} today={today} />
          </Card>
        )}

        {balance.some((w) => w.study + w.lecture > 0) && (
          <Card>
            <h2 className="text-[15px] font-bold">순공 vs 인강</h2>
            <p className="mb-2 mt-0.5 text-[12px] text-muted">
              최근 8주 · 위로 순공, 아래로 인강
              {(() => {
                const s = balance.reduce((a, w) => a + w.study, 0);
                const l = balance.reduce((a, w) => a + w.lecture, 0);
                return s + l > 0 ? ` · 인강 비율 ${Math.round((l / (s + l)) * 100)}%` : "";
              })()}
            </p>
            <BalanceMirror weeks={balance} />
          </Card>
        )}

        {all.totalSec > 0 && (
          <Card>
            <h2 className="text-[15px] font-bold">인강 듣는 시간대</h2>
            <p className="mb-2 mt-0.5 text-[12px] text-muted">24시간 시계 · 바깥으로 길수록 그 시간에 많이 들었어요</p>
            <HourClock hours={lecHours} t={t} center={chronotype(lecHours)} />
          </Card>
        )}

        {all.totalSec > 0 && (
          <Card>
            <h2 className="text-[15px] font-bold">과목별 인강 시간</h2>
            <p className="mb-2 mt-0.5 text-[12px] text-muted">타이머·직접 입력에서 「인강」으로 잰 시간 (최근 400일)</p>
            <SubjectDonut by={all.secBySubject} t={t} />
            {all.unlinkedSec > 0 && <p className="mt-2 text-[12px] text-faint">그중 {hm(all.unlinkedSec)}은 아직 커리에 안 이어졌어요 — 커리 화면에서 이을 수 있어요.</p>}
          </Card>
        )}

        {archived.length > 0 && (
          <section>
            <button type="button" onClick={() => setShowArchived((v) => !v)} className="flex w-full items-center gap-1 px-1 py-1 text-[13px] font-semibold text-muted">
              {showArchived ? <ChevronDown size={16} /> : <ChevronRight size={16} />} 보관함 {archived.length}개
            </button>
            {showArchived && (
              <div className="mt-2 space-y-2.5">
                {archived.map((c) => (
                  <CourseCard key={c.id} c={c} st={stats.get(c.id)!} onOpen={() => onOpen(c.id)} today={today} />
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}

function Big({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="num text-[26px] font-bold leading-tight">{value}</p>
      <p className="num truncate text-[12px] text-faint">{sub}</p>
    </div>
  );
}

function CourseCard({
  c,
  st,
  onOpen,
  onPlus,
  busy,
  today,
}: {
  c: Course;
  st: ReturnType<typeof courseStats>;
  onOpen: () => void;
  onPlus?: () => void;
  busy?: boolean;
  today: number;
}) {
  const color = SUBJECT_COLOR[c.subject];
  const done = st.remaining === 0;
  const eta =
    done
      ? "완강했어요"
      : st.etaDay !== null
        ? `예상 완강 ${mdOf(st.etaDay)} (D-${Math.max(0, st.etaDay - today)})`
        : "기록이 쌓이면 완강일을 알려 드려요";
  const behind = !done && st.slack !== null && st.slack < 0;
  return (
    <Card flush className="flex items-stretch overflow-hidden">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 p-3.5 text-left active:bg-surface-2">
        <ProgressRing pct={st.pct} color={color} size={54} label={`${Math.floor(st.pct)}%`} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
            <span className="truncate text-[15px] font-bold">{c.title}</span>
          </span>
          <span className="mt-0.5 block truncate text-[12px] text-muted">
            {[c.teacher, c.subject, c.detail].filter(Boolean).join(" · ")} · {st.done}/{c.total}강
          </span>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-2">
            <span className="block h-full rounded-full" style={{ width: `${Math.max(1, st.pct)}%`, background: color }} />
          </span>
          <span className={`mt-1 line-clamp-2 block text-[11px] leading-snug ${behind ? "text-warn" : "text-faint"}`}>
            {!done && st.pace7 > 0 ? `하루 ${paceText(st.pace7)}강 · ` : ""}
            {eta}
            {behind ? ` · 목표보다 ${-st.slack!}일 늦음` : ""}
          </span>
        </span>
      </button>
      {onPlus && !done && (
        <button
          type="button"
          onClick={onPlus}
          disabled={busy}
          aria-label={`${c.title} 오늘 1강 더하기`}
          className="flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 border-l border-line text-accent active:bg-surface-2 disabled:opacity-40"
        >
          <span className="text-[17px] font-bold">+1</span>
          <span className="num text-[10px] text-faint">오늘 {st.todayCount}강</span>
        </button>
      )}
    </Card>
  );
}
