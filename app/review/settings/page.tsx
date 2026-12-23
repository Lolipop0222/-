"use client";

import { useState } from "react";
import { AppLoader } from "@/components/BrandLoader";
import { Card, ErrorText, SubHeader } from "@/components/ui";
import { mdOf } from "@/lib/lectures";
import {
  DEFAULT_INTERVALS,
  DEFAULT_SETTINGS,
  applyReschedule,
  capDays,
  intervalsText,
  reschedule,
  saveSettings,
  type ReviewSettings,
} from "@/lib/review";
import { koreanError } from "@/lib/supabase";
import { useReview } from "@/lib/useReview";
import ReviewNotifyStatus from "@/components/workbooks/ReviewNotifyStatus";

const MINUTES = [20, 30, 40, 60, 90, 120];

const ROUNDS = [0, 1, 2, 3];


/** 복습 설정 — 하루 복습 시간, 복습 주기, 알림 시각, 목표 시험(내신·수능) */
export default function ReviewSettingsPage() {
  const rv = useReview();
  const d = rv.data;
  return (
    <>
      <SubHeader title="오답 설정" back="/review" />
      <div className="px-5 pb-10 pt-1">{!d ? <AppLoader /> : <Form key={JSON.stringify(d.settings)} initial={d.settings} data={d} missing={rv.missing} />}</div>
    </>
  );
}

