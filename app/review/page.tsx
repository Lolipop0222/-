"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Check, Settings2, TriangleAlert } from "lucide-react";
import { AppLoader } from "@/components/BrandLoader";
import { Card, ErrorText, SubHeader } from "@/components/ui";
import { dayToYmd } from "@/lib/lectures";
import { CAUSES, RESULT_MARK, RESULT_NAME, baseInterval, buildQueue, gradStep, intervalsText, recordReview, setItemCause, type Cause, type QueueItem, type Result } from "@/lib/review";
import { SUBJECT_COLOR, type RankedSubject } from "@/lib/subjects";
import { koreanError } from "@/lib/supabase";
import { useReview } from "@/lib/useReview";
import { finishReviewTasks, halveToday, numLabel, perUnit, unitOf } from "@/lib/workbooks";

/** 지금 시각 (이벤트 처리에서만 부른다) */
const clock = () => Date.now();

type Phase = { kind: "ask"; at: number } | { kind: "answered"; result: Result; cause: Cause | null };

/**
 * 오늘의 복습 (설계서 3~6절) — 날이 된 △·× 문제를 하루 예산(기본 40분) 안에서, 과목별로 묶고 과목 안에서는 유형을 섞어 낸다.
 * 카드에는 단원 이름을 가리고(어떤 개념인지 스스로 떠올리게) 문제집·쪽·번호만. 해설 없이 풀고 ○△×를 누르면 해설 쪽을 알려 준다.
 */
