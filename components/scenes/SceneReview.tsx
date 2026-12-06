"use client";

import { useEffect, useMemo, useState } from "react";
import { AppLoader } from "@/components/BrandLoader";
import { useStudy } from "@/components/StudyProvider";
import AnimatedScene from "@/components/scenes/AnimatedScene";
import { CANDIDATE_SCENES, MOODS, type SceneDef } from "@/components/scenes/registry";
import { ErrorText, Segmented } from "@/components/ui";
import { sampleSceneData, sceneData, type SceneData } from "@/lib/scenes";
import { dailySeries, dayNoStart, kstDayNo, streaks, toRecords } from "@/lib/stats";
import { loadSessionsSince, type StudySession } from "@/lib/study";
import { koreanError } from "@/lib/supabase";

const SOURCES = ["내 기록", "예시"] as const;

/**
 * 새 풍경 후보 검토 (/stats/scenes, 2026-12-06). 사용자가 고른 것만 남기고 지운다.
 * 새벽·낮·노을·밤으로 묶고, 번호를 붙여 "몇 번이 좋아요"라고 말하기 쉽게. 기록이 적으면 「예시」로 차오른 모습을 본다.
 */
export default function SceneReview() {
  const study = useStudy();
  const [now, setNow] = useState<number | null>(null);
  const [sessions, setSessions] = useState<StudySession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<(typeof SOURCES)[number]>("내 기록");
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
    loadSessionsSince(dayNoStart(today - 60)).then(
      (s) => alive && setSessions(s),
      (e) => alive && setError(koreanError(e)),
    );
    return () => {
      alive = false;
    };
  }, [today, study.version]);
  const running = study.running && !study.running.lecture ? study.running.subject : null;
  const mine = useMemo(() => {
    if (now === null || today === null || !sessions) return null;
    const days = dailySeries(toRecords(sessions).recs, today - 60, today);
    return sceneData(days, today, now, running, streaks(days, today).current);
  }, [sessions, now, today, running]);
  const data = source === "예시" && now !== null ? sampleSceneData(now) : mine;

  let no = 0;
  const num = new Map<string, number>();
  for (const m of MOODS) for (const s of CANDIDATE_SCENES.filter((x) => x.mood === m.mood)) num.set(s.key, ++no);

  return (
    <div className="space-y-4">
      <p className="text-[13px] leading-relaxed text-muted">
        후보 {CANDIDATE_SCENES.length}장이에요. 마음에 드는 번호를 알려 주면 그것만 남기고 정리할게요. 안드로이드 위젯 「설정」에서도 미리 띄워 볼 수 있어요.
      </p>
      <Segmented items={SOURCES} value={source} onChange={setSource} />
      {error && source === "내 기록" && <ErrorText>{error}</ErrorText>}
      {!data ? (
        !error && <AppLoader label="풍경 그리는 중…" />
      ) : (
        MOODS.map((m) => {
          const list = CANDIDATE_SCENES.filter((x) => x.mood === m.mood);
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
    </div>
  );
}

function Item({ s, n, d }: { s: SceneDef; n: number; d: SceneData }) {
  return (
    <figure className="night-scene">
      <div className="overflow-hidden rounded-[22px] border border-line">
        <AnimatedScene C={s.C} d={d} />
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
