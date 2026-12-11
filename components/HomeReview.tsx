"use client";

import Link from "next/link";
import { BookOpen, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui";
import { useReview } from "@/lib/useReview";

/** 홈 → 문제집 복습: 오늘 다시 풀 문제 수·예상 시간, 채점 안 한 분량 (문제집이 없으면 안 보임) */
export default function HomeReview() {
  const { data, missing } = useReview();
  if (missing || !data || data.workbooks.filter((w) => !w.archived).length === 0) return null;
  const q = data.queue;
  const ungraded = data.ungraded.length;
  const href = q.count ? "/review" : "/workbooks";
  return (
    <Link href={href} className="block">
      <Card className="flex items-center gap-4">
        <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
          <BookOpen size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] text-muted">
            문제집 복습{data.exam ? ` · ${data.exam.name} D-${data.exam.day - data.today}` : ""}
          </p>
          <p className="text-[17px] font-bold">
            {q.count ? (
              <>
                오늘 복습 <span className="num text-accent">{q.count}문제</span>
                <span className="num text-[14px] font-semibold text-muted"> · 약 {Math.max(1, Math.round(q.estSec / 60))}분</span>
              </>
            ) : (
              "오늘 복습 끝"
            )}
          </p>
          {ungraded > 0 && <p className="text-[12px] font-semibold text-warn">채점할 분량 {ungraded}개</p>}
        </div>
        <ChevronRight size={20} className="shrink-0 text-faint" />
      </Card>
    </Link>
  );
}
