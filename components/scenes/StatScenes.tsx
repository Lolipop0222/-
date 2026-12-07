"use client";

/**
 * 통계 그림 (2026-12-06, 사용자: "풍경 말고 예전에 만든 통계들도 위젯에 추가하고 싶어, 걔들도 좋던데").
 * 공부 통계(/stats)의 그래프를 위젯 비율(가로 400×190·정사각 200×200) 틀에 넣은 것 — 풍경과 같은 길로 PNG로 구워 위젯에 들어간다.
 * 그래프는 components/stats/*를 그대로 쓰고, 색은 .stat-scene(globals.css)이 모든 테마에서 같은 밤색 토큰(--text·--accent…)으로 고정한다
 * (위젯 그림은 lib/sceneRaster.ts가 .night-scene.stat-scene의 실제 색으로 바꿔 굽는다). 움직임은 없음(still) — 한 장을 선명하게.
 */

import { useId, type ReactNode } from "react";
import { chartThemeOf } from "@/lib/chartTheme";
import { BalanceRadar, DailyStack, HourClock, WeekdayBars, WeeklyTrend } from "@/components/stats/Charts";
import { Constellation, DayBarcode, RhythmSvg, SubjectStream, rhythmPeak } from "@/components/stats/CreativeCharts";
import { StudyCity, StudyWave, SubjectOrbits } from "@/components/stats/ArtCharts";
import { FW, SQ, SH, f, svgAttrs } from "@/components/scenes/kit";
import type { SceneData } from "@/lib/scenes";
import {
  WEEKDAYS,
  chronotype,
  dailySeries,
  hShort,
  hmText,
  hourly,
  rhythmGrid,
  subjectTotals,
  weekdayAverages,
  weeklyBySubject,
  weeklyTrend,
  type Rec,
} from "@/lib/stats";
import { RANKED_SUBJECTS, SUBJECT_COLOR } from "@/lib/subjects";

type P = { d: SceneData; t?: number };

/** 기본 테마 모양(둥근 막대·동그란 점) */
const T = chartThemeOf("dark");

const packOf = (d: SceneData) => d.st ?? { today: d.days[d.days.length - 1]?.day ?? 0, recs: [] as Rec[] };
/** 오늘까지 최근 n일 기록 */
const recent = (d: SceneData, n: number) => {
  const st = packOf(d);
  return st.recs.filter((r) => r.day > st.today - n && r.day <= st.today);
};

/** 위젯 틀: 바탕 + 제목(왼쪽) + 한 줄 설명(가로는 오른쪽, 정사각은 제목 아래) + 그래프 자리 */
export function Frame({ label, wide, title, sub, children }: { label: string; wide: boolean; title: string; sub: string; children: ReactNode }) {
  const id = useId().replace(/:/g, "");
  const w = wide ? FW : SQ; // 가로는 탭 가로 홈 화면 4×2 비율(448×190, kit.tsx PAD)
  const h = wide ? SH : SQ;
  const area = wide ? { x: 8, y: 32, width: FW - 16, height: SH - 46 } : { x: 2, y: 38, width: SQ - 4, height: SQ - 40 };
  return (
    <svg {...svgAttrs(label, w, h)} className="stat-scene block h-auto w-full">
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--surface)" />
          <stop offset="1" stopColor="var(--bg)" />
        </linearGradient>
        <radialGradient id={`${id}glow`} cx="0.08" cy="0" r="0.7">
          <stop offset="0" stopColor="var(--accent)" stopOpacity={0.14} />
          <stop offset="1" stopColor="var(--accent)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={w} height={h} fill={`url(#${id}bg)`} />
      <rect x={0} y={0} width={w} height={h} fill={`url(#${id}glow)`} />
      <rect x={14} y={wide ? 13 : 11} width={3} height={wide ? 13 : 12} rx={1.5} fill="var(--accent)" />
      <text x={22} y={wide ? 24 : 22} fontSize={wide ? 13.5 : 12.5} fontWeight={800} fill="var(--text)">
        {title}
      </text>
      <text x={wide ? w - 14 : 14} y={wide ? 24 : 35} textAnchor={wide ? "end" : "start"} fontSize={wide ? 9 : 8.5} fill="var(--muted)">
        {sub}
      </text>
      <svg {...area}>{children}</svg>
    </svg>
  );
}

// ───────────────────────── 가로 ─────────────────────────

function Rhythm({ d }: P) {
  const grid = rhythmGrid(recent(d, 28));
  const pk = rhythmPeak(grid);
  return (
    <Frame label="공부 리듬" wide title="공부 리듬" sub={pk.max ? `최근 4주 · 가장 뜨거운 시간 ${WEEKDAYS[pk.wd]} ${pk.h}시` : "최근 4주 · 요일 × 시간"}>
      <RhythmSvg grid={grid} t={T} />
    </Frame>
  );
}

