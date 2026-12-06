"use client";

import { useState, type ReactNode } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ErrorText, PrimaryButton } from "@/components/ui";
import { addCourse, updateCourse, type Course, type CourseInput } from "@/lib/lectures";
import { RANKED_SUBJECTS, SUBJECT_COLOR, detailsFor, type RankedSubject } from "@/lib/subjects";
import { koreanError } from "@/lib/supabase";

const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 2.5] as const;
const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] outline-none placeholder:text-faint focus:border-accent";

/** 커리 등록·고치기. today = "2026-12-06" (시작일 기본값) */
export default function CourseForm({ course, today, onDone, onCancel }: { course: Course | null; today: string; onDone: (c: Course | null) => void; onCancel: () => void }) {
  const auth = useAuth();
  const grade = auth.status === "ready" ? auth.profile.grade : null;
  const track = auth.status === "ready" ? (auth.profile.track ?? null) : null;
  const [title, setTitle] = useState(course?.title ?? "");
  const [teacher, setTeacher] = useState(course?.teacher ?? "");
  const [subject, setSubject] = useState<RankedSubject>(course?.subject ?? "수학");
  const [detail, setDetail] = useState<string | null>(course?.detail ?? null);
  const [total, setTotal] = useState(course ? String(course.total) : "");
  const [base, setBase] = useState(course ? String(course.base_count) : "0");
  const [minutes, setMinutes] = useState(course?.minutes_per ? String(course.minutes_per) : "");
  const [speed, setSpeed] = useState<number>(course?.speed ?? 1);
  const [start, setStart] = useState(course?.start_date ?? today);
  const [target, setTarget] = useState(course?.target_date ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const details = detailsFor(grade, track, subject);
  const nTotal = Number(total);
  const nBase = Number(base || 0);
  const nMin = minutes ? Number(minutes) : null;
  const problem = !title.trim()
    ? "강좌 이름을 적어 주세요"
    : !(nTotal >= 1 && nTotal <= 500)
      ? "전체 강 수는 1~500강이에요"
      : !(nBase >= 0 && nBase <= nTotal)
        ? "이미 들은 강 수는 전체 강 수까지예요"
        : nMin !== null && !(nMin >= 1 && nMin <= 300)
          ? "1강 길이는 1~300분이에요"
          : target && target < start
            ? "목표일은 시작일보다 뒤여야 해요"
            : null;

  async function save() {
    if (busy || problem) return;
    setBusy(true);
    setError(null);
    const input: CourseInput = {
      title,
      teacher: teacher || null,
      subject,
      detail: detail && details.includes(detail) ? detail : course?.detail && course.subject === subject ? course.detail : null,
      total: nTotal,
      base_count: nBase,
      minutes_per: nMin,
      speed,
      start_date: start,
      target_date: target || null,
    };
    try {
      if (course) {
        await updateCourse(course.id, input);
        onDone(null);
      } else {
        onDone(await addCourse(input));
      }
    } catch (e) {
      setError(koreanError(e));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Row label="강좌 이름">
        <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 40))} maxLength={40} placeholder="예: 뉴런 수학Ⅱ, 수특 영어" className={field} />
      </Row>
      <Row label="선생님 (선택)">
        <input value={teacher} onChange={(e) => setTeacher(e.target.value.slice(0, 20))} maxLength={20} placeholder="예: 현우진" className={field} />
      </Row>
      <Row label="과목">
        <div className="flex flex-wrap gap-1.5">
          {RANKED_SUBJECTS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={subject === s}
              onClick={() => (setSubject(s), setDetail(null))}
              className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold ${subject === s ? "border-transparent text-on-subject" : "border-line text-muted"}`}
              style={subject === s ? { background: SUBJECT_COLOR[s] } : undefined}
            >
              {s}
            </button>
          ))}
        </div>
        {details.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {details.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={detail === d}
                onClick={() => setDetail(detail === d ? null : d)}
                className={`rounded-md border px-2 py-0.5 text-[12px] font-semibold ${detail === d ? "border-text bg-surface-2 text-text" : "border-line text-muted"}`}
              >
                {d}
              </button>
            ))}
          </div>
        )}
      </Row>
      <div className="grid grid-cols-2 gap-3">
        <Row label="전체 강 수">
          <NumInput value={total} onChange={setTotal} placeholder="예: 60" suffix="강" />
        </Row>
        <Row label="이미 들은 강 수">
          <NumInput value={base} onChange={setBase} placeholder="0" suffix="강" />
        </Row>
      </div>
      <Row label="1강 평균 길이 (선택)" hint="적으면 남은 시간을 계산해 드려요">
        <NumInput value={minutes} onChange={setMinutes} placeholder="예: 50" suffix="분" />
      </Row>
      <Row label="보통 듣는 배속">
        <div className="grid grid-cols-6 gap-1.5">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s}
              onClick={() => setSpeed(s)}
              className={`num h-10 rounded-xl border text-[13px] font-semibold ${speed === s ? "border-transparent bg-accent text-bg" : "border-line bg-surface text-muted"}`}
            >
              {s}x
            </button>
          ))}
        </div>
      </Row>
      <div className="grid grid-cols-2 gap-3">
        <Row label="시작일">
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={`${field} num`} />
        </Row>
        <Row label="완강 목표일 (선택)">
          <input type="date" value={target} min={start} onChange={(e) => setTarget(e.target.value)} className={`${field} num`} />
        </Row>
      </div>
      {target && (
        <button type="button" onClick={() => setTarget("")} className="-mt-2 text-[12px] font-semibold text-faint underline underline-offset-2">
          목표일 지우기
        </button>
      )}
      {problem && (title || total) && <p className="text-[13px] text-warn">{problem}</p>}
      {error && <ErrorText>{error}</ErrorText>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="h-14 flex-1 rounded-2xl bg-surface-2 text-[15px] font-semibold text-muted">
          취소
        </button>
        <div className="flex-[2]">
          <PrimaryButton onClick={save} disabled={busy || !!problem}>
            {busy ? "저장 중…" : course ? "저장" : "커리 등록"}
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[12px] font-semibold text-muted">
        {label}
        {hint && <span className="ml-1 font-normal text-faint">· {hint}</span>}
      </p>
      {children}
    </div>
  );
}

function NumInput({ value, onChange, placeholder, suffix }: { value: string; onChange: (v: string) => void; placeholder: string; suffix: string }) {
  return (
    <label className="flex h-11 items-center rounded-xl border border-line bg-surface px-3 focus-within:border-accent">
      <input
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 3))}
        placeholder={placeholder}
        className="num w-full min-w-0 bg-transparent text-[15px] outline-none placeholder:text-faint"
      />
      <span className="shrink-0 text-[13px] text-muted">{suffix}</span>
    </label>
  );
}
