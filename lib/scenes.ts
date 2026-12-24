/**
 * 밤 풍경(통계 「오늘의 풍경」·홈 화면 위젯 그림)에 넣는 값 (2026-12-06).
 * 날짜별 합계(DayStat, 순위 기준)에서 만든다 — 통계 화면은 불러온 기록으로, 위젯은 WidgetSync가 읽은 16주로.
 */

import { WEEKDAYS, weekdayOf, type DayStat, type Rec } from "@/lib/stats";
import { RANKED_SUBJECTS, type RankedSubject } from "@/lib/subjects";
import type { Course, LectureLog } from "@/lib/lectures";
import type { StudySession } from "@/lib/study";

/** 인강 그림(components/scenes/LectureScenes.tsx)용 — 커리·날짜별 강 수·인강 기록(최근 16주, 커리에 이은 것 포함) */
export type LecturePack = { courses: Course[]; logs: LectureLog[]; sessions: StudySession[] };

export type SceneDay = { day: number; label: string; total: number; by: number[] };
export type SceneData = {
  hour: number; // 지금 한국 시각 (하늘 색)
  todaySec: number;
  todayBy: number[]; // 국영수사과역
  days: SceneDay[]; // 최근 14일, 마지막이 오늘
  weekSec: number; // 최근 7일 합
  weekBy: number[];
  avg14: number; // 지난 14일(오늘 빼고) 공부한 날 평균
  streak: number;
  running: RankedSubject | null;
  /** 통계 그림(components/scenes/StatScenes.tsx)용 — 최근 16주 기록 하나하나. 없으면 통계 그림은 빈 그래프 */
  st?: { today: number; recs: Rec[] };
  /** 인강 그림용 (12 전 DB·인강 표를 못 읽으면 없음 → 인강 그림은 "커리를 등록하면" 안내) */
  lec?: LecturePack;
  /** 디데이 그림(DdayScenes.tsx)용 — 다가오는 디데이(오늘 포함), 가까운 순 */
  dd?: SceneDday[];
};

export type SceneDday = { title: string; days: number };

/** n일 뒤의 디데이 목록 (위젯이 앞날 그림을 미리 구울 때) — 지난 것은 뺀다 */
export const shiftDdays = (dd: SceneDday[] | undefined, n: number) => (dd ?? []).map((x) => ({ ...x, days: x.days - n })).filter((x) => x.days >= 0);

const KST = 9 * 3600_000;

export const kstHour = (now: number) => Math.floor(((now + KST) % 86_400_000) / 3_600_000);

/** days는 오늘까지 15일 이상 (빈 날도 0으로) */
/**
 * runSec = 지금 공부 중인 기록이 흐른 초 (끝나야 기록에 들어가므로 따로 더한다 — 2026-12-07, 그 전엔 공부 중이면 그림을 최대로 올렸다).
 * 4시간을 넘으면 순위처럼 빼고 더하지 않는다.
 */
export function sceneData(days: DayStat[], today: number, now: number, running: string | null, streak: number, recs?: Rec[], lec?: LecturePack | null, runSec = 0): SceneData {
  const run = running && (RANKED_SUBJECTS as readonly string[]).includes(running) && runSec > 0 && runSec <= 4 * 3600 ? (running as RankedSubject) : null;
  const last = days
    .filter((d) => d.day <= today)
    .slice(-15)
    .map((d) => (run && d.day === today ? { ...d, total: d.total + runSec, by: { ...d.by, [run]: d.by[run] + runSec } } : d));
  const toScene = (d: DayStat): SceneDay => ({
    day: d.day,
    label: d.day === today ? "오늘" : WEEKDAYS[weekdayOf(d.day)],
    total: d.total,
    by: RANKED_SUBJECTS.map((s) => d.by[s]),
  });
  const todayStat = last.find((d) => d.day === today);
  const recent = last.slice(-14).map(toScene);
  const week = recent.slice(-7);
  const prev = last.filter((d) => d.day < today && d.total > 0).slice(-14);
  return {
    hour: kstHour(now),
    todaySec: todayStat?.total ?? 0,
    todayBy: todayStat ? RANKED_SUBJECTS.map((s) => todayStat.by[s]) : RANKED_SUBJECTS.map(() => 0),
    days: recent,
    weekSec: week.reduce((a, d) => a + d.total, 0),
    weekBy: RANKED_SUBJECTS.map((_, k) => week.reduce((a, d) => a + d.by[k], 0)),
    avg14: prev.length ? prev.reduce((a, d) => a + d.total, 0) / prev.length : 0,
    streak,
    running: running && (RANKED_SUBJECTS as readonly string[]).includes(running) ? (running as RankedSubject) : null,
    st: recs ? { today, recs } : undefined,
    lec: lec ?? undefined,
  };
}

