"use client";

import { useState } from "react";
import { AppLoader } from "@/components/BrandLoader";
import { Card, ErrorText, SubHeader } from "@/components/ui";
import { mdOf } from "@/lib/lectures";
import { DEFAULT_SETTINGS, capDays, saveSettings, type ReviewSettings } from "@/lib/review";
import { koreanError } from "@/lib/supabase";
import { useReview } from "@/lib/useReview";
import ReviewNotifyStatus from "@/components/workbooks/ReviewNotifyStatus";

const MINUTES = [20, 30, 40, 60, 90, 120];

/** 복습 설정 — 하루 복습 시간, 알림 시각, 목표 시험(내신·수능) */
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
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(s) !== JSON.stringify(initial);
  const set = (p: Partial<ReviewSettings>) => {
    setS((x) => ({ ...x, ...p }));
    setSaved(false);
  };

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await saveSettings(s);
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
        <p className="text-[14px] font-bold">목표 시험</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted">켠 시험 중 가장 가까운 시험에 맞춰 복습 간격이 너무 길어지지 않게 하고, 시험 14일 전부터는 모든 복습 문제를 한 번씩 다시 내요.</p>
        <div className="mt-3 space-y-2">
          <Toggle label="내신 (중간·기말고사)" sub="학사일정에 있는 내 학년 시험" on={s.exam_school} onChange={(v) => set({ exam_school: v })} />
          <Toggle label="수능" sub="11월 셋째 목요일로 짐작" on={s.exam_suneung} onChange={(v) => set({ exam_suneung: v })} />
        </div>
        <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
          {exam && D !== null
            ? `지금 목표: ${exam.name} (${mdOf(exam.day)}, D-${D}) · 복습 간격은 최대 ${capDays(D)}일`
            : "켠 시험이 없어서 간격 상한 없이 1일 → 7일 → 21일 → 42일 …로 늘어나요."}
        </p>
      </Card>

      <Card>
        <p className="text-[14px] font-bold">복습 알림</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted">안드로이드 앱(APK)에서 정한 시각에 「오늘 복습 N문제 · 약 M분」을 알려 줘요. 아이폰·웹은 홈 화면 카드로만 보여요.</p>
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
        <ReviewNotifyStatus />
      </Card>

      {error && <ErrorText>{error}</ErrorText>}
      <button disabled={busy || !dirty} onClick={save} className="h-12 w-full rounded-xl bg-accent text-[15px] font-bold text-bg disabled:opacity-40">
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
        <span className={`absolute top-0.5 size-5 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}