export default function ReviewPage() {
  const rv = useReview();
  const d = rv.data;
  const [session, setSession] = useState<QueueItem[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>({ kind: "ask", at: 0 });
  const [tally, setTally] = useState<Record<Result, number>>({ o: 0, tri: 0, x: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [halved, setHalved] = useState<number | null>(null);
  // ?b=<문제집> — 플래너 「오답 복습」 과제에서 왔을 때 그 문제집만 (2026-12-23)
  const [only, setOnly] = useState<string | null>(null);
  const [doneTasks, setDoneTasks] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setOnly(new URLSearchParams(window.location.search).get("b")), 0);
    return () => clearTimeout(id);
  }, []);

  // 카드가 보인 시각 — 푼 시간(문제당 예상 시간)을 재는 데 쓴다
  useEffect(() => {
    if (!session || phase.kind !== "ask" || phase.at) return;
    const id = setTimeout(() => setPhase({ kind: "ask", at: clock() }), 0);
    return () => clearTimeout(id);
  }, [session, phase]);

  if (!d) {
    return (
      <>
        <SubHeader title="오늘의 복습" back="/workbooks" />
        {rv.error ? (
          <div className="px-5">
            <ErrorText>{rv.error}</ErrorText>
          </div>
        ) : (
          <AppLoader label="복습 문제 고르는 중…" />
        )}
      </>
    );
  }

  const onlyWb = only ? d.wbs.get(only) ?? null : null;
  // 한 문제집만 풀 때는 그 문제집의 날이 된 문제를 하루 예산 안에서 (다른 과목 복습에 쓴 시간은 빼지 않음)
  const q = onlyWb ? buildQueue(d.items.filter((i) => i.workbook_id === onlyWb.id), d.wbs, d.today, d.settings, d.exam, d.est, 0) : d.queue;
  const start = (subject: RankedSubject | null) => {
    const list = q.bySubject.filter((g) => !subject || g.subject === subject).flatMap((g) => g.items);
    if (!list.length) return;
    setSession(list);
    setIdx(0);
    setTally({ o: 0, tri: 0, x: 0 });
    setPhase({ kind: "ask", at: 0 });
    window.scrollTo(0, 0);
  };

  async function answer(item: QueueItem, result: Result) {
    if (busy || phase.kind !== "ask") return;
    setBusy(true);
    setError(null);
    const sec = phase.at ? (clock() - phase.at) / 1000 : null;
    try {
      await recordReview(item, result, null, sec, d!.today, d!.exam, d!.load, d!.settings.intervals, d!.settings.review_times);
      setTally((t) => ({ ...t, [result]: t[result] + 1 }));
      setPhase({ kind: "answered", result, cause: null });
    } catch (e) {
      setError(koreanError(e));
    } finally {
      setBusy(false);
    }
  }

  async function setCause(item: QueueItem, cause: Cause) {
    if (phase.kind !== "answered") return;
    const next = phase.cause === cause ? null : cause;
    setPhase({ ...phase, cause: next });
    // 원인은 항목에만 남긴다 (풀이 기록은 이미 저장됨)
    try {
      await setItemCause(item.id, next);
    } catch {
      /* 원인은 선택이라 실패해도 넘어간다 */
    }
  }

  // ── 풀이 중 ──
  if (session && idx < session.length) {
    const item = session[idx];
    const unit = item.wb.units.find((u) => u.id === item.unit_id) ?? unitOf(item.wb, item.number);
    // 쪽은 짐작하지 않고, 그 번호를 푼 날 적어 둔 쪽이 있으면 보여 준다
    const solved = d!.tasks.find(
      (t) => t.workbook_id === item.workbook_id && t.done && t.wb_from && t.wb_to && item.number >= t.wb_from && item.number <= t.wb_to && t.wb_page_to,
    );
    const page = solved
      ? solved.wb_page_from && solved.wb_page_from !== solved.wb_page_to
        ? `p.${solved.wb_page_from}~${solved.wb_page_to} 사이`
        : `p.${solved.wb_page_to}`
      : null;
    const iv = d!.settings.intervals;
    const times = d!.settings.review_times;
    const subjectLeft = session.slice(idx).filter((x) => x.subject === item.subject).length;
    return (
      <>
        <SubHeader
          title="오늘의 복습"
          back="/workbooks"
          right={
            <button onClick={() => setSession(null)} className="mr-3 text-[13px] font-semibold text-muted">
              그만하기
            </button>
          }
        />
        <div className="space-y-4 px-5 pb-10 pt-1">
          <div>
            <div className="mb-1 flex justify-between text-[12px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: SUBJECT_COLOR[item.subject] }} />
                {item.subject} · 이 과목 {subjectLeft}문제 남음
              </span>
              <span className="num">
                {idx + 1}/{session.length}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(idx / session.length) * 100}%` }} />
            </div>
          </div>

          <div className="wm-face rounded-3xl border border-line bg-surface px-5 py-8 text-center">
            <p className="flex items-center justify-center gap-1.5 text-[14px] font-semibold text-muted">
              <BookOpen size={15} /> {item.wb.title}
            </p>
            {perUnit(item.wb) ? (
              <>
                <p className="mt-3 truncate text-[17px] font-bold">{unit?.name ?? ""}</p>
                <p className="num mt-1 text-[44px] font-bold leading-none">{numLabel(item.wb, item.number, true)}</p>
              </>
            ) : (
              <p className="num mt-3 text-[44px] font-bold leading-none">{item.number}번</p>
            )}
            {page && <p className="num mt-2 text-[16px] font-semibold text-muted">{page}</p>}
            <div className="mt-4 flex flex-wrap justify-center gap-1.5 text-[11px]">
              {item.lastCheck && <span className="rounded-full bg-accent-soft px-2 py-0.5 font-semibold text-accent">마지막 점검</span>}
              {item.overdue >= 1 && <span className="rounded-full bg-warn-soft px-2 py-0.5 font-semibold text-warn">밀린 복습</span>}
              {item.lapses >= 3 && (
                <span className="rounded-full bg-danger-soft px-2 py-0.5 font-semibold text-danger">개념부터 다시 — 세 번 넘게 틀렸어요</span>
              )}
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">처음 {item.first_result ? RESULT_MARK[item.first_result] : "×"}</span>
            </div>
            {phase.kind === "ask" ? (
              <p className="mt-5 text-[13px] leading-relaxed text-muted">
                해설을 보지 말고 다시 풀어 보세요.{perUnit(item.wb) ? " 단원마다 번호가 다시 시작하는 문제집이라 단원 이름을 같이 보여 줘요." : " 단원은 일부러 가려 뒀어요."}
              </p>
            ) : (
              <div className="mt-5 rounded-2xl bg-surface-2 px-4 py-3 text-left text-[13px] leading-relaxed">
                <p className="font-semibold">
                  {RESULT_MARK[phase.result]} {RESULT_NAME[phase.result]}
                  {phase.result === "o"
                    ? times > 0
                      ? item.step + 1 >= times
                        ? " — 끝! 이제 과제·알림에 안 나와요"
                        : ` — ${item.step + 1}/${times}번째, ${baseInterval(item.step + 1, iv)}일 뒤에 한 번 더`
                      : item.step >= gradStep(iv)
                        ? item.streak >= 1
                          ? " — 졸업! 이제 안 나와요"
                          : " — 한 번 더 맞히면 졸업이에요"
                        : " — 다음 간격이 길어져요"
                    : phase.result === "tri"
                      ? " — 같은 간격으로 한 번 더"
                      : ` — 처음(${iv[0]}일)부터 다시`}
                </p>
                <p className="mt-1 text-muted">
                  단원: {unit?.name ?? "—"}
                  {unit?.answer_page ? ` · 해설 p.${unit.answer_page}부터` : " · 해설 쪽은 문제집 고치기에서 적을 수 있어요"}
                </p>
              </div>
            )}
          </div>

          {phase.kind === "ask" ? (
            <div className="grid grid-cols-3 gap-2">
              {(["o", "tri", "x"] as const).map((r) => (
                <button
                  key={r}
                  disabled={busy}
                  onClick={() => answer(item, r)}
                  className={`flex h-20 flex-col items-center justify-center rounded-2xl border text-[13px] font-semibold disabled:opacity-40 ${
                    r === "o"
                      ? "border-live bg-live-soft text-live"
                      : r === "tri"
                        ? "border-warn bg-warn-soft text-warn"
                        : "border-danger bg-danger-soft text-danger"
                  }`}
                >
                  <span className="text-[28px] leading-none">{RESULT_MARK[r]}</span>
                  <span className="mt-1">{r === "o" ? "막힘 없이 맞힘" : r === "tri" ? "맞혔지만 애매" : "틀림·해설 봄"}</span>
                </button>
              ))}
            </div>
          ) : (
            <>
              {phase.result !== "o" && (
                <div>
                  <p className="mb-1.5 text-[12px] font-medium text-muted">
                    왜 막혔나요? <span className="text-faint">(선택)</span>
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {CAUSES.map((c) => (
                      <button
                        key={c.key}
                        aria-pressed={phase.cause === c.key}
                        onClick={() => setCause(item, c.key)}
                        className={`h-10 rounded-xl border text-[12px] font-semibold ${phase.cause === c.key ? "border-text bg-surface-2" : "border-line text-muted"}`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <button
                onClick={() => {
                  setIdx(idx + 1);
                  setPhase({ kind: "ask", at: 0 });
                  // 다 풀었으면 오늘 「오답 복습」 과제를 완료로 (그 문제집에 오늘 풀 문제가 더 없을 때)
                  if (idx + 1 >= session.length) {
                    const solved = new Set(session.map((x) => x.id));
                    const left = (wbId: string) => q.bySubject.flatMap((g) => g.items).filter((x) => x.workbook_id === wbId && !solved.has(x.id)).length;
                    finishReviewTasks(d!.tasks, left, dayToYmd(d!.today)).then(setDoneTasks, () => {});
                  }
                }}
                className="h-14 w-full rounded-2xl bg-accent text-[16px] font-bold text-bg"
              >
                {idx + 1 < session.length ? "다음 문제" : "끝내기"}
              </button>
            </>
          )}
          {error && <ErrorText>{error}</ErrorText>}
        </div>
      </>
    );
  }

  // ── 끝났을 때 / 시작 화면 ──
  const finished = session && idx >= session.length;
  return (
    <>
      <SubHeader
        title="오늘의 복습"
        back="/workbooks"
        right={
          <Link href="/review/settings" aria-label="복습 설정" className="mr-2 grid size-10 place-items-center rounded-full text-muted">
            <Settings2 size={19} />
          </Link>
        }
      />
      <div className="space-y-4 px-5 pb-10 pt-1">
        {rv.missing && (
          <Card>
            <p className="text-[13px] text-muted">복습은 데이터베이스 업데이트(13-workbooks)가 필요해요.</p>
          </Card>
        )}
        {onlyWb && (
          <div className="flex items-center gap-2 rounded-2xl bg-surface-2 px-4 py-3">
            <BookOpen size={16} className="shrink-0 text-muted" />
            <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">「{onlyWb.title}」 오답 복습</p>
            <button
              onClick={() => {
                window.history.replaceState(null, "", window.location.pathname);
                setOnly(null);
              }}
              className="shrink-0 text-[12px] font-semibold text-muted underline"
            >
              모든 문제집
            </button>
          </div>
        )}
        {finished && (
          <Card className="text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-full bg-live-soft text-live">
              <Check size={26} strokeWidth={3} />
            </div>
            <p className="mt-2 text-[17px] font-bold">복습 {session.length}문제 끝!</p>
            <p className="num mt-1 text-[14px] text-muted">
              ○ {tally.o} · △ {tally.tri} · × {tally.x}
            </p>
            <p className="mt-1 text-[12px] text-faint">맞힌 문제는 간격이 길어지고, 틀린 문제는 내일 다시 나와요.</p>
            {doneTasks > 0 && <p className="mt-1 text-[12px] font-semibold text-live">플래너의 「오답 복습」 과제 {doneTasks}개를 완료로 표시했어요</p>}
          </Card>
        )}

        {d.exam && q.lastCheck && (
          <Card className="border-accent">
            <p className="text-[14px] font-bold text-accent">
              마지막 점검 · {d.exam.name} D-{d.exam.day - d.today}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              시험 14일 전부터는 복습 중인 문제를 날짜와 상관없이 한 번씩 모두 다시 풀어요. 아직 안 나온 것부터 먼저 나와요.
            </p>
          </Card>
        )}
        {q.catchUp && (
          <Card className="border-warn">
            <p className="flex items-center gap-1.5 text-[14px] font-bold text-warn">
              <TriangleAlert size={16} /> 밀린 복습이 많아요 ({q.dueTotal}문제)
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              하루 {d.settings.daily_minutes}분씩 하면 며칠 걸려요. 오래 밀린 것부터 나오니 오늘 몫만 하면 돼요. 며칠 동안 새 진도를 줄이면 더 빨리 따라잡아요.
            </p>
            {halved === null ? (
              <button
                onClick={async () => {
                  try {
                    setHalved(await halveToday(d.tasks, dayToYmd(d.today)));
                  } catch (e) {
                    setError(koreanError(e));
                  }
                }}
                className="mt-2 h-9 w-full rounded-xl bg-warn-soft text-[13px] font-bold text-warn"
              >
                오늘 문제집 새 분량 절반으로 줄이기
              </button>
            ) : (
              <p className="mt-2 text-[12px] font-semibold text-warn">{halved ? `오늘 과제 ${halved}개를 절반으로 줄였어요` : "줄일 오늘 과제가 없어요"}</p>
            )}
          </Card>
        )}

        <Card>
          <p className="text-[13px] font-semibold text-muted">{finished ? "남은 오늘의 복습" : "오늘 풀 문제"}</p>
          <p className="num mt-0.5 text-[28px] font-bold leading-tight">
            {q.count}문제 <span className="text-[14px] font-semibold text-muted">· 약 {Math.max(q.count ? 1 : 0, Math.round(q.estSec / 60))}분</span>
          </p>
          <p className="mt-1 text-[12px] text-muted">
            하루 {d.settings.daily_minutes}분 안에서 골랐어요{q.overflow > 0 ? ` · ${q.overflow}문제는 내일로` : ""}
          </p>
          {q.count > 0 ? (
            <>
              <ul className="mt-3 space-y-1.5">
                {q.bySubject.map((g) => (
                  <li key={g.subject}>
                    <button onClick={() => start(g.subject)} className="flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-left">
                      <span className="size-2 rounded-full" style={{ background: SUBJECT_COLOR[g.subject] }} />
                      <span className="flex-1 text-[14px] font-semibold">{g.subject}</span>
                      <span className="num text-[13px] text-muted">
                        {g.items.length}문제 · 약 {Math.max(1, Math.round(g.items.reduce((s, x) => s + x.est, 0) / 60))}분
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <button onClick={() => start(null)} className="mt-3 h-14 w-full rounded-2xl bg-accent text-[16px] font-bold text-bg">
                {q.bySubject.length > 1 ? "과목 순서대로 모두 풀기" : "복습 시작"}
              </button>
            </>
          ) : (
            <p className="mt-3 text-[13px] text-faint">
              {d.items.length ? "오늘 다시 풀 문제가 없어요. 내일 또 만나요!" : "문제집을 풀고 채점하면 틀린 문제가 여기 나와요."}
            </p>
          )}
        </Card>
        {error && <ErrorText>{error}</ErrorText>}
        <p className="text-center text-[11px] leading-relaxed text-faint">
          ○ 막힘 없이 맞힘 → 간격이 길어져요({intervalsText(d.settings.intervals)} …), 마지막 간격에서 두 번 연속 ○면 졸업.
          <br />△ 애매 → 같은 간격 한 번 더 · × 틀림 → {d.settings.intervals[0]}일부터 다시 ·{" "}
          <Link href="/review/settings" className="underline">
            주기 바꾸기
          </Link>
        </p>
      </div>
    </>
  );
}