/** 6:10 / 45분 — 그림 안에 짧게 */
export function clockHm(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}분`;
  return `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}`;
}

/** 풍경 검토 화면의 「예시」 — 기록이 적어도 그림이 어떻게 차오르는지 보이게 (고정된 가짜 값, 저장 안 함) */
export function sampleSceneData(now: number): SceneData {
  const pat = [3.2, 4.1, 2.4, 0, 5.2, 3.6, 4.4, 2.8, 3.9, 1.6, 4.8, 5.6, 3.1, 2.6]; // 시간
  const mix = [
    [0.3, 0.2, 0.3, 0.1, 0.1, 0],
    [0.2, 0.3, 0.2, 0, 0.2, 0.1],
    [0.1, 0.1, 0.5, 0.1, 0.2, 0],
  ];
  const today = Math.floor((now + KST) / 86_400_000);
  const days: SceneDay[] = pat.map((h, i) => {
    const day = today - 13 + i;
    const m = mix[i % 3];
    return { day, label: i === 13 ? "오늘" : WEEKDAYS[weekdayOf(day)], total: h * 3600, by: m.map((x) => x * h * 3600) };
  });
  const week = days.slice(-7);
  return {
    hour: kstHour(now),
    todaySec: days[13].total,
    todayBy: days[13].by,
    days,
    weekSec: week.reduce((a, d) => a + d.total, 0),
    weekBy: RANKED_SUBJECTS.map((_, k) => week.reduce((a, d) => a + d.by[k], 0)),
    avg14: 3.6 * 3600,
    streak: 9,
    running: null,
    st: { today, recs: sampleRecs(today) },
    lec: sampleLectures(today),
    dd: [
      { title: "기말고사", days: 12 },
      { title: "모의고사", days: 27 },
      { title: "방학", days: 45 },
      { title: "수능", days: 340 },
    ],
  };
}

/** 「예시」용 가짜 커리 4개 (하나는 완강) — 날짜마다 0~3강, 들은 날은 저녁에 1강 40분쯤 */
function sampleLectures(today: number): LecturePack {
  const h = (i: number) => {
    const x = Math.sin(i * 91.17 + 3.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const ymd = (d: number) => new Date(d * 86_400_000).toISOString().slice(0, 10);
  const iso = (d: number, min: number) => new Date((d * 86_400 + min * 60) * 1000 - KST).toISOString();
  const mk = (id: string, title: string, subject: RankedSubject, total: number, base: number, startAgo: number, target: number | null): Course => ({
    id,
    title,
    teacher: null,
    subject,
    detail: null,
    total,
    base_count: base,
    minutes_per: null,
    speed: 1.5,
    start_date: ymd(today - startAgo),
    target_date: target === null ? null : ymd(today + target),
    archived: false,
    created_at: iso(today - startAgo, 600),
  });
  const courses = [
    mk("c1", "수능특강 수학Ⅰ", "수학", 48, 6, 30, 16),
    mk("c2", "올인원 영어 독해", "영어", 36, 0, 24, null),
    mk("c3", "개념의 나비효과 문학", "국어", 30, 4, 40, 4),
    mk("c4", "한국사 한 번에 끝내기", "역사", 20, 0, 60, null),
  ];
  const logs: LectureLog[] = [];
  const sessions: StudySession[] = [];
  const left = new Map(courses.map((c) => [c.id, c.total - c.base_count]));
  for (let d = today - 60; d <= today; d++) {
    courses.forEach((c, k) => {
      if (d < today - (k === 3 ? 60 : k === 2 ? 40 : k === 1 ? 24 : 30)) return;
      const r = h(d * 3 + k);
      const n = k === 3 ? (r < 0.5 ? 1 : 0) : r < 0.35 ? 0 : r < 0.7 ? 1 : r < 0.92 ? 2 : 3;
      const m = Math.min(n, left.get(c.id)! - (k === 2 ? 3 : 0));
      if (m <= 0) return;
      left.set(c.id, left.get(c.id)! - m);
      logs.push({ course_id: c.id, day: ymd(d), count: m });
      const sec = m * (34 + Math.floor(h(d + k * 7) * 14)) * 60;
      sessions.push({ id: `${c.id}-${d}`, subject: c.subject, started_at: iso(d, 19 * 60 + k * 50), ended_at: iso(d, 19 * 60 + k * 50 + sec / 60), away_count: 0, duration: sec, task_id: null, label: null, detail: null, lecture: true, manual: false, course_id: c.id });
    });
  }
  return { courses, logs, sessions };
}

/** 「예시」용 16주 가짜 기록 — 저녁 위주, 주말엔 낮에도, 과목은 날마다 돌아가며 (고정 값이라 그릴 때마다 같다) */
function sampleRecs(today: number): Rec[] {
  const h = (i: number) => {
    const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  const out: Rec[] = [];
  for (let day = today - 111; day <= today; day++) {
    if (h(day * 1.7) < 0.12) continue; // 가끔 쉬는 날
    const wd = weekdayOf(day);
    const n = 2 + Math.floor(h(day * 2.3) * 3);
    let min = wd >= 5 ? 10 * 60 + Math.floor(h(day) * 120) : 18 * 60 + Math.floor(h(day) * 90);
    for (let j = 0; j < n; j++) {
      const sec = (25 + Math.floor(h(day * 3.1 + j) * 95)) * 60;
      const subject = RANKED_SUBJECTS[Math.floor(h(day * 5.3 + j * 7) * 6)];
      out.push({ subject, start: (day * 86_400 + min * 60) * 1000 - KST, sec, day, away: 0, manual: false });
      min += sec / 60 + 10 + Math.floor(h(day + j) * 40);
      if (min > 23 * 60 + 30) break;
    }
  }
  return out;
}
