"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useStudy } from "@/components/StudyProvider";
import { SCENES } from "@/components/scenes/Scenes";
import AnimatedScene from "@/components/scenes/AnimatedScene";
import { phaseOf } from "@/components/scenes/kit";
import { MORE } from "@/components/scenes/registry";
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
  // 공부 중인 시간도 그림에 (1분 단위로만 다시 그림)
  const runSec = running ? Math.floor(study.elapsed / 60) * 60 : 0;
  const data = useMemo(() => {
    if (now === null) return null;
    const { recs } = toRecords(sessions);
    const days = dailySeries(recs, today - 60, today);
    return sceneData(days, today, now, running, streaks(days, today).current, undefined, undefined, runSec);
  }, [sessions, today, now, running, runSec]);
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
        <figure key={s.key} className="night-scene" data-ph={phaseOf(data.hour)}>
          <div className="overflow-hidden rounded-[22px] border border-line">
            <AnimatedScene C={s.C} d={data} />
          </div>
          <figcaption className="mt-1.5 px-1 text-[12px] leading-snug text-muted">
            <b className="font-semibold text-text">{s.title}</b> · {s.note}
          </figcaption>
        </figure>
      ))}
      <div className="grid grid-cols-2 gap-3">
        <figure className="night-scene" data-ph={phaseOf(data.hour)}>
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
      <Link href="/stats/scenes" className="flex items-center gap-3 rounded-[22px] border border-line bg-surface px-4 py-3.5 active:bg-surface-2">
        <span className="night-scene flex -space-x-1.5" aria-hidden>
          {["var(--dy-dawn-2)", "var(--dy-sky-1)", "var(--dy-dusk-2)", "var(--nt-night-2)"].map((c) => (
            <span key={c} className="size-5 rounded-full border-2 border-surface" style={{ background: c }} />
          ))}
        </span>
        <span className="min-w-0 flex-1">
          <b className="block text-[14px] font-semibold">위젯 그림 {MORE.length}장 더 보기</b>
          <span className="block truncate text-[12px] text-muted">새벽·낮·노을·밤 풍경과 통계 그래프 — 위젯에 띄울 수 있어요</span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-faint" />
      </Link>
    </section>
  );
}
