"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { AppLoader } from "@/components/BrandLoader";
import { Card, ErrorText, SubHeader } from "@/components/ui";
import { mdOf } from "@/lib/lectures";
import {
  DEFAULT_INTERVALS,
  DEFAULT_SETTINGS,
  applyReschedule,
  baseInterval,
  capDays,
  intervalsText,
  timesText,
  reschedule,
  saveSettings,
  type ReviewSettings,
} from "@/lib/review";
import { koreanError } from "@/lib/supabase";
import { useReview } from "@/lib/useReview";
import ReviewNotifyStatus from "@/components/workbooks/ReviewNotifyStatus";

const MINUTES = [20, 30, 40, 60, 90, 120];

const TIMES = [1, 2, 3, 0];

/** 복습 주기 고르기 (2026-12-10 사용자: "복습 주기도 내가 설정해서 알림을 보낼 수 있도록") */
const PRESETS: { name: string; sub: string; iv: number[] }[] = [
  { name: "기본", sub: "설계서 값", iv: DEFAULT_INTERVALS },
  { name: "촘촘히", sub: "자주 다시", iv: [1, 3, 7, 14, 30] },
  { name: "에빙하우스", sub: "망각 곡선", iv: [1, 2, 4, 7, 15, 30] },
  { name: "시험 직전", sub: "짧게", iv: [1, 2, 4, 7] },
];
const MAX_STEPS = 8;

/** 복습 설정 — 하루 복습 시간, 복습 주기, 알림 시각, 목표 시험(내신·수능) */
export default function ReviewSettingsPage() {
  const rv = useReview();
  const d = rv.data;
  return (
    <>
      <SubHeader title="복습 설정" back="/review" />
      <div className="px-5 pb-10 pt-1">{!d ? <AppLoader /> : <Form key={JSON.stringify(d.settings)} initial={d.settings} data={d} missing={rv.missing} />}</div>
    </>
  );
}

