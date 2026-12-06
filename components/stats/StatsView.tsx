"use client";

/**
 * 공부 통계 본문 (숫자 10개 + 그래프 + 아트로 보기 5개 — components/stats/ArtCharts.tsx). 내 통계(app/stats)와 관리자 학생 관리(app/me/admin/students)가 같이 쓴다.
 * 기록(StudySession[])만 주면 lib/stats.ts로 계산한다.
 * 기록 방식 (2026-11-22): 타이머와 직접 입력(전자기기 금지인 야자 — 끝나고 "몇 시~몇 시" 입력)이 섞이면
 *  전체/타이머/직접 입력으로 나눠 볼 수 있고, "기록 방식" 그래프가 생긴다. 집중도(앱 이탈)는 타이머 기록으로만 잰다.
 */

import { useMemo, useState, type ReactNode } from "react";
import { Card, Segmented } from "@/components/ui";
import { BalanceRadar, DailyStack, Heatmap, HourClock, LengthHistogram, SourceBars, SourceRatio, SubjectDonut, WeekdayBars, WeeklyTrend } from "@/components/stats/Charts";
import { Constellation, DayBarcode, RhythmGrid, SubjectStream } from "@/components/stats/CreativeCharts";
import { StudyCity, StudyWave, SubjectFlower, SubjectOrbits, TreeRings } from "@/components/stats/ArtCharts";
import { useChartTheme } from "@/lib/chartTheme";
import {
  WEEKDAYS,
  avgFirstStart,
  clockText,
  highlights,
  minuteOfDay,
  rhythmGrid,
  weeklyBySubject,
  chronotype,
  dailySeries,
  dayLabel,
  hourly,
  hmText,
  lengthHistogram,
  sourceSeries,
  subjectTotals,
  summarize,
  toRecords,
  weekdayAverages,
  weekdayOf,
  weeklyTrend,
  type Rec,
} from "@/lib/stats";
import type { StudySession } from "@/lib/study";
import { RANKED_SUBJECTS, SUBJECT_COLOR } from "@/lib/subjects";

/** 잔디 그림은 기간이 짧아도 최소 16주를 보여 준다 */
export const HEATMAP_MIN_DAYS = 16 * 7;

export const SOURCES = ["전체", "타이머", "직접 입력"] as const;
export type Source = (typeof SOURCES)[number];

/** 기간 n일(오늘까지)의 통계 한 벌. source로 타이머·직접 입력 기록만 볼 수 있다 */
export function buildView(today: number, sessions: StudySession[], n: number, source: Source = "전체") {
  const from = today - n + 1;
  const { recs: all, lectures } = toRecords(sessions);
  const recs = source === "전체" ? all : all.filter((r) => r.manual === (source === "직접 입력"));
  const inP = (r: { day: number }) => r.day >= from && r.day <= today;
  const cur: Rec[] = recs.filter(inP);
  const prev = recs.filter((r) => r.day >= from - n && r.day < from);
  const days = dailySeries(recs, from, today);
  const hours = hourly(cur);
  const streamWeeks = weeklyBySubject(recs, today, n >= 365 ? 26 : n >= 90 ? 13 : 8);
  return {
    n,
    source,
    sources: sourceSeries(all.filter(inP), from, today),
    days,
    heat: dailySeries(recs, Math.min(from, today - HEATMAP_MIN_DAYS + 1), today),
    sum: summarize(cur, prev, days, today, lectures.filter(inP)),
    by: subjectTotals(cur),
    wd: weekdayAverages(days),
    hours,
    chrono: chronotype(hours),
    firstStart: avgFirstStart(cur),
    trend: weeklyTrend(recs, today, n >= 365 ? 26 : 12),
    hist: lengthHistogram(cur),
    // 더 많은 보기 (2026-12-06)
    cur,
    rhythm: rhythmGrid(cur),
    barcodeDays: Array.from({ length: Math.min(n, 14) }, (_, i) => today - Math.min(n, 14) + 1 + i),
    stream: streamWeeks,
    high: highlights(cur, streamWeeks),
    today,
  };
}
export type StatsViewData = ReturnType<typeof buildView>;

