"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Lightbulb } from "lucide-react";
import { AppLoader } from "@/components/BrandLoader";
import { Card, ErrorText, SubHeader } from "@/components/ui";
import { CauseChart, CauseHeatmap, Funnel, HardList, ResultLegend, RoundChart, UnitChart, WeekTrend } from "@/components/workbooks/AnalysisCharts";
import type { Attempt } from "@/lib/review";
import { SUBJECT_COLOR } from "@/lib/subjects";
import { koreanError } from "@/lib/supabase";
import { useReview } from "@/lib/useReview";
import { isRealUnit } from "@/lib/workbooks";
import { CAUSE_TIP, analyze, loadAllAttempts, okRate, tallyN } from "@/lib/wbAnalysis";

/**
 * 오답 분석 (2026-12-10, 사용자: "어디 단원에서 많이 틀리고, 어떤 요인으로 많이 틀리고, 회독마다 정답률은 어떻게 변하고").
 * 모든 풀이 기록(review_attempts)을 읽어 브라우저에서 계산 — lib/wbAnalysis.ts. 주소 ?b=문제집 id로 한 권만.
 */
export default function WorkbookAnalysisPage() {
  const rv = useReview();
  const [attempts, setAttempts] = useState<Attempt[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [only, setOnly] = useState<string | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setOnly(new URLSearchParams(window.location.search).get("b")), 0);
    loadAllAttempts()
      .then(setAttempts)
      .catch((e) => {
        setError(koreanError(e));
        setAttempts([]);
      });
    return () => clearTimeout(id);
  }, []);

  const pick = (id: string | null) => {
    setOnly(id);
    window.history.replaceState(null, "", id ? `?b=${id}` : window.location.pathname);
  };

  const d = rv.data;
  const books = useMemo(() => {
    if (!d || !attempts) return [];
    const has = new Set(attempts.map((a) => a.workbook_id));
    return d.workbooks.filter((w) => has.has(w.id));
  }, [d, attempts]);
  const sel = only && books.some((b) => b.id === only) ? only : null;
  const a = useMemo(() => (d && attempts ? analyze(d.wbs, d.items, attempts, sel, d.today) : null), [d, attempts, sel]);

  if (!d || !a) {
    return (
      <>
        <SubHeader title="오답 분석" back="/workbooks" />
        {rv.missing ? (
          <div className="px-5">
            <Card>
              <p className="text-[14px] font-semibold">문제집은 아직 준비 중이에요</p>
              <p className="mt-1 text-[12px] text-muted">데이터베이스 업데이트(13-workbooks)가 필요해요.</p>
            </Card>
          </div>
        ) : (
          <AppLoader label="풀이 기록 모으는 중…" />
        )}
      </>
    );
  }

  const showBook = !sel;
  const firstRate = okRate(a.firstTally);
  const reviewRate = okRate(a.reviewTally);
  const topUnit = a.units.find((u) => isRealUnit(u) && tallyN(u.t) >= 3 && u.rate > 0);
  const topCause = [...a.causes].filter((c) => c.key !== "none" && c.n > 0).sort((x, y) => y.n - x.n)[0];
  const passes = a.passes;
  const lastPass = passes[passes.length - 1];
  const iv = d.settings.intervals;

  return (
    <>
      <SubHeader title="오답 분석" back={sel ? `/workbooks?b=${sel}` : "/workbooks"} />
      <div className="space-y-4 px-5 pb-10 pt-1">
        {/* 문제집 고르기 */}
        {books.length > 1 && (
          <div className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-1">
            <Chip on={!sel} onClick={() => pick(null)}>
              전체
            </Chip>
            {books.map((b) => (
              <Chip key={b.id} on={sel === b.id} onClick={() => pick(b.id)}>
                <span className="size-1.5 rounded-full" style={{ background: SUBJECT_COLOR[b.subject] }} />
                {b.title}
              </Chip>
            ))}
          </div>
        )}
        {error && <ErrorText>{error}</ErrorText>}

        {a.problems === 0 ? (
          <Card className="text-center">
            <p className="text-[14px] font-semibold">아직 채점한 문제가 없어요</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">플래너에서 문제집 분량을 끝내고 ○△×로 채점하면 여기서 어느 단원·어떤 이유로 틀리는지 볼 수 있어요.</p>
            <Link href="/workbooks" className="mt-3 inline-block text-[13px] font-semibold text-accent">
              문제집으로
            </Link>
          </Card>
        ) : (
          <>
            {/* 숫자 */}
            <div className="grid grid-cols-2 gap-2">
              <Tile label="채점한 문제" value={`${a.problems}`} unit="문제" />
              <Tile label="첫 풀이 정답률" value={firstRate === null ? "–" : `${Math.round(firstRate * 100)}`} unit="%" />
              <Tile label="오답 정답률" value={reviewRate === null ? "–" : `${Math.round(reviewRate * 100)}`} unit="%" sub={tallyN(a.reviewTally) ? `${tallyN(a.reviewTally)}번 다시 풂` : "아직 오답 전"} />
              <Tile label="끝낸 문제" value={`${a.graduated}`} unit="문제" sub={`남은 문제 ${a.active}`} />
            </div>

            {/* 한눈에 */}
            {(topUnit || topCause) && (
              <Card>
                <p className="mb-2 flex items-center gap-1.5 text-[14px] font-bold">
                  <Lightbulb size={16} className="text-accent" /> 한눈에
                </p>
                <ul className="space-y-2 text-[13px] leading-relaxed">
                  {topUnit && (
                    <li>
                      가장 많이 틀리는 단원은 <b>{showBook ? `${topUnit.wb.title} · ${topUnit.name}` : topUnit.name}</b> — 첫 풀이 {tallyN(topUnit.t)}문제 중 {topUnit.t.x + topUnit.t.tri}문제(
                      {Math.round(topUnit.rate * 100)}%)를 틀렸어요.
                    </li>
                  )}
                  {topCause && (
                    <li>
                      틀린 이유로 가장 많이 고른 건 <b>{topCause.label}</b>({topCause.n}번)이에요. <span className="text-muted">{CAUSE_TIP[topCause.key]}</span>
                    </li>
                  )}
                  {lastPass?.carry && lastPass.carry.prev > 0 && (
                    <li>
                      {lastPass.round}회독에서 지난번 틀린 문제의 {Math.round((lastPass.carry.ok / lastPass.carry.prev) * 100)}%를 맞혔어요.
                    </li>
                  )}
                </ul>
              </Card>
            )}

            {/* 회독별 */}
            <Card>
              <Head title="문제집 회독별 정답률" sub="문제집을 처음부터 다시 풀 때마다 첫 풀이 결과" />
              <RoundChart rows={passes} kind="pass" iv={iv} />
              {passes.length < 2 && (
                <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
                  문제집을 다 풀고 문제집 화면의 「2회독 시작」을 누르면 같은 문제를 다시 풀었을 때 정답률이 얼마나 오르는지 여기서 비교돼요.
                </p>
              )}
              <div className="mt-3">
                <ResultLegend />
              </div>
            </Card>

            {/* 오답·회독별 */}
            <Card>
              <Head title="오답·회독 정답률" sub="틀린 문제를 다시 풀었을 때 (오답 → 회독 1 → 회독 2…)" />
              {a.reviews.length ? (
                <RoundChart rows={a.reviews} kind="review" iv={iv} />
              ) : (
                <p className="text-[12px] text-faint">아직 오답한 문제가 없어요. 「오답 정리」를 하면 쌓여요.</p>
              )}
            </Card>

            {/* 단원별 */}
            <Card>
              <Head title="단원별 오답률" sub="첫 풀이에서 × · △였던 비율, 높은 순" />
              <UnitChart units={a.units} showBook={showBook} />
              {!a.units.some(isRealUnit) && (
                <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">문제집 고치기에서 「단원 나누기」를 하면 단원마다 따로 보여요. 이미 채점한 문제도 단원으로 나뉘어요.</p>
              )}
              <div className="mt-3 flex gap-3 text-[11px] text-muted">
                <span className="flex items-center gap-1">
                  <span className="size-2.5 rounded-sm bg-danger" />× 실패
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2.5 rounded-sm bg-warn" />△ 애매
                </span>
              </div>
            </Card>

            {/* 원인 */}
            <Card>
              <Head title="틀린 이유" sub="△·×에 고른 원인 (첫 풀이 + 오답)" />
              <CauseChart causes={a.causes} />
              {topCause && (
                <p className="mt-3 rounded-lg bg-accent-soft px-3 py-2 text-[12px] leading-relaxed">
                  <b>{topCause.label}</b> · {CAUSE_TIP[topCause.key]}
                </p>
              )}
            </Card>

            {/* 단원 × 원인 */}
            <Card>
              <Head title="단원 × 이유" sub="어느 단원에서 어떤 이유로 — 진할수록 많이" />
              <CauseHeatmap units={a.units} showBook={showBook} />
            </Card>

            {/* 주별 */}
            {a.weeks.length > 1 && (
              <Card>
                <Head title="주별 첫 풀이 정답률" sub="새로 푼 문제를 한 번에 맞힌 비율" />
                <WeekTrend weeks={a.weeks} />
              </Card>
            )}

            {/* 깔때기 */}
            <Card>
              <Head title="오답이 어디까지 갔나" sub="틀린 문제가 끝나기까지" />
              <Funnel f={a.funnel} />
            </Card>

            {/* 자꾸 틀리는 문제 */}
            <Card>
              <Head title="자꾸 틀리는 문제" sub="두 번 넘게 △·×를 받은 문제" />
              <HardList rows={a.hard} showBook={showBook} />
            </Card>
          </>
        )}
      </div>
    </>
  );
}

function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-3">
      <p className="text-[14px] font-bold">{title}</p>
      <p className="text-[12px] text-muted">{sub}</p>
    </div>
  );
}

function Tile({ label, value, unit, sub }: { label: string; value: string; unit: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-3.5 py-3">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="num mt-0.5 text-[24px] font-bold leading-tight">
        {value}
        <span className="ml-0.5 text-[13px] font-semibold text-muted">{unit}</span>
      </p>
      {sub && <p className="mt-0.5 text-[11px] text-faint">{sub}</p>}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-semibold ${on ? "border-accent bg-accent text-bg" : "border-line text-muted"}`}
    >
      {children}
    </button>
  );
}