function Timeline({ d }: P) {
  const st = packOf(d);
  const days = Array.from({ length: 7 }, (_, i) => st.today - 6 + i);
  return (
    <Frame label="하루 타임라인" wide title="하루 타임라인" sub="최근 7일 · 언제 무엇을 공부했는지">
      <DayBarcode recs={recent(d, 7)} days={days} today={st.today} />
    </Frame>
  );
}

function Stream({ d }: P) {
  const st = packOf(d);
  const weeks = weeklyBySubject(st.recs, st.today, 12);
  return (
    <Frame label="과목 흐름" wide title="과목 흐름" sub="12주 · 과목 구성이 어떻게 바뀌었는지">
      <SubjectStream weeks={weeks} w={472} />
    </Frame>
  );
}

function Wave({ d }: P) {
  const st = packOf(d);
  const recs = recent(d, 28);
  return (
    <Frame label="공부 음파" wide title="공부 음파" sub={`최근 4주 · 합계 ${hmText(recs.reduce((a, r) => a + r.sec, 0))}`}>
      <StudyWave recs={recs} from={st.today - 27} to={st.today} w={506} />
    </Frame>
  );
}

function City({ d }: P) {
  const st = packOf(d);
  const days = dailySeries(st.recs, st.today - 30, st.today);
  return (
    <Frame label="한 달의 도시" wide title="한 달의 도시" sub="건물 하나 = 하루 · 창문 색 = 과목">
      <StudyCity days={days} today={st.today} w={439} h={152} />
    </Frame>
  );
}

function Daily({ d }: P) {
  const st = packOf(d);
  const days = dailySeries(st.recs, st.today - 13, st.today);
  const sum = days.reduce((a, x) => a + x.total, 0);
  return (
    <Frame label="날짜별 공부 시간" wide title="날짜별 공부" sub={`최근 14일 · 합계 ${hmText(sum)}`}>
      <DailyStack days={days} t={T} w={472} />
    </Frame>
  );
}

function Trend({ d }: P) {
  const st = packOf(d);
  const weeks = weeklyTrend(st.recs, st.today, 12);
  return (
    <Frame label="주별 추세" wide title="주별 추세" sub="12주 · 선은 4주 평균">
      <WeeklyTrend weeks={weeks} t={T} w={443} />
    </Frame>
  );
}

function Weekday({ d }: P) {
  const st = packOf(d);
  const avgs = weekdayAverages(dailySeries(st.recs, st.today - 27, st.today));
  const best = avgs.indexOf(Math.max(...avgs));
  return (
    <Frame label="요일별 평균" wide title="요일별 평균" sub={avgs[best] > 0 ? `최근 4주 · ${WEEKDAYS[best]}요일에 가장 많이` : "최근 4주"}>
      <WeekdayBars avgs={avgs} t={T} />
    </Frame>
  );
}

/** 과목 도넛 + 오른쪽 과목별 막대 (통계 화면의 도넛은 목록이 HTML이라 위젯용으로 SVG로 다시 그림) */
function Donut({ d }: P) {
  const by = subjectTotals(recent(d, 7));
  const total = RANKED_SUBJECTS.reduce((a, s) => a + by[s], 0);
  const [cx, cy, R] = [84, 72, 50];
  const C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <Frame label="이번 주 과목" wide title="이번 주 과목" sub="최근 7일">
      <svg viewBox="0 0 432 152">
        <circle cx={cx} cy={cy} r={R} fill="none" stroke="var(--surface-2)" strokeWidth={18} />
        {total > 0 &&
          RANKED_SUBJECTS.map((s) => {
            const frac = by[s] / total;
            if (!frac) return null;
            const seg = (
              <circle
                key={s}
                cx={cx}
                cy={cy}
                r={R}
                fill="none"
                stroke={SUBJECT_COLOR[s]}
                strokeWidth={18}
                strokeDasharray={`${f(Math.max(0, frac * C - 1.5))} ${f(C)}`}
                strokeDashoffset={f(-acc * C)}
                transform={`rotate(-90 ${cx} ${cy})`}
              />
            );
            acc += frac;
            return seg;
          })}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize="9.5" fill="var(--muted)">
          합계
        </text>
        <text x={cx} y={cy + 13} textAnchor="middle" fontSize="16" fontWeight={800} fill="var(--text)">
          {hShort(total)}
        </text>
        {RANKED_SUBJECTS.map((s, i) => {
          const y = 14 + i * 22;
          const pct = total ? by[s] / total : 0;
          const bx = 214;
          const bw = 158;
          return (
            <g key={s}>
              <rect x={172} y={y - 7} width={8} height={8} rx={2} fill={SUBJECT_COLOR[s]} />
              <text x={185} y={y} fontSize="10" fontWeight={700} fill="var(--text)">
                {s}
              </text>
              <rect x={bx} y={y - 5.5} width={bw} height={5} rx={2.5} fill="var(--surface-2)" />
              {pct > 0 && <rect x={bx} y={y - 5.5} width={f(Math.max(5, bw * pct))} height={5} rx={2.5} fill={SUBJECT_COLOR[s]} />}
              <text x={424} y={y} textAnchor="end" fontSize="9.5" fill="var(--muted)">
                {by[s] ? hShort(by[s]) : "-"}
              </text>
            </g>
          );
        })}
      </svg>
    </Frame>
  );
}

