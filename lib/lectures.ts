"use client";

/**
 * 인강 커리 (2026-12-06, supabase/parts/12-lectures.sql) — 내가 듣는 강좌를 등록하고 날마다 몇 강 들었는지 기록한다.
 * 진도 = base_count(등록 전에 들은 것) + 날마다 들은 강 수의 합. 들은 시간 = 그 커리에 이어 붙인 인강 기록(sessions.course_id).
 * 통계 계산(페이스·예상 완강일 등)은 아래 courseStats/overallStats — 모두 한국 날짜 기준.
 * 인강은 순위·순공 시간에는 안 들어가고 레벨 경험치에는 들어간다(08).
 */

import { useEffect, useState } from "react";
import { kstDayNo } from "@/lib/stats";
import type { StudySession } from "@/lib/study";
import { normalizeSubject, type RankedSubject } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";

const DAY = 86_400_000;
const MAX_SEC = 4 * 3600;

export type Course = {
  id: string;
  title: string;
  teacher: string | null;
  subject: RankedSubject;
  detail: string | null;
  total: number;
  base_count: number;
  minutes_per: number | null;
  speed: number;
  start_date: string; // "2026-12-06"
  target_date: string | null;
  archived: boolean;
  created_at: string;
};
export type CourseInput = Omit<Course, "id" | "archived" | "created_at">;
export type LectureLog = { course_id: string; day: string; count: number };

const COURSE_COLS = "id, title, teacher, subject, detail, total, base_count, minutes_per, speed, start_date, target_date, archived, created_at";

/** 12를 실행하기 전 DB (표·열·함수 없음) */
export function isLecturesMissing(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === "PGRST205" || code === "PGRST202" || code === "42P01" || code === "42703";
}

/** "2026-12-06" ↔ 날짜 번호 (lib/stats의 kstDayNo와 같은 번호) */
export const ymdToDay = (ymd: string) => Math.round(Date.parse(`${ymd}T00:00:00Z`) / DAY);
export const dayToYmd = (d: number) => new Date(d * DAY).toISOString().slice(0, 10);
export const mdOf = (d: number) => {
  const x = new Date(d * DAY);
  return `${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일`;
};
const WD = ["월", "화", "수", "목", "금", "토", "일"];
export const weekdayName = (d: number) => WD[(d + 3) % 7];

function normalizeCourse(c: Course): Course {
  return { ...c, subject: (normalizeSubject(c.subject) ?? "수학") as RankedSubject, speed: Number(c.speed), total: Number(c.total), base_count: Number(c.base_count) };
}

export async function loadCourses(): Promise<Course[]> {
  const { data, error } = await supabase().from("lecture_courses").select(COURSE_COLS).order("created_at");
  if (error) throw error;
  return (data as Course[]).map(normalizeCourse);
}

const clean = (c: CourseInput) => ({
  title: c.title.trim().slice(0, 40),
  teacher: c.teacher?.trim() ? c.teacher.trim().slice(0, 20) : null,
  subject: c.subject,
  detail: c.detail || null,
  total: c.total,
  base_count: c.base_count,
  minutes_per: c.minutes_per || null,
  speed: c.speed,
  start_date: c.start_date,
  target_date: c.target_date || null,
});

export async function addCourse(c: CourseInput): Promise<Course> {
  const { data, error } = await supabase().from("lecture_courses").insert(clean(c)).select(COURSE_COLS).single();
  if (error) throw error;
  return normalizeCourse(data as Course);
}

