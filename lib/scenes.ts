/**
 * 밤 풍경(통계 「오늘의 풍경」·홈 화면 위젯 그림)에 넣는 값 (2026-12-06).
 * 날짜별 합계(DayStat, 순위 기준)에서 만든다 — 통계 화면은 불러온 기록으로, 위젯은 WidgetSync가 읽은 16주로.
 */

import { WEEKDAYS, weekdayOf, type DayStat, type Rec } from "@/lib/stats";
import { RANKED_SUBJECTS, type RankedSubject } from "@/lib/subjects";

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
};

const KST = 9 * 3600_000;

export const kstHour = (now: number) => Math.floor(((now + KST) % 86_400_000) / 3_600_000);

/** days는 오늘까지 15일 이상 (빈 날도 0으로) */
export function sceneData(days: DayStat[], today: number, now: number, running: string | null, streak: number, recs?: Rec[]): SceneData {
  const last = days.filter((d) => d.day <= today).slice(-15);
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
  };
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