// ───────────────────────── 정사각 ─────────────────────────

function Stars({ d }: P) {
  const recs = recent(d, 28);
  return (
    <Frame label="공부 별자리" wide={false} title="공부 별자리" sub={`최근 4주 · 기록 ${recs.length}개 = 별`}>
      <Constellation recs={recs} t={T} />
    </Frame>
  );
}

function Orbits({ d }: P) {
  const recs = recent(d, 28);
  const by = subjectTotals(recs);
  const total = RANKED_SUBJECTS.reduce((a, s) => a + by[s], 0);
  return (
    <Frame label="공부 행성계" wide={false} title="공부 행성계" sub="최근 4주 · 위가 0시 · 크기 = 시간">
      <SubjectOrbits recs={recs} by={by} total={total} compact />
    </Frame>
  );
}

function Clock({ d }: P) {
  const hours = hourly(recent(d, 28));
  const chrono = chronotype(hours);
  return (
    <Frame label="24시간 시계" wide={false} title="24시간 시계" sub={chrono === "-" ? "최근 4주 · 시간대별 공부" : `최근 4주 · ${chrono}`}>
      <HourClock hours={hours} t={T} center={chrono === "-" ? "-" : chrono} />
    </Frame>
  );
}

function Radar({ d }: P) {
  const by = subjectTotals(recent(d, 28));
  return (
    <Frame label="과목 균형" wide={false} title="과목 균형" sub="최근 4주 · 과목별 공부 시간">
      <BalanceRadar by={by} t={T} />
    </Frame>
  );
}

export const STAT_SCENES = [
  { key: "st-donut", title: "이번 주 과목", note: "최근 7일 과목별 시간 도넛과 막대", wide: true, C: Donut },
  { key: "st-daily", title: "날짜별 공부", note: "최근 14일 과목별 누적 막대와 평균선", wide: true, C: Daily },
  { key: "st-timeline", title: "하루 타임라인", note: "최근 7일, 하루 24시간 중 언제 무엇을 공부했는지", wide: true, C: Timeline },
  { key: "st-rhythm", title: "공부 리듬", note: "최근 4주 요일 × 시간, 가장 뜨거운 칸에 점선 고리", wide: true, C: Rhythm },
  { key: "st-weekday", title: "요일별 평균", note: "최근 4주 요일마다 평균 공부 시간", wide: true, C: Weekday },
  { key: "st-trend", title: "주별 추세", note: "12주 주별 합계와 4주 이동 평균", wide: true, C: Trend },
  { key: "st-stream", title: "과목 흐름", note: "12주 동안 과목 구성이 불어나고 줄어드는 강줄기", wide: true, C: Stream },
  { key: "st-wave", title: "공부 음파", note: "최근 4주를 한 곡처럼 — 공부한 양이 소리 크기", wide: true, C: Wave },
  { key: "st-city", title: "한 달의 도시", note: "최근 31일, 건물 = 하루 · 불 켜진 창문 = 공부", wide: true, C: City },
  { key: "st-stars", title: "공부 별자리", note: "최근 4주 기록 하나하나가 하루 시계 위의 별", wide: false, C: Stars },
  { key: "st-orbits", title: "공부 행성계", note: "과목 = 행성, 자리 = 주로 시작한 시각", wide: false, C: Orbits },
  { key: "st-clock", title: "24시간 시계", note: "최근 4주 시간대별 공부량", wide: false, C: Clock },
  { key: "st-radar", title: "과목 균형", note: "최근 4주 과목별 시간 레이더", wide: false, C: Radar },
].map((s) => ({ ...s, path: "/stats", mood: "stats" as const, still: true }));
