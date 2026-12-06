"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { MonitorPlay } from "lucide-react";
import { SUBJECTS, SUBJECT_COLOR, canLecture, detailsFor, missingTrackFor, type Subject, type Track } from "@/lib/subjects";

/** courseId = 인강 커리 (플래너에서 고르면 과목·세부·인강이 커리 것으로 채워진다) */
export type SubjectChoice = { subject: Subject | null; detail: string | null; lecture: boolean; courseId?: string | null };
type CourseLite = { id: string; title: string; subject: Subject; detail: string | null };

/**
 * 과목 → (계열별) 세부 항목 → 인강 고르기. 플래너 과제 추가·편집에서 쓴다.
 * 과목은 학생이 직접 고른다 (과제 이름으로 짐작하지 않음). 다시 누르면 선택 해제.
 * courses가 있으면 맨 위에 「인강 커리」 칩 — 고르면 과목·세부·인강이 그 커리로 맞춰지고, 과목을 바꾸거나 인강을 끄면 풀린다.
 */
export default function SubjectPicker({
  value,
  onChange,
  track,
  grade,
  courses,
}: {
  value: SubjectChoice;
  onChange: (v: SubjectChoice) => void;
  track: Track | null;
  grade: number | null;
  courses?: CourseLite[];
}) {
  const details = detailsFor(grade, track, value.subject);
  const needTrack = missingTrackFor(grade, track, value.subject);
  return (
    <div className="space-y-1.5">
      {courses && courses.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="flex items-center gap-1 text-[11px] font-semibold text-muted">
            <MonitorPlay size={12} /> 인강 커리
          </span>
          {courses.map((c) => {
            const on = value.courseId === c.id;
            return (
              <button
                type="button"
                key={c.id}
                aria-pressed={on}
                onClick={() => onChange(on ? { ...value, courseId: null } : { subject: c.subject, detail: c.detail, lecture: true, courseId: c.id })}
                className={`flex max-w-[12rem] items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${on ? "border-text bg-surface-2 text-text" : "border-line text-muted"}`}
              >
                <span className="size-1.5 shrink-0 rounded-full" style={{ background: SUBJECT_COLOR[c.subject] }} />
                <span className="truncate">{c.title}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {SUBJECTS.map((s) => {
          const on = value.subject === s;
          return (
            <button
              type="button"
              key={s}
              aria-pressed={on}
              onClick={() => onChange(on ? { subject: null, detail: null, lecture: false, courseId: null } : { subject: s, detail: null, lecture: value.lecture && canLecture(s), courseId: null })}
              className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold ${on ? "border-transparent text-on-subject" : "border-line text-muted"}`}
              style={on ? { background: SUBJECT_COLOR[s] } : undefined}
            >
              {s}
            </button>
          );
        })}
      </div>
      {value.subject && (details.length > 0 || canLecture(value.subject) || needTrack) && (
        <div className="flex flex-wrap gap-1.5 border-l-2 pl-2" style={{ borderColor: SUBJECT_COLOR[value.subject] }}>
          {details.map((d) => {
            const on = value.detail === d;
            return (
              <button
                type="button"
                key={d}
                aria-pressed={on}
                onClick={() => onChange({ ...value, detail: on ? null : d })}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${on ? "border-text bg-surface-2 text-text" : "border-line text-muted"}`}
              >
                {d}
              </button>
            );
          })}
          {canLecture(value.subject) && (
            <button
              type="button"
              aria-pressed={value.lecture}
              onClick={() => onChange({ ...value, lecture: !value.lecture, courseId: value.lecture ? null : value.courseId })}
              className={`lecture-chip flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${value.lecture ? "border-text text-text" : "border-dashed border-line text-muted"}`}
              style={value.lecture ? ({ "--chip": SUBJECT_COLOR[value.subject] } as CSSProperties) : undefined}
            >
              <MonitorPlay size={11} /> 인강
            </button>
          )}
          {needTrack && (
            <Link href="/me/track" className="px-1 py-0.5 text-[11px] font-semibold text-accent underline underline-offset-2">
              계열 고르기
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