export async function updateCourse(id: string, c: Partial<CourseInput> & { archived?: boolean }): Promise<void> {
  const patch: Record<string, unknown> = { ...c };
  if (c.title !== undefined) Object.assign(patch, clean(c as CourseInput));
  const { error } = await supabase().from("lecture_courses").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteCourse(id: string): Promise<void> {
  const { error } = await supabase().from("lecture_courses").delete().eq("id", id);
  if (error) throw error;
}

export async function loadLogs(): Promise<LectureLog[]> {
  const { data, error } = await supabase().from("lecture_logs").select("course_id, day, count").order("day");
  if (error) throw error;
  return (data as LectureLog[]).map((l) => ({ ...l, count: Number(l.count) }));
}

/** 그날 들은 강 수를 count로 맞춘다 (0이면 줄을 지운다) */
export async function setDayCount(courseId: string, day: string, count: number): Promise<void> {
  const sb = supabase();
  const { error } =
    count <= 0
      ? await sb.from("lecture_logs").delete().eq("course_id", courseId).eq("day", day)
      : await sb.from("lecture_logs").upsert({ course_id: courseId, day, count }, { onConflict: "course_id,day" });
  if (error) throw error;
}

/** 지금 기록에 n강을 더한다 (logs = 지금 알고 있는 기록) */
export async function addLectures(logs: LectureLog[], courseId: string, day: string, n: number): Promise<number> {
  const cur = logs.find((l) => l.course_id === courseId && l.day === day)?.count ?? 0;
  const next = Math.max(0, cur + n);
  await setDayCount(courseId, day, next);
  return next;
}

/** 인강 기록만 (since ms 이후 시작). course_id 열이 없는 DB면 연결 없이 */
export async function loadLectureSessions(since: number): Promise<StudySession[]> {
  const sb = supabase();
  const cols = "id, subject, started_at, ended_at, away_count, duration, task_id, label, detail, lecture, manual";
  const out: StudySession[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    let res = await sb.from("sessions").select(`${cols}, course_id`).eq("lecture", true).gte("started_at", new Date(since).toISOString()).order("started_at").range(from, from + 999);
    if (res.error && isLecturesMissing(res.error)) {
      res = (await sb.from("sessions").select(cols).eq("lecture", true).gte("started_at", new Date(since).toISOString()).order("started_at").range(from, from + 999)) as typeof res;
    }
    if (res.error) throw res.error;
    const page = (res.data as unknown as StudySession[]).map((s) => ({ ...s, subject: normalizeSubject(s.subject) ?? s.subject, course_id: s.course_id ?? null }));
    out.push(...(page as StudySession[]));
    if (page.length < 1000) break;
  }
  return out;
}

/** 인강 기록을 커리에 잇거나(course) 풀기(null). 같은 과목·내 것만 된다 */
export async function setSessionCourse(sessionId: string, courseId: string | null): Promise<boolean> {
  const { data, error } = await supabase().rpc("set_session_course", { p_session: sessionId, p_course: courseId });
  if (error) throw error;
  return data === true;
}

/** 방금 직접 입력한 인강 기록(시작 시각으로 찾음)을 커리에 잇는다 */
export async function linkManualSession(startIso: string, courseId: string): Promise<boolean> {
  const { data, error } = await supabase().from("sessions").select("id").eq("started_at", startIso).eq("lecture", true).limit(1);
  if (error || !data?.[0]) return false;
  return setSessionCourse((data[0] as { id: string }).id, courseId);
}

/** 타이머·직접 입력에서 고를 수 있는 커리 (보관 안 한 것, 표가 없으면 빈 목록) */
export function useActiveCourses(): Course[] {
  const [list, setList] = useState<Course[]>([]);
  useEffect(() => {
    let alive = true;
    loadCourses().then(
      (c) => alive && setList(c.filter((x) => !x.archived)),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  return list;
}

// ───────────────────────── 통계 ─────────────────────────

const counted = (s: StudySession) => !!s.ended_at && (s.duration ?? 0) >= 1 && (s.duration ?? 0) <= MAX_SEC;

export type CourseStats = {
  done: number;
  remaining: number;
  pct: number;
  /** 등록 후 기록한 강 수 (base 제외) */
  logged: number;
  todayCount: number;
  weekCount: number;
  /** 처음 기록한 날(또는 등록일)부터 오늘까지 일수 */
  elapsedDays: number;
  /** 하루 평균 (전체·최근 7일) */
  paceAll: number;
  pace7: number;
  /** 예상에 쓰는 페이스 (최근 7일이 있으면 그것) */
  pace: number;
  paceBasis: "최근 7일" | "전체 평균" | null;
  etaDays: number | null;
  etaDay: number | null;
  /** 목표일 */
  targetDay: number | null;
  daysLeft: number | null;
  neededPace: number | null;
  /** 목표일 - 예상 완강일 (양수 = 여유) */
  slack: number | null;
  activeDays: number;
  streak: number;
  bestDay: { day: number; count: number } | null;
  /** 이어 붙인 인강 기록 시간 */
  linkedSec: number;
  linkedSessions: number;
  /** 1강에 실제로 쓴 평균 시간(초) — 이어 붙인 기록이 있을 때 */
  secPerLecture: number | null;
  /** 남은 강의 예상 시간(초) — 1강 길이·배속 또는 실제 평균으로 */
  remainingSec: number | null;
  /** 날짜별 강 수 (from~today) */
  daily: { day: number; count: number }[];
  /** 누적 진도 (from~today) */
  cumulative: { day: number; done: number }[];
  weekdayAvg: number[];
};

export function courseStats(c: Course, logs: LectureLog[], sessions: StudySession[], today: number, span = 28): CourseStats {
  const mine = logs.filter((l) => l.course_id === c.id).map((l) => ({ day: ymdToDay(l.day), count: l.count }));
  const byDay = new Map<number, number>();
  for (const l of mine) byDay.set(l.day, (byDay.get(l.day) ?? 0) + l.count);
  const logged = mine.reduce((a, l) => a + l.count, 0);
  const done = Math.min(c.total, c.base_count + logged);
  const remaining = Math.max(0, c.total - done);
  const createdDay = kstDayNo(Date.parse(c.created_at));
  const firstLog = mine.length ? Math.min(...mine.map((l) => l.day)) : null;
  const paceStart = Math.min(firstLog ?? createdDay, createdDay);
  const elapsedDays = Math.max(1, today - paceStart + 1);
  const sumSince = (from: number) => mine.filter((l) => l.day >= from && l.day <= today).reduce((a, l) => a + l.count, 0);
  const paceAll = logged / elapsedDays;
  const win7 = Math.min(7, elapsedDays);
  const pace7 = sumSince(today - win7 + 1) / win7;
  const pace = pace7 > 0 ? pace7 : paceAll;
  const paceBasis = pace7 > 0 ? "최근 7일" : paceAll > 0 ? "전체 평균" : null;
  const etaDays = remaining === 0 ? 0 : pace > 0 ? Math.ceil(remaining / pace) : null;
  // 오늘 이미 들었으면 내일부터, 아직이면 오늘부터 센다
  const startFrom = byDay.has(today) ? today + 1 : today;
  const etaDay = etaDays === null ? null : remaining === 0 ? (mine.length ? Math.max(...mine.map((l) => l.day)) : today) : startFrom + etaDays - 1;
  const targetDay = c.target_date ? ymdToDay(c.target_date) : null;
  const daysLeft = targetDay === null ? null : targetDay - today + 1;
  const neededPace = targetDay === null || remaining === 0 ? null : daysLeft! > 0 ? remaining / daysLeft! : Infinity;
  const slack = targetDay !== null && etaDay !== null ? targetDay - etaDay : null;
  const activeDaysList = [...byDay.keys()].sort((a, b) => a - b);
  let streak = 0;
  for (let d = byDay.has(today) ? today : today - 1; byDay.has(d); d--) streak++;
  let best: { day: number; count: number } | null = null;
  for (const [day, count] of byDay) if (!best || count > best.count) best = { day, count };
  const linked = sessions.filter((s) => s.course_id === c.id && counted(s));
  const linkedSec = linked.reduce((a, s) => a + (s.duration ?? 0), 0);
  // 1강 실제 시간: 이어 붙인 기록이 있는 날만 본다 (그날 들은 시간 ÷ 그날 들은 강 수)
  const linkedDays = new Set(linked.map((s) => kstDayNo(Date.parse(s.started_at))));
  const lecOnLinkedDays = [...linkedDays].reduce((a, d) => a + (byDay.get(d) ?? 0), 0);
  const secOnLoggedDays = linked.filter((s) => byDay.has(kstDayNo(Date.parse(s.started_at)))).reduce((a, s) => a + (s.duration ?? 0), 0);
  const secPerLecture = lecOnLinkedDays > 0 && secOnLoggedDays > 0 ? secOnLoggedDays / lecOnLinkedDays : null;
  const remainingSec = remaining === 0 ? 0 : c.minutes_per ? (remaining * c.minutes_per * 60) / (c.speed || 1) : secPerLecture ? remaining * secPerLecture : null;
  const from = today - span + 1;
  const daily = Array.from({ length: span }, (_, i) => ({ day: from + i, count: byDay.get(from + i) ?? 0 }));
  // 누적: 처음 기록(또는 등록일)부터
  const cStart = Math.min(paceStart, today);
  let acc = c.base_count + mine.filter((l) => l.day < cStart).reduce((a, l) => a + l.count, 0);
  const cumulative: { day: number; done: number }[] = [];
  for (let d = cStart; d <= today; d++) {
    acc += byDay.get(d) ?? 0;
    cumulative.push({ day: d, done: Math.min(c.total, acc) });
  }
  const wdTot = [0, 0, 0, 0, 0, 0, 0];
  const wdCnt = [0, 0, 0, 0, 0, 0, 0];
  for (let d = paceStart; d <= today; d++) {
    const w = (d + 3) % 7;
    wdTot[w] += byDay.get(d) ?? 0;
    wdCnt[w]++;
  }
  return {
    done,
    remaining,
    pct: c.total ? (done / c.total) * 100 : 0,
    logged,
    todayCount: byDay.get(today) ?? 0,
    weekCount: sumSince(today - ((today + 3) % 7)),
    elapsedDays,
    paceAll,
    pace7,
    pace,
    paceBasis,
    etaDays,
    etaDay,
    targetDay,
    daysLeft,
    neededPace,
    slack,
    activeDays: activeDaysList.length,
    streak,
    bestDay: best,
    linkedSec,
    linkedSessions: linked.length,
    secPerLecture,
    remainingSec,
    daily,
    cumulative,
    weekdayAvg: wdTot.map((t, i) => (wdCnt[i] ? t / wdCnt[i] : 0)),
  };
}

export type OverallStats = {
  todayCount: number;
  weekCount: number;
  todaySec: number;
  weekSec: number;
  /** 최근 14일 하루 평균 강 수 */
  avg14: number;
  /** 날짜별 강 수 (커리별) */
  daily: { day: number; by: { courseId: string; count: number }[]; total: number }[];
  /** 인강 시간 과목별 (불러온 기간 전체) */
  secBySubject: Record<RankedSubject, number>;
  totalSec: number;
  /** 커리에 안 이어 붙인 인강 시간 */
  unlinkedSec: number;
};

export function overallStats(courses: Course[], logs: LectureLog[], sessions: StudySession[], today: number, span = 14): OverallStats {
  const ids = new Set(courses.map((c) => c.id));
  const L = logs.filter((l) => ids.has(l.course_id)).map((l) => ({ ...l, d: ymdToDay(l.day) }));
  const weekStart = today - ((today + 3) % 7);
  const from = today - span + 1;
  const daily = Array.from({ length: span }, (_, i) => {
    const day = from + i;
    const by = L.filter((l) => l.d === day).map((l) => ({ courseId: l.course_id, count: l.count }));
    return { day, by, total: by.reduce((a, b) => a + b.count, 0) };
  });
  const secBySubject = { 국어: 0, 영어: 0, 수학: 0, 사회: 0, 과학: 0, 역사: 0 } as Record<RankedSubject, number>;
  let todaySec = 0;
  let weekSec = 0;
  let unlinkedSec = 0;
  for (const s of sessions) {
    if (!counted(s) || !(s.subject in secBySubject)) continue;
    const sec = s.duration ?? 0;
    const d = kstDayNo(Date.parse(s.started_at));
    secBySubject[s.subject as RankedSubject] += sec;
    if (d === today) todaySec += sec;
    if (d >= weekStart) weekSec += sec;
    if (!s.course_id) unlinkedSec += sec;
  }
  return {
    todayCount: L.filter((l) => l.d === today).reduce((a, l) => a + l.count, 0),
    weekCount: L.filter((l) => l.d >= weekStart && l.d <= today).reduce((a, l) => a + l.count, 0),
    todaySec,
    weekSec,
    avg14: daily.reduce((a, d) => a + d.total, 0) / span,
    daily,
    secBySubject,
    totalSec: Object.values(secBySubject).reduce((a, b) => a + b, 0),
    unlinkedSec,
  };
}

/** 2.33 → "2.3", 2 → "2" */
export const paceText = (n: number) => (Math.round(n * 10) / 10).toString();
