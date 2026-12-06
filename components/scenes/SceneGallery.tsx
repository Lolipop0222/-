"use client";

import { useEffect, useMemo, useState } from "react";
import { useStudy } from "@/components/StudyProvider";
import { SCENES } from "@/components/scenes/Scenes";
import AnimatedScene from "@/components/scenes/AnimatedScene";
import { CANDIDATES } from "@/components/scenes/Candidates";
import { sceneData } from "@/lib/scenes";
import { dailySeries, streaks, toRecords } from "@/lib/stats";
import type { StudySession } from "@/lib/study";

/**
 * 통계 화면 「오늘의 풍경」 (2026-12-06). 기간과 상관없이 오늘·최근 7~14일 기록으로 그린 밤 풍경 5장.
 * 안드로이드 APK에서는 같은 그림을 홈 화면 위젯으로 놓을 수 있다(위젯 비율 그대로 — 가로 4×2, 달 2×2).
 */
export default function SceneGallery({ sessions, today }: { sessions: StudySession[]; today: number }) {
  const study = useStudy();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 5 * 60_000); // 하늘 색이 시각을 따라가게
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  const running = study.running && !study.running.lecture ? study.running.subject : null;
  const data = useMemo(() => {
    if (now === null) return null;
    const { recs } = toRecords(sessions);
    const days = dailySeries(recs, today - 60, today);
    return sceneData(days, today, now, running, streaks(days, today).current);
  }, [sessions, today, now, running]);
  if (!data) return null;
  const wide = SCENES.filter((s) => s.wide);
  const moon = SCENES.find((s) => !s.wide)!;
  return (
    <section className="space-y-3">
      <div className="px-1 pt-2">
        <h2 className="text-[17px] font-bold">오늘의 풍경</h2>
        <p className="mt-0.5 text-[12px] text-muted">내 공부가 만든 밤 풍경 — 공부할수록 불이 켜져요</p>
      </div>
      {wide.map((s) => (
        <figure key={s.key} className="night-scene">
          <div className="overflow-hidden rounded-[22px] border border-line">
            <AnimatedScene C={s.C} d={data} />
          </div>
          <figcaption className="mt-1.5 px-1 text-[12px] leading-snug text-muted">
            <b className="font-semibold text-text">{s.title}</b> · {s.note}
          </figcaption>
        </figure>
      ))}
      <div className="grid grid-cols-2 gap-3">
        <figure className="night-scene">
          <div className="overflow-hidden rounded-[22px] border border-line">
            <AnimatedScene C={moon.C} d={data} />
          </div>
          <figcaption className="mt-1.5 px-1 text-[12px] leading-snug text-muted">
            <b className="font-semibold text-text">{moon.title}</b> · {moon.note}
          </figcaption>
        </figure>
        <div className="rounded-[22px] border border-dashed border-line p-3.5 text-[12px] leading-relaxed text-muted">
          <p className="font-semibold text-text">홈 화면 위젯으로</p>
          <p className="mt-1">안드로이드 앱(APK)에서는 이 그림들을 홈 화면에 놓을 수 있어요. 빈 곳을 길게 누르고 → 위젯 → 대품타.</p>
          <p className="mt-1 text-faint">앱을 열어 둘 때마다 새로 그려지고, 위젯을 길게 눌러 「설정」에서 어떤 그림을 띄울지 골라요.</p>
        </div>
      </div>
      <div className="px-1 pt-4">
        <h2 className="text-[17px] font-bold">새 풍경 후보</h2>
        <p className="mt-0.5 text-[12px] text-muted">검토 중인 그림 {CANDIDATES.length}장 — 마음에 드는 것만 남길 거예요. 위젯에서도 미리 띄워 볼 수 있어요.</p>
      </div>
      {CANDIDATES.filter((c) => c.wide).map((c, i) => (
        <figure key={c.key} className="night-scene">
          <div className="overflow-hidden rounded-[22px] border border-line">
            <AnimatedScene C={c.C} d={data} />
          </div>
          <figcaption className="mt-1.5 px-1 text-[12px] leading-snug text-muted">
            <b className="font-semibold text-text">
              후보 {i + 1}. {c.title}
            </b>{" "}
            · {c.note}
          </figcaption>
        </figure>
      ))}
      <div className="grid grid-cols-2 gap-3">
        {CANDIDATES.filter((c) => !c.wide).map((c, i) => (
          <figure key={c.key} className="night-scene">
            <div className="overflow-hidden rounded-[22px] border border-line">
              <AnimatedScene C={c.C} d={data} />
            </div>
            <figcaption className="mt-1.5 px-1 text-[12px] leading-snug text-muted">
              <b className="font-semibold text-text">
                후보 {CANDIDATES.filter((x) => x.wide).length + i + 1}. {c.title}
              </b>{" "}
              · {c.note}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