function Form({ initial, data, missing }: { initial: ReviewSettings; data: NonNullable<ReturnType<typeof useReview>["data"]>; missing: boolean }) {
  const [s, setS] = useState<ReviewSettings>(initial);
  // 복습 주기는 글자로 고치다가 저장할 때 숫자로
  const [ivText, setIvText] = useState<string[]>(initial.intervals.map(String));
  const [redo, setRedo] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ivNums = ivText.map((t) => Number(t));
  const ivError = ivText.some((t) => t === "" || !Number.isInteger(Number(t)) || Number(t) < 1 || Number(t) > 365)
    ? "간격은 1~365일로 적어 주세요"
    : ivNums.some((n, i) => i > 0 && n <= ivNums[i - 1])
      ? "뒤 단계일수록 간격이 길어야 해요"
      : null;
  const ivChanged = !ivError && ivNums.join(",") !== initial.intervals.join(",");
  const dirty = JSON.stringify(s) !== JSON.stringify(initial) || ivChanged;
  const setIv = (list: string[]) => {
    setIvText(list);
    setSaved(false);
    setNote(null);
  };
  // 지금 복습 중인 문제 중 새 주기로 날짜가 바뀌는 것
  const ivKey = ivChanged ? ivNums.join(",") : "";
  const moves = ivKey ? reschedule(data.items, data.today, data.exam, ivNums) : [];
  const set = (p: Partial<ReviewSettings>) => {
    setS((x) => ({ ...x, ...p }));
    setSaved(false);
  };

  async function save() {
    if (ivError) return;
    setBusy(true);
    setError(null);
    try {
      const ivSaved = await saveSettings({ ...s, intervals: ivError ? initial.intervals : ivNums });
      if (ivChanged && !ivSaved) setNote("복습 주기는 데이터베이스 업데이트(13-workbooks 다시 실행) 뒤에 저장돼요. 다른 설정은 저장했어요.");
      else if (ivChanged && redo && moves.length) {
        await applyReschedule(moves);
        setNote(`복습 중인 ${moves.length}문제의 날짜를 새 주기로 다시 잡았어요.`);
      }
      setSaved(true);
    } catch (e) {
      setError(koreanError(e));
    } finally {
      setBusy(false);
    }
  }

  const exam = data.exam;
  const D = exam ? exam.day - data.today : null;

  return (
    <div className="space-y-4">
      {missing && <ErrorText>복습 설정은 데이터베이스 업데이트(13-workbooks)가 필요해요.</ErrorText>}
      <Card>
        <p className="text-[14px] font-bold">하루 복습 시간</p>
        <p className="mt-0.5 text-[12px] text-muted">오늘의 복습은 이 시간 안에 들어갈 만큼만 골라요. 넘치는 건 오래 밀린 것부터 내일로.</p>
        <div className="mt-3 grid grid-cols-6 gap-1.5">
          {MINUTES.map((m) => (
            <button
              key={m}
              aria-pressed={s.daily_minutes === m}
              onClick={() => set({ daily_minutes: m })}
              className={`num h-10 rounded-xl text-[14px] font-semibold ${s.daily_minutes === m ? "bg-accent text-bg" : "bg-surface-2 text-muted"}`}
            >
              {m}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-right text-[11px] text-faint">분</p>
      </Card>

      <Card>
        <p className="text-[14px] font-bold">틀린 문제, 몇 번 다시 풀까요?</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
          오답 정리에서 「고쳤어요」를 누르거나 복습 카드에서 ○를 맞힐 때마다 한 번이에요. 이만큼 고치면 그 문제는 끝 — 플래너 과제와 알림에 다시 안 나와요. 또 틀리면(×) 처음부터 다시 세요.
        </p>
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {TIMES.map((t) => (
            <button
              type="button"
              key={t}
              aria-pressed={s.review_times === t}
              onClick={() => set({ review_times: t })}
              className={`h-10 rounded-xl text-[13px] font-semibold ${s.review_times === t ? "bg-accent text-bg" : "bg-surface-2 text-muted"}`}
            >
              {t === 1 ? "1번 (기본)" : t === 0 ? "끝까지" : timesText(t)}
            </button>
          ))}
        </div>
        <p className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
          {s.review_times === 0
            ? "아래 주기를 끝까지 따라가요 — 마지막 단계에서 ○를 두 번 연속 맞혀야 끝나요."
            : `틀린 날부터 ${(ivError ? initial.intervals : ivNums)
                .slice(0, s.review_times)
                .map((d, i, a) => `${a.slice(0, i + 1).reduce((x, y) => x + y, 0)}일 뒤`)
                .join(" · ")}에 플래너에 「오답 복습」 과제가 생기고 알림이 와요 (맞혔을 때 기준).`}
          {s.review_times > initial.review_times && initial.review_times > 0 ? " 이미 끝낸 문제는 다시 안 나와요." : ""}
        </p>
      </Card>

      <Card>
        <p className="text-[14px] font-bold">복습 주기</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
          틀린 문제가 며칠 뒤에 다시 나올지 정해요. ○를 맞히면 다음 단계로, △는 같은 단계, ×는 1단계로 돌아가요. 알림도 이 주기로 생기는 복습을 알려 줘요.
        </p>
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {PRESETS.map((p) => {
            const on = ivText.join(",") === p.iv.join(",");
            return (
              <button
                type="button"
                key={p.name}
                aria-pressed={on}
                onClick={() => setIv(p.iv.map(String))}
                className={`rounded-xl px-1 py-2 text-center ${on ? "bg-accent text-bg" : "bg-surface-2 text-muted"}`}
              >
                <span className="block text-[13px] font-bold">{p.name}</span>
                <span className="num block text-[10px] opacity-80">{p.iv.join("·")}</span>
              </button>
            );
          })}
        </div>
        <ol className="mt-3 space-y-1.5">
          {ivText.map((t, i) => (
            <li key={i} className="flex items-center gap-2 text-[14px]">
              <span className="w-12 shrink-0 text-[13px] font-semibold text-muted">{i + 1}단계</span>
              <input
                aria-label={`${i + 1}단계 간격`}
                inputMode="numeric"
                value={t}
                onChange={(e) => setIv(ivText.map((x, j) => (j === i ? e.target.value.replace(/\D/g, "").slice(0, 3) : x)))}
                className="num h-10 w-16 rounded-lg border border-line bg-bg px-2 text-center text-[15px] outline-none focus:border-accent"
              />
              <span className="text-muted">일 뒤</span>
              <span className="flex-1" />
              {ivText.length > 1 && (
                <button
                  type="button"
                  aria-label={`${i + 1}단계 빼기`}
                  onClick={() => setIv(ivText.filter((_, j) => j !== i))}
                  className="grid size-8 place-items-center rounded-lg text-faint active:bg-surface-2"
                >
                  <Minus size={16} />
                </button>
              )}
            </li>
          ))}
        </ol>
        {ivText.length < MAX_STEPS && (
          <button
            type="button"
            onClick={() => setIv([...ivText, String(Math.min(365, (Number(ivText[ivText.length - 1]) || 1) * 2))])}
            className="mt-2 flex h-9 w-full items-center justify-center gap-1 rounded-xl border border-dashed border-line text-[13px] font-semibold text-muted"
          >
            <Plus size={15} /> 단계 추가
          </button>
        )}
        {ivError ? (
          <p className="mt-2 text-[12px] text-danger">{ivError}</p>
        ) : (
          <p className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
            {intervalsText(ivNums)} → 그 뒤는 {baseInterval(ivNums.length, ivNums)}일, {baseInterval(ivNums.length + 1, ivNums)}일 …로 두 배씩. 마지막 단계(
            {ivNums[ivNums.length - 1]}일)에서 ○를 두 번 연속 맞히면 졸업해요{s.review_times > 0 ? ` — 「${timesText(s.review_times)}」으로 정해 두면 그 전에 끝나요` : ""}. 목표 시험이 가까우면 간격이 그만큼 줄어요.
          </p>
        )}
        {ivChanged && moves.length > 0 && (
          <label className="mt-2 flex items-start gap-2 text-[12px] leading-relaxed text-muted">
            <input type="checkbox" checked={redo} onChange={(e) => setRedo(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" />
            <span>
              지금 복습 중인 {moves.length}문제도 새 주기로 다시 잡기 <span className="text-faint">(끄면 이미 잡힌 날은 그대로, 다음 복습부터 새 주기)</span>
            </span>
          </label>
        )}
      </Card>

      <Card>
        <p className="text-[14px] font-bold">목표 시험</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
          켠 시험 중 가장 가까운 시험에 맞춰 복습 간격이 너무 길어지지 않게 하고, 시험 14일 전부터는 모든 복습 문제를 한 번씩 다시 내요.
        </p>
        <div className="mt-3 space-y-2">
          <Toggle label="내신 (중간·기말고사)" sub="학사일정에 있는 내 학년 시험" on={s.exam_school} onChange={(v) => set({ exam_school: v })} />
          <Toggle label="수능" sub="11월 셋째 목요일로 짐작" on={s.exam_suneung} onChange={(v) => set({ exam_suneung: v })} />
        </div>
        <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
          {exam && D !== null
            ? `지금 목표: ${exam.name} (${mdOf(exam.day)}, D-${D}) · 복습 간격은 최대 ${capDays(D)}일`
            : `켠 시험이 없어서 간격 상한 없이 ${intervalsText(ivError ? initial.intervals : ivNums)} …로 늘어나요.`}
        </p>
      </Card>

      <Card>
        <p className="text-[14px] font-bold">복습 알림</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
          안드로이드 앱(APK)에서 정한 시각에 그날 복습할 문제와 풀 문제집 분량(루틴·플래너)을 알려 줘요. 아이폰·웹은 홈 화면 카드로만 보여요.
        </p>
        <div className="mt-3 space-y-2">
          <Toggle label="알림 받기" on={s.notify} onChange={(v) => set({ notify: v })} />
          <label className={`flex items-center justify-between gap-3 ${s.notify ? "" : "opacity-40"}`}>
            <span className="text-[14px] font-semibold">알림 시각</span>
            <input
              type="time"
              disabled={!s.notify}
              value={s.notify_time}
              onChange={(e) => set({ notify_time: e.target.value || DEFAULT_SETTINGS.notify_time })}
              className="num h-10 rounded-xl border border-line bg-bg px-3 text-[15px] outline-none focus:border-accent"
            />
          </label>
        </div>
        <ReviewNotifyStatus data={data} settings={s} />
      </Card>

      {error && <ErrorText>{error}</ErrorText>}
      {note && <p className="rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">{note}</p>}
      <button
        disabled={busy || !dirty || !!ivError}
        onClick={save}
        className="h-12 w-full rounded-xl bg-accent text-[15px] font-bold text-bg disabled:opacity-40"
      >
        {busy ? "저장 중…" : saved && !dirty ? "저장했어요" : "저장"}
      </button>
    </div>
  );
}

function Toggle({ label, sub, on, onChange }: { label: string; sub?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold">{label}</p>
        {sub && <p className="text-[11px] text-faint">{sub}</p>}
      </div>
      <button
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-line"}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-full bg-surface transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}
