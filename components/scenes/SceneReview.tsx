"use client";

import { useEffect, useMemo, useState } from "react";
import { AppLoader } from "@/components/BrandLoader";
import { useStudy } from "@/components/StudyProvider";
import AnimatedScene from "@/components/scenes/AnimatedScene";
import { PHASE_HOUR, phaseOf, type Phase } from "@/components/scenes/kit";
import { ALL_SCENES, MOODS, type SceneDef } from "@/components/scenes/registry";
import { ErrorText, Segmented } from "@/components/ui";
import { sampleSceneData, sceneData, type LecturePack, type SceneData } from "@/lib/scenes";
import { loadLecturePack } from "@/lib/lectures";
import { dailySeries, dayNoStart, kstDayNo, streaks, toRecords } from "@/lib/stats";
import { loadSessionsSince, type StudySession } from "@/lib/study";
import { koreanError } from "@/lib/supabase";
import { installedScenes, type InstalledScenes } from "@/lib/widget";
import { daysUntil } from "@/lib/dday";
import { useDdays } from "@/lib/useDdays";

const SOURCES = ["내 기록", "예시"] as const;
/** 시간대 미리 보기 (2026-12-07, 위젯이 시각에 따라 낮·밤 풍경을 바꾸므로) */
const TIMES = ["지금", "새벽", "낮", "노을", "밤"] as const;
const TIME_PHASE: Record<(typeof TIMES)[number], Phase | null> = { 지금: null, 새벽: "dawn", 낮: "day", 노을: "dusk", 밤: "night" };

/**
 * 풍경 모음 (/stats/scenes, 2026-12-06). 처음 5장 + 후보 중 사용자가 고른 것, 새벽·낮·노을·밤으로 묶어 번호를 붙인다
 * ("몇 번 바꿔 줘"라고 말하기 쉽게). 기록이 적으면 「예시」로 차오른 모습을 본다.
 */
export default function SceneReview() {
  const study = useStudy();
  const ddays = useDdays();
  const [now, setNow] = useState<number | null>(null);
  const [sessions, setSessions] = useState<StudySession[] | null>(null);
  const [lec, setLec] = useState<LecturePack | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<(typeof SOURCES)[number]>("내 기록");
  const [time, setTime] = useState<(typeof TIMES)[number]>("지금");
  // 안드로이드 앱이면 홈 화면에 놓인 위젯과 그 크기 (잘림을 살펴볼 때 스크린샷으로 받으려고, 2026-12-07)
  const [widgets, setWidgets] = useState<InstalledScenes | null>(null);
  useEffect(() => {
    let alive = true;
    installedScenes().then((r) => alive && r.keys.length > 0 && setWidgets(r));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const id = setInterval(() => setNow(Date.now()), 5 * 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  const today = now === null ? null : kstDayNo(now);
  useEffect(() => {
    if (today === null) return;
    let alive = true;
    loadSessionsSince(dayNoStart(today - 111)).then(
      (s) => {
        if (!alive) return;
        setSessions(s);
        // 인강 그림용 커리·강 수
        loadLecturePack(s).then((p) => alive && setLec(p));
      },
      (e) => alive && setError(koreanError(e)),
    );
    return () => {
      alive = false;
    };
  }, [today, study.version]);
  const running = study.running && !study.running.lecture ? study.running.subject : null;
  // 공부 중인 시간도 그림에 (1분 단위로만 다시 그림)
  const runSec = running ? Math.floor(study.elapsed / 60) * 60 : 0;
  const mine = useMemo(() => {
    if (now === null || today === null || !sessions) return null;
    // 통계 그림(12주 흐름·추세)까지 그리려고 16주를 읽는다
    const { recs } = toRecords(sessions);
    const days = dailySeries(recs, today - 111, today);
    const sd = sceneData(days, today, now, running, streaks(days, today).current, recs, lec, runSec);
    // 디데이 그림용 — 다가오는 것만
    const dd = ddays.today ? ddays.items.map((i) => ({ title: i.title, days: daysUntil(i.date, ddays.today) })).filter((x) => x.days >= 0) : [];
    return { ...sd, dd };
  }, [sessions, now, today, running, lec, runSec, ddays.items, ddays.today]);
  const base = source === "예시" && now !== null ? sampleSceneData(now) : mine;
  const tp = TIME_PHASE[time];
  const data = base && tp ? { ...base, hour: PHASE_HOUR[tp] } : base;

  let no = 0;
  const num = new Map<string, number>();
  for (const m of MOODS) for (const s of ALL_SCENES.filter((x) => x.mood === m.mood)) num.set(s.key, ++no);

  return (
    <div className="space-y-4">
      <p className="text-[13px] leading-relaxed text-muted">
        내 공부로 그린 풍경과 통계 그래프 {ALL_SCENES.length}장이에요. 안드로이드 앱에서는 홈 화면 위젯을 길게 눌러 「설정」에서 어떤 그림을 띄울지 골라요. 위젯 풍경은 시각에 따라 새벽·낮·노을·밤으로 바뀌어요.
      </p>
      <Segmented items={SOURCES} value={source} onChange={setSource} />
      <Segmented items={TIMES} value={time} onChange={setTime} />
      {error && source === "내 기록" && <ErrorText>{error}</ErrorText>}
      {!data ? (
        !error && <AppLoader label="풍경 그리는 중…" />
      ) : (
        MOODS.map((m) => {
          const list = ALL_SCENES.filter((x) => x.mood === m.mood);
          if (!list.length) return null;
          return (
            <section key={m.mood} className="space-y-3 pt-2">
              <div className="px-1">
                <h2 className="text-[17px] font-bold">
                  {m.label} <span className="text-[13px] font-medium text-faint">{list.length}장</span>
                </h2>
                <p className="mt-0.5 text-[12px] text-muted">{m.sub}</p>
              </div>
              {list
                .filter((s) => s.wide)
                .map((s) => (
                  <Item key={s.key} s={s} n={num.get(s.key)!} d={data} />
                ))}
              <div className="grid grid-cols-2 gap-3">
                {list
                  .filter((s) => !s.wide)
                  .map((s) => (
                    <Item key={s.key} s={s} n={num.get(s.key)!} d={data} />
                  ))}
              </div>
            </section>
          );
        })
      )}
      {widgets && (
        <p className="px-1 pt-2 text-[11px] leading-relaxed text-faint">
          홈 화면 위젯:{" "}
          {widgets.keys
            .map((k) => `${ALL_SCENES.find((x) => x.key === k)?.title ?? k} ${widgets.dbg[k] ?? (widgets.px[k] ? `${widgets.px[k][0]}×${widgets.px[k][1]}px` : "크기 모름")}`)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}

function Item({ s, n, d }: { s: SceneDef; n: number; d: SceneData }) {
  return (
    <figure className="night-scene" data-ph={phaseOf(d.hour)}>
      <div className="overflow-hidden rounded-[22px] border border-line">
        {s.still ? <s.C d={d} /> : <AnimatedScene C={s.C} d={d} />}
      </div>
      <figcaption className="mt-1.5 px-1 text-[12px] leading-snug text-muted">
        <b className="font-semibold text-text">
          {n}. {s.title}
        </b>{" "}
        · {s.note}
      </figcaption>
    </figure>
  );
}