function Form({ initial, data, missing }: { initial: ReviewSettings; data: NonNullable<ReturnType<typeof useReview>["data"]>; missing: boolean }) {
  const [s, setS] = useState<ReviewSettings>(initial);
  // 복습 주기는 글자로 고치다가 저장할 때 숫자로
  const [ivText, setIvText] = useState<string[]>(initial.intervals.map(String));
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 보이는 단계 = 오답 + 회독 n번 (예전 설정 「끝까지」면 전부)
  const stepsShown = s.review_times === 0 ? ivText : ivText.slice(0, s.review_times);
  const ivNums = stepsShown.map((t) => Number(t));
  const cum = ivNums.map((_, i) => ivNums.slice(0, i + 1).reduce((x, y) => x + y, 0));
  function pickRounds(n: number) {
    const need = n + 1;
    const list = [...ivText];
    while (list.length < need) list.push(String(Math.max(DEFAULT_INTERVALS[list.length] ?? 0, Math.min(365, (Number(list[list.length - 1]) || 7) * 2))));
    setIv(list.slice(0, Math.max(need, 1)));
    set({ review_times: need });
  }
  const ivError = stepsShown.some((t) => t === "" || !Number.isInteger(Number(t)) || Number(t) < 1 || Number(t) > 365)
    ? "간격은 1~365일로 적어 주세요"
    : ivNums.some((n, i) => i > 0 && n <= ivNums[i - 1])
      ? "회독은 앞 단계보다 날짜가 길어야 해요"
      : null;
  const ivChanged = !ivError && ivNums.join(",") !== initial.intervals.slice(0, ivNums.length).join(",");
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
      const ivSaved = await saveSettings({ ...s, intervals: ivChanged ? ivNums : initial.intervals });
      if (ivChanged && !ivSaved) setNote("오답·회독 날짜는 데이터베이스 업데이트(13-workbooks 다시 실행) 뒤에 저장돼요. 다른 설정은 저장했어요.");
      else if (ivChanged && moves.length) {
        await applyReschedule(moves);
        setNote(`기다리던 ${moves.length}문제의 날짜를 새로 잡았어요.`);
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
      {missing && <ErrorText>오답 설정은 데이터베이스 업데이트(13-workbooks)가 필요해요.</ErrorText>}
      <Card>
        <p className="text-[14px] font-bold">카드로 풀 때 하루 시간</p>
        <p className="mt-0.5 text-[12px] text-muted">「오늘의 오답」 카드는 이 시간 안에 들어갈 만큼만 골라요. 넘치는 건 오래 밀린 것부터 내일로.</p>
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
        <p className="text-[14px] font-bold">오답과 회독</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
          틀린(△·×) 문제를 한 번 다시 푸는 게 <b className="text-text">오답</b>, 오답한 뒤 몇 번 더 푸는 게 <b className="text-text">회독</b>이에요. 다시 풀어서 맞히면 다음으로, 또 틀리면 오답부터 다시. 다 하면 과제·알림에서 빠져요.
        </p>
        <ol className="mt-3 space-y-2">
          {stepsShown.map((t, i) => (
            <li key={i} className="flex items-center gap-2 text-[14px]">
              <span className="w-14 shrink-0 text-[13px] font-semibold">{i === 0 ? "오답" : `회독 ${i}`}</span>
              <span className="text-[13px] text-muted">{i === 0 ? "틀리고" : "앞 풀이"}</span>
              <input
                aria-label={i === 0 ? "오답 날짜" : `회독 ${i} 날짜`}
                inputMode="numeric"
                value={t}
                onChange={(e) => setIv(ivText.map((x, j) => (j === i ? e.target.value.replace(/\D/g, "").slice(0, 3) : x)))}
                className="num h-10 w-14 rounded-lg border border-line bg-bg px-2 text-center text-[15px] outline-none focus:border-accent"
              />
              <span className="text-[13px] text-muted">일 뒤</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-[13px] font-semibold">오답한 뒤 회독</p>
        <div className="mt-1.5 grid grid-cols-4 gap-1.5">
          {ROUNDS.map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={s.review_times === n + 1}
              onClick={() => pickRounds(n)}
              className={`h-10 rounded-xl text-[13px] font-semibold ${s.review_times === n + 1 ? "bg-accent text-bg" : "bg-surface-2 text-muted"}`}
            >
              {n === 0 ? "안 함" : `${n}번`}
            </button>
          ))}
        </div>
        {s.review_times === 0 && <p className="mt-1.5 text-[12px] text-faint">지금은 예전 설정(주기 끝까지)이에요. 위에서 고르면 바뀌어요.</p>}
        {ivError ? (
          <p className="mt-2 text-[12px] text-danger">{ivError}</p>
        ) : (
          <p className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
            {s.review_times === 0
              ? `틀린 날부터 ${intervalsText(ivNums)} … 끝까지 다시 나와요.`
              : `틀린 날부터 ${cum.map((d, i) => `${d}일 뒤 ${i === 0 ? "오답" : `회독 ${i}`}`).join(" → ")} → 끝. 그날 플래너에 「오답」 과제가 생기고 알림이 와요. 틀린 날 바로 오답해도 돼요.`}
            {exam ? " 목표 시험이 가까우면 날짜가 그만큼 당겨져요." : ""}
          </p>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-faint">문제집을 처음부터 다시 푸는 「문제집 회독」은 문제집 화면에서 시작해요.</p>
      </Card>

      <Card>
        <p className="text-[14px] font-bold">목표 시험</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
          켠 시험 중 가장 가까운 시험에 맞춰 회독 날짜가 너무 멀어지지 않게 하고, 시험 14일 전부터는 남은 오답·회독 문제를 한 번씩 다시 내요.
        </p>
        <div className="mt-3 space-y-2">
          <Toggle label="내신 (중간·기말고사)" sub="학사일정에 있는 내 학년 시험" on={s.exam_school} onChange={(v) => set({ exam_school: v })} />
          <Toggle label="수능" sub="11월 셋째 목요일로 짐작" on={s.exam_suneung} onChange={(v) => set({ exam_suneung: v })} />
        </div>
        <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
          {exam && D !== null
            ? `지금 목표: ${exam.name} (${mdOf(exam.day)}, D-${D}) · 회독 간격은 최대 ${capDays(D)}일`
            : "켠 시험이 없어서 날짜를 당기지 않아요."}
        </p>
      </Card>

      <Card>
        <p className="text-[14px] font-bold">오답 알림</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
          안드로이드 앱(APK)에서 정한 시각에 그날 할 오답·회독과 풀 문제집 분량(루틴·플래너)을 알려 줘요. 아이폰·웹은 홈 화면 카드로만 보여요.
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