/**
 * 기록 방식 고르기 + 통계 본문. 직접 입력 기록이 하나도 없으면 고르기 칸은 안 보인다.
 * empty = 그 기간에 기록이 없을 때 보여 줄 것
 */
export function StatsPanel({ today, sessions, n, empty }: { today: number; sessions: StudySession[]; n: number; empty: ReactNode }) {
  const [source, setSource] = useState<Source>("전체");
  const hasManual = useMemo(() => sessions.some((s) => s.manual), [sessions]);
  const src = hasManual ? source : "전체";
  const v = useMemo(() => buildView(today, sessions, n, src), [today, sessions, n, src]);
  return (
    <>
      {hasManual && <Segmented items={SOURCES} value={src} onChange={setSource} />}
      {v.sum.sessions === 0 ? empty : <StatsBody v={v} />}
    </>
  );
}

export function StatsBody({ v }: { v: StatsViewData }) {
  const t = useChartTheme();
  const s = v.sum;
  const bestWd = v.wd.indexOf(Math.max(...v.wd));
  const ranked = RANKED_SUBJECTS.filter((x) => v.by[x] > 0).sort((a, b) => v.by[b] - v.by[a]);
  const least = RANKED_SUBJECTS.slice().sort((a, b) => v.by[a] - v.by[b])[0];
  const fs = v.firstStart;
  return (
    <>
      {/* 숫자로 보기 */}
      <div className="grid grid-cols-2 gap-2.5">
        <Kpi label="총 공부" value={hmText(s.total)} hint={s.change === null ? "지난 기간 기록 없음" : `지난 ${v.n}일보다 ${s.change >= 0 ? "+" : ""}${Math.round(s.change)}%`} tone={s.change === null ? undefined : s.change >= 0 ? "up" : "down"} />
        <Kpi label="하루 평균" value={hmText(s.avgPerDay)} hint={`공부한 날만 보면 중앙값 ${hmText(s.medianActive)}`} />
        <Kpi label="공부한 날" value={`${s.activeDays}일`} hint={`${s.periodDays}일 중 ${Math.round((s.activeDays / s.periodDays) * 100)}%`} bar={s.activeDays / s.periodDays} />
        <Kpi label="꾸준함 점수" value={`${s.consistency}점`} hint="공부한 날 비율 + 하루 시간의 고른 정도" bar={s.consistency / 100} />
        <Kpi label="연속 공부" value={`${s.streak.current}일째`} hint={`이 기간 최장 ${s.streak.best}일 (하루 30분 이상)`} />
        {v.source === "직접 입력" ? (
          <Kpi label="직접 입력 비율" value={`${Math.round((v.sources.reduce((a, d) => a + d.manual, 0) / Math.max(1, v.sources.reduce((a, d) => a + d.manual + d.timer, 0))) * 100)}%`} hint="이 기간 공부 중 직접 입력한 시간" />
        ) : (
          <Kpi label="집중도" value={s.manualSec >= s.total ? "-" : `${Math.round(s.focusRate * 100)}%`} hint="타이머 기록 중 앱을 한 번도 안 벗어난 비율" bar={s.manualSec >= s.total ? undefined : s.focusRate} />
        )}
        <Kpi label="한 번 평균" value={hmText(s.avgSession)} hint={`기록 ${s.sessions}번${s.manualCount && v.source === "전체" ? ` (직접 입력 ${s.manualCount}번)` : ""}`} />
        <Kpi label="최장 기록" value={s.longest ? hmText(s.longest.sec) : "-"} hint={s.longest ? `${dayLabel(s.longest.day)} · ${s.longest.subject}${s.longest.manual ? " · 직접 입력" : ""}` : ""} />
        <Kpi label="최고의 날" value={s.best ? hmText(s.best.total) : "-"} hint={s.best ? `${dayLabel(s.best.day)} (${WEEKDAYS[weekdayOf(s.best.day)]})` : ""} />
        <Kpi label="평균 시작 시각" value={fs === null ? "-" : `${Math.floor(fs / 60)}:${String(Math.round(fs % 60)).padStart(2, "0")}`} hint={v.chrono} />
      </div>
      {s.lectureSec > 0 && <p className="px-1 text-[12px] text-faint">참고: 이 기간 인강 {hmText(s.lectureSec)} (위 통계에는 빠져 있어요)</p>}

      <ChartCard title={v.n > 62 ? "주별 공부 시간" : "날짜별 공부 시간"} note="막대는 과목별로 쌓았어요 · 점선은 평균">
        <DailyStack days={v.days} t={t} />
        <SubjectLegend />
      </ChartCard>

      {v.source === "전체" && s.manualSec > 0 && (
        <ChartCard title="기록 방식" note="타이머로 잰 시간과 끝나고 직접 입력한 시간 · 빗금이 직접 입력">
          <SourceRatio timer={s.total - s.manualSec} manual={s.manualSec} />
          <div className="mt-3">
            <SourceBars days={v.sources} t={t} />
          </div>
        </ChartCard>
      )}

      <Moments v={v} />

      <ChartCard title="과목 비율" note={ranked.length ? `가장 많이 한 과목은 ${ranked[0]} (${hmText(v.by[ranked[0]])})` : ""}>
        <SubjectDonut by={v.by} t={t} />
      </ChartCard>

      <ChartCard title="과목 균형" note={`가장 많이 한 과목을 바깥 끝(100%)으로 봐요 · 가장 적은 과목: ${least}`}>
        <BalanceRadar by={v.by} t={t} />
      </ChartCard>

      <ChartCard title="요일별 평균" note={v.wd[bestWd] > 0 ? `${WEEKDAYS[bestWd]}요일에 가장 많이 해요 (평균 ${hmText(v.wd[bestWd])})` : ""}>
        <WeekdayBars avgs={v.wd} t={t} />
      </ChartCard>

      <ChartCard title="하루 중 공부한 시간대" note="24시간 시계 · 바깥으로 길수록 그 시간에 많이 했어요">
        <HourClock hours={v.hours} t={t} center={v.chrono} />
      </ChartCard>

      <ChartCard title="공부 리듬" note="요일 × 시간 · 점이 클수록 그 시간에 많이 했어요 (점선 = 가장 뜨거운 칸)">
        <RhythmGrid grid={v.rhythm} t={t} />
      </ChartCard>

      <ChartCard title="하루 타임라인" note={`최근 ${v.barcodeDays.length}일 · 언제 무엇을 공부했는지 (과목 색)`}>
        <DayBarcode recs={v.cur} days={v.barcodeDays} today={v.today} />
        <SubjectLegend />
      </ChartCard>

      <ChartCard title="공부 잔디" note="칸이 진할수록 많이 한 날 (공부한 날을 4등분)">
        <Heatmap days={v.heat} t={t} />
      </ChartCard>

      <ChartCard title="주별 추세" note="막대 = 그 주 합계 · 선 = 최근 4주 평균 (이동 평균)">
        <WeeklyTrend weeks={v.trend} t={t} />
      </ChartCard>

      <ChartCard title="한 번에 얼마나 공부하나요" note={`기록 ${s.sessions}번의 길이 분포 · 평균 ${hmText(s.avgSession)}`}>
        <LengthHistogram bins={v.hist} t={t} />
      </ChartCard>

      <ChartCard title="공부 별자리" note="기록 하나가 별 하나 · 각도 = 시작한 시각, 바깥일수록 오래 · 같은 날 기록은 선으로 이어져요">
        <Constellation recs={v.cur} t={t} />
      </ChartCard>

      <ChartCard title="과목 흐름" note="주마다 과목이 차지한 몫 · 띠가 굵을수록 많이 했어요">
        <SubjectStream weeks={v.stream} />
        <SubjectLegend />
      </ChartCard>

      {/* 아트로 보기 (2026-12-06) — 정확한 숫자보다 느낌. 카드마다 읽는 법 */}
      <div className="px-1 pt-3">
        <h2 className="text-[17px] font-bold">아트로 보기</h2>
        <p className="mt-0.5 text-[12px] text-muted">숫자 대신 그림으로 — 내 공부가 어떤 모양인지</p>
      </div>
      <ChartCard title="공부 나이테" note={`가운데가 첫날, 바깥 껍질이 오늘 · 나이테가 굵을수록 그${v.n > 62 ? " 주" : "날"} 많이 했고, 색은 가장 많이 한 과목`}>
        <TreeRings days={v.days} />
      </ChartCard>
      <ChartCard title="과목 꽃" note="꽃잎 하나가 과목 하나 · 길수록 많이 했어요 · 가운데 금빛 수술은 공부한 날 수">
        <SubjectFlower by={v.by} activeDays={s.activeDays} total={s.total} />
      </ChartCard>
      <ChartCard title="공부 도시" note={`건물 하나가 ${v.n > 31 ? "한 주" : "하루"} · 불 켜진 창문이 공부한 시간, 창문 색이 과목 · 오늘 건물엔 깜빡이는 안테나`}>
        <StudyCity days={v.days} today={v.today} />
      </ChartCard>
      <ChartCard title="공부 음파" note="이 기간을 한 곡처럼 — 시간 순서대로, 공부한 양이 소리 크기 · 색은 그때 가장 많이 한 과목">
        <StudyWave recs={v.cur} from={v.today - v.n + 1} to={v.today} />
      </ChartCard>
      <ChartCard title="공부 행성계" note="과목이 행성 · 궤도 위 자리는 그 과목을 주로 공부하는 시각(위가 0시) · 행성 크기 = 시간, 작은 위성 = 공부한 날, 꼬리 = 몫">
        <SubjectOrbits recs={v.cur} by={v.by} total={s.total} />
      </ChartCard>
    </>
  );
}

