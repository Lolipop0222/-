"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { ThemeIcon } from "@/lib/themeIcons";
import { kstToday } from "@/lib/dday";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { usePlanner } from "@/lib/usePlanner";

/** 홈의 오늘 플래너 — 완료 진행 막대와 오늘 할 일 (안 끝낸 것 먼저, 4개까지) */
export default function HomePlanner() {
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setToday(kstToday()), 0);
    return () => clearTimeout(id);
  }, []);
  const p = usePlanner(today);
  const total = p.tasks.length;
  const done = p.tasks.filter((t) => t.done).length;
  const list = [...p.tasks.filter((t) => !t.done), ...p.tasks.filter((t) => t.done)].slice(0, 4);
  const more = total - list.length;

  return (
    <Link href="/planner" className="card block rounded-2xl border border-line bg-surface p-5 active:bg-surface-2">
      <div className="flex items-center gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <ThemeIcon slot="planner" size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-muted">오늘의 플래너</p>
          <p className="text-[17px] font-bold leading-tight">
            {total === 0 ? (
              "오늘 할 공부 적기"
            ) : done === total ? (
              "오늘 할 일 끝! 🎉"
            ) : (
              <>
                <span className="num">{done}</span>
                <span className="text-muted">/{total}</span> 완료
              </>
            )}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] font-bold text-accent">
          플래너 <ChevronRight size={14} />
        </span>
      </div>
      {total > 0 && (
        <>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round((done / total) * 100)}%` }} />
          </div>
          <ul className="mt-3 space-y-2">
            {list.map((t) => (
              <li key={t.id} className="flex items-center gap-2.5 text-[14px]">
                <span
                  className={`grid size-[18px] shrink-0 place-items-center rounded-md border ${t.done ? "border-accent bg-accent text-bg" : "border-line"}`}
                >
                  {t.done && <Check size={12} strokeWidth={3} />}
                </span>
                {t.subject && <span className="size-2 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[t.subject] }} />}
                <span className={`min-w-0 flex-1 truncate ${t.done ? "text-faint line-through" : "font-semibold"}`}>{t.title}</span>
              </li>
            ))}
          </ul>
          {more > 0 && <p className="mt-2 text-[12px] text-faint">외 {more}개</p>}
        </>
      )}
      {total === 0 && p.ready && <p className="mt-2 text-[12px] text-faint">과제를 적어 두면 ▶로 바로 타이머를 켜고, 공부한 시간이 TIMETABLE에 칠해져요.</p>}
    </Link>
  );
}
