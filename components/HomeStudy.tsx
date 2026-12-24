"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Play } from "lucide-react";
import { ThemeIcon } from "@/lib/themeIcons";
import { useStudy } from "@/components/StudyProvider";
import { Badge, Card } from "@/components/ui";
import { hm, hms } from "@/lib/format";
import { getRanking, type RankRow } from "@/lib/study";
import { RANKED_SUBJECTS, SUBJECT_COLOR } from "@/lib/subjects";

const DAILY_GOAL_SEC = 5 * 3600;

/** 홈의 오늘 공부 카드 — 오늘 공부 시간(과목별)과 공부 시작 */
export default function HomeStudy() {
  const study = useStudy();
  const { todaySec, todayBySubject } = study.summary;
  const goalPct = Math.min(100, Math.round((todaySec / DAILY_GOAL_SEC) * 100));
  const studied = RANKED_SUBJECTS.filter((s) => todayBySubject[s] >= 60);

  return (
    <>
      {/* 오늘 공부 */}
      <Card flush className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[13px] text-muted">오늘 공부한 시간</p>
            <p className="num mt-1 text-[34px] font-bold leading-tight">{study.ready ? hm(todaySec) : "–"}</p>
          </div>
          <Badge tone="accent">목표 {goalPct}%</Badge>
        </div>

        {/* 과목별 비율 막대 (목표 5시간 기준) */}
        <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-surface-2">
          {RANKED_SUBJECTS.map((s) => (
            <div key={s} style={{ width: `${(todayBySubject[s] / DAILY_GOAL_SEC) * 100}%`, background: SUBJECT_COLOR[s] }} />
          ))}
        </div>
        {studied.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
            {studied.map((s) => (
              <li key={s} className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: SUBJECT_COLOR[s] }} />
                {s} <span className="num text-text">{hm(todayBySubject[s])}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[12px] text-faint">오늘은 아직 기록이 없어요</p>
        )}
        {(study.summary.todayLectureSec >= 60 || study.summary.todayEtcSec >= 60) && (
          <p className="mt-2 text-[12px] text-faint">
            {[
              study.summary.todayLectureSec >= 60 ? `+ 인강 ${hm(study.summary.todayLectureSec)}` : null,
              study.summary.todayEtcSec >= 60 ? `+ 기타 ${hm(study.summary.todayEtcSec)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}{" "}
            (총 공부 시간·순위 제외)
          </p>
        )}

        <Link
          href="/timer"
          className={`mt-5 flex h-14 items-center justify-center gap-2 rounded-2xl text-[16px] font-bold active:scale-[0.98] ${
            study.running ? "bg-live-soft text-live" : "bg-accent text-bg"
          }`}
        >
          {study.running ? (
            <>
              <span className="live-dot size-2 rounded-full bg-live" />
              {study.running.subject} 공부 중 · <span className="num">{hms(study.elapsed)}</span>
            </>
          ) : (
            <>
              <Play size={18} fill="currentColor" />
              공부 시작
            </>
          )}
        </Link>
      </Card>

    </>
  );
}

const DOW = ["월", "화", "수", "목", "금", "토", "일"];

/** 홈의 이번 주 통계(크게, /stats로) + 전교 순위 한 줄 */
export function HomeWeek() {
  const study = useStudy();
  const { weekSec, weekDays } = study.summary;
  // 전교 순위 — 기록이 저장될 때마다 다시 읽는다
  const [rank, setRank] = useState<{ me: RankRow; ahead?: RankRow; total: number } | null>(null);
  useEffect(() => {
    let alive = true;
    getRanking("school", null).then(
      (rows) => {
        const i = rows.findIndex((r) => r.is_me);
        if (alive && i >= 0) setRank({ me: rows[i], ahead: rows.slice(0, i).reverse().find((r) => r.total_sec > rows[i].total_sec), total: rows.length });
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [study.version]);

  const [todayIdx, setTodayIdx] = useState(-1);
  useEffect(() => {
    const id = setTimeout(() => setTodayIdx((new Date(Date.now() + 9 * 3600_000).getUTCDay() + 6) % 7), 0);
    return () => clearTimeout(id);
  }, []);
  const studiedDays = weekDays.filter((s) => s >= 60).length;
  const avg = studiedDays ? Math.round(weekSec / Math.max(1, todayIdx + 1)) : 0;
  const max = Math.max(...weekDays, 1);

  return (
    <>
      <Link href="/stats" className="block">
        <Card flush className="p-5 active:bg-surface-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-[13px] text-muted">
                <ThemeIcon slot="stats" size={15} className="text-accent" /> 이번 주 공부
              </p>
              <p className="num mt-1 text-[26px] font-bold leading-tight">{study.ready ? hm(weekSec) : "–"}</p>
              <p className="mt-0.5 text-[12px] text-muted">
                {study.ready && weekSec > 0 ? `하루 평균 ${hm(avg)} · ${studiedDays}일 공부` : "월요일부터 쌓여요"}
              </p>
            </div>
            <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] font-bold text-accent">
              통계 보기 <ChevronRight size={14} />
            </span>
          </div>
          <div className="mt-4 flex h-20 items-end gap-1.5">
            {weekDays.map((sec, i) => (
              <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <div
                  className={`w-full rounded-md ${sec > 0 ? "bg-accent" : "bg-surface-2"}`}
                  style={{ height: `${Math.max(6, (sec / max) * 100)}%`, opacity: sec > 0 ? (i === todayIdx ? 1 : 0.45 + (sec / max) * 0.4) : 1 }}
                  title={`${DOW[i]} ${hm(sec)}`}
                />
                <span className={`text-[11px] ${i === todayIdx ? "font-bold text-accent" : "text-faint"}`}>{DOW[i]}</span>
              </div>
            ))}
          </div>
        </Card>
      </Link>

      <Link href="/timer#ranking" className="block">
        <Card className="flex items-center gap-3 py-3 active:bg-surface-2">
          <ThemeIcon slot="rank" size={18} className="shrink-0 text-warn" />
          <p className="text-[13px] text-muted">전교 순위</p>
          {rank ? (
            <p className="num min-w-0 flex-1 truncate text-right text-[13px]">
              <b className="text-[16px]">{rank.me.rank}</b>
              <span className="text-muted">위 / {rank.total}명</span>
              <span className="ml-2 text-[12px] text-muted">
                {rank.ahead ? (
                  <>
                    앞사람과 <span className="font-semibold text-accent">{hm(rank.ahead.total_sec - rank.me.total_sec)}</span>
                  </>
                ) : rank.me.total_sec > 0 ? (
                  "지금 1등!"
                ) : (
                  ""
                )}
              </span>
            </p>
          ) : (
            <p className="flex-1 text-right text-[13px] text-faint">–</p>
          )}
          <ChevronRight size={18} className="shrink-0 text-faint" />
        </Card>
      </Link>
    </>
  );
}