/** 이 기간의 순간들 — 기록에서 찾은 재미있는 순간 */
function Moments({ v }: { v: StatsViewData }) {
  const h = v.high;
  const items: { k: string; v: string; sub: string }[] = [];
  if (h.latest) items.push({ k: "가장 늦게까지", v: clockText(h.latest.endMin), sub: `${dayLabel(h.latest.rec.day)} · ${h.latest.rec.subject}` });
  if (h.earliest) items.push({ k: "가장 일찍 시작", v: clockText(minuteOfDay(h.earliest.start)), sub: `${dayLabel(h.earliest.day)} · ${h.earliest.subject}` });
  if (h.bestWeek && v.n > 7) items.push({ k: "최고의 주", v: hmText(h.bestWeek.total), sub: `${dayLabel(h.bestWeek.week)}주` });
  if (h.mostSubjects) items.push({ k: "하루 최다 과목", v: `${h.mostSubjects.count}과목`, sub: `${dayLabel(h.mostSubjects.day)} (10분 이상씩)` });
  const exams = Math.floor(v.sum.total / (80 * 60));
  if (exams > 0) items.push({ k: "수능 국어 시간으로", v: `${exams}번`, sub: "80분짜리 시험을 이만큼 풀 시간" });
  if (!items.length) return null;
  return (
    <Card>
      <h2 className="text-[15px] font-bold">이 기간의 순간들</h2>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        {items.map((it) => (
          <div key={it.k} className="min-w-0 rounded-xl bg-surface-2 px-3 py-2.5">
            <p className="text-[11px] text-muted">{it.k}</p>
            <p className="num truncate text-[18px] font-bold">{it.v}</p>
            <p className="truncate text-[11px] text-faint">{it.sub}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Kpi({ label, value, hint, bar, tone }: { label: string; value: string; hint?: string; bar?: number; tone?: "up" | "down" }) {
  return (
    <Card flush className="min-w-0 p-3.5">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="num mt-0.5 truncate text-[19px] font-bold">{value}</p>
      {bar !== undefined && (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, Math.min(100, bar * 100))}%` }} />
        </div>
      )}
      {hint && <p className={`mt-1 line-clamp-2 text-[11px] leading-snug ${tone === "up" ? "text-live" : tone === "down" ? "text-danger" : "text-faint"}`}>{hint}</p>}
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

function SubjectLegend() {
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
      {RANKED_SUBJECTS.map((s) => (
        <span key={s} className="flex items-center gap-1 text-[11px] text-muted">
          <span className="size-2 rounded-sm" style={{ background: SUBJECT_COLOR[s] }} />
          {s}
        </span>
      ))}
    </div>
  );
}
