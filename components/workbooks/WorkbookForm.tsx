"use client";

import { useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { ErrorText, PrimaryButton } from "@/components/ui";
import { RANKED_SUBJECTS, SUBJECT_COLOR, detailsFor, type RankedSubject } from "@/lib/subjects";
import { koreanError } from "@/lib/supabase";
import { saveWorkbook, type Unit, type Workbook } from "@/lib/workbooks";

const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] outline-none placeholder:text-faint focus:border-accent";
const small = "num h-9 w-full min-w-0 rounded-lg border border-line bg-bg px-1.5 text-center text-[13px] outline-none placeholder:text-faint focus:border-accent";

type Row = { id?: string; name: string; pf: string; pt: string; gf: string; gt: string; ans: string; tag: string };
const toRow = (u: Unit): Row => ({
  id: u.id,
  name: u.name,
  pf: String(u.problem_from),
  pt: String(u.problem_to),
  gf: u.page_from ? String(u.page_from) : "",
  gt: u.page_to ? String(u.page_to) : "",
  ans: u.answer_page ? String(u.answer_page) : "",
  tag: u.topic_tag ?? "",
});
const digits = (v: string) => v.replace(/\D/g, "").slice(0, 4);
const num = (v: string) => (v ? Number(v) : null);

/**
 * 문제집 등록·고치기 (설계서 4.1의 Problem·Unit) — 간단히 "전체 문제 수"만, 또는 단원마다 문제 번호·쪽·해설 쪽·유형 태그.
 * 쪽은 선택 — 모든 단원에 적으면 쪽 진도 %를 보여 준다("하루 N쪽"은 쪽을 안 적어도 고를 수 있음).
 */
export default function WorkbookForm({ wb, onDone, onCancel }: { wb: Workbook | null; onDone: (id: string) => void; onCancel: () => void }) {
  const auth = useAuth();
  const grade = auth.status === "ready" ? auth.profile.grade : null;
  const track = auth.status === "ready" ? (auth.profile.track ?? null) : null;
  const [title, setTitle] = useState(wb?.title ?? "");
  const [subject, setSubject] = useState<RankedSubject>(wb?.subject ?? "수학");
  const [detail, setDetail] = useState<string | null>(wb?.detail ?? null);
  const simpleStart = !wb || (wb.units.length === 1 && !wb.units[0].page_from && !wb.units[0].answer_page && !wb.units[0].topic_tag && wb.units[0].problem_from === 1);
  const [simple, setSimple] = useState(simpleStart);
  const [total, setTotal] = useState(wb && simpleStart ? String(wb.units[0]?.problem_to ?? "") : "");
  const [rows, setRows] = useState<Row[]>(wb && wb.units.length ? wb.units.map(toRow) : [{ name: "", pf: "1", pt: "", gf: "", gt: "", ans: "", tag: "" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const details = detailsFor(grade, track, subject);

  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  function addRow() {
    setRows((r) => {
      const last = r[r.length - 1];
      const nextNo = last && last.pt ? String(Number(last.pt) + 1) : "";
      const nextPage = last && last.gt ? String(Number(last.gt) + 1) : "";
      return [...r, { name: "", pf: nextNo, pt: "", gf: nextPage, gt: "", ans: "", tag: "" }].slice(0, 200);
    });
  }

  const units: Unit[] = simple
    ? [{ id: wb?.units[0]?.id, ord: 0, name: "전체", problem_from: 1, problem_to: Number(total) || 0, page_from: null, page_to: null, answer_page: null, topic_tag: null }]
    : rows.map((r, i) => ({
        id: r.id,
        ord: i,
        name: r.name.trim() || `${i + 1}단원`,
        problem_from: Number(r.pf) || 0,
        problem_to: Number(r.pt) || 0,
        page_from: num(r.gf),
        page_to: num(r.gt),
        answer_page: num(r.ans),
        topic_tag: r.tag.trim() || null,
      }));

  const badUnit = units.findIndex((u) => !(u.problem_from >= 1 && u.problem_to >= u.problem_from && u.problem_to <= 9999));
  const badPage = units.findIndex((u) => !!u.page_from !== !!u.page_to || (!!u.page_from && !!u.page_to && u.page_to < u.page_from));
  const overlap = (() => {
    const s = [...units].sort((a, b) => a.problem_from - b.problem_from);
    return s.some((u, i) => i > 0 && u.problem_from <= s[i - 1].problem_to);
  })();
  const problem = !title.trim()
    ? "문제집 이름을 적어 주세요"
    : simple && !(Number(total) >= 1 && Number(total) <= 9999)
      ? "전체 문제 수는 1~9999예요"
      : !simple && badUnit >= 0
        ? `${badUnit + 1}번째 단원의 문제 번호를 확인해 주세요`
        : !simple && badPage >= 0
          ? `${badPage + 1}번째 단원의 쪽은 시작과 끝을 둘 다 적거나 둘 다 비워 주세요`
          : overlap
          ? "단원끼리 문제 번호가 겹쳐요"
          : null;

  async function save() {
    if (busy || problem) return;
    setBusy(true);
    setError(null);
    try {
      const id = await saveWorkbook({ title: title.trim(), subject, detail: detail && details.includes(detail) ? detail : null, units }, wb?.id);
      onDone(id);
    } catch (e) {
      setError(koreanError(e));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Field label="문제집 이름">
        <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 40))} maxLength={40} placeholder="예: 쎈 수학Ⅰ, 자이스토리 독서" className={field} />
      </Field>
      <Field label="과목">
        <div className="flex flex-wrap gap-1.5">
          {RANKED_SUBJECTS.map((s) => (
            <button
              type="button"
              key={s}
              aria-pressed={subject === s}
              onClick={() => {
                setSubject(s);
                setDetail(null);
              }}
              className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[13px] font-semibold ${subject === s ? "border-text bg-surface-2" : "border-line text-muted"}`}
            >
              <span className="size-2 rounded-full" style={{ background: SUBJECT_COLOR[s] }} />
              {s}
            </button>
          ))}
        </div>
        {details.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {details.map((d) => (
              <button
                type="button"
                key={d}
                aria-pressed={detail === d}
                onClick={() => setDetail(detail === d ? null : d)}
                className={`rounded-lg border px-2 py-1 text-[12px] font-semibold ${detail === d ? "border-text bg-surface-2" : "border-line text-faint"}`}
              >
                {d}
              </button>
            ))}
          </div>
        )}
      </Field>

      <Field label="문제 범위">
        <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 text-[13px] font-semibold">
          {[
            [true, "간단히 (전체 문제 수)"],
            [false, "단원별로"],
          ].map(([v, l]) => (
            <button type="button" key={String(v)} aria-pressed={simple === v} onClick={() => setSimple(v as boolean)} className={`h-9 rounded-lg ${simple === v ? "bg-surface text-text shadow-sm" : "text-muted"}`}>
              {l as string}
            </button>
          ))}
        </div>
        {simple ? (
          <div className="flex items-center gap-2">
            <input inputMode="numeric" value={total} onChange={(e) => setTotal(digits(e.target.value))} placeholder="예: 320" className={`${field} num w-32`} />
            <span className="text-[14px] text-muted">문제 (1번부터)</span>
          </div>
        ) : (
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={i} className="rounded-xl border border-line p-2.5">
                <div className="flex items-center gap-2">
                  <input
                    value={r.name}
                    onChange={(e) => set(i, { name: e.target.value.slice(0, 30) })}
                    placeholder={`${i + 1}단원 이름`}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-[14px] outline-none placeholder:text-faint focus:border-accent"
                  />
                  {rows.length > 1 && (
                    <button type="button" aria-label={`${i + 1}번째 단원 지우기`} onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="grid size-9 shrink-0 place-items-center rounded-lg text-faint">
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-[auto_1fr_auto_1fr] items-center gap-x-1.5 gap-y-1.5 text-[12px] text-muted">
                  <span>문제</span>
                  <div className="flex items-center gap-1">
                    <input aria-label="첫 번호" inputMode="numeric" value={r.pf} onChange={(e) => set(i, { pf: digits(e.target.value) })} className={small} />
                    <span>~</span>
                    <input aria-label="끝 번호" inputMode="numeric" value={r.pt} onChange={(e) => set(i, { pt: digits(e.target.value) })} className={small} />
                  </div>
                  <span>쪽</span>
                  <div className="flex items-center gap-1">
                    <input aria-label="첫 쪽" inputMode="numeric" value={r.gf} onChange={(e) => set(i, { gf: digits(e.target.value) })} placeholder="선택" className={small} />
                    <span>~</span>
                    <input aria-label="끝 쪽" inputMode="numeric" value={r.gt} onChange={(e) => set(i, { gt: digits(e.target.value) })} placeholder="선택" className={small} />
                  </div>
                  <span>해설</span>
                  <div className="flex items-center gap-1">
                    <span>p.</span>
                    <input aria-label="해설 쪽" inputMode="numeric" value={r.ans} onChange={(e) => set(i, { ans: digits(e.target.value) })} placeholder="선택" className={small} />
                  </div>
                  <span>유형</span>
                  <input
                    aria-label="유형 태그"
                    value={r.tag}
                    onChange={(e) => set(i, { tag: e.target.value.slice(0, 20) })}
                    placeholder="예: 수열의 합"
                    className="h-9 min-w-0 rounded-lg border border-line bg-bg px-1.5 text-[13px] outline-none placeholder:text-faint focus:border-accent"
                  />
                </div>
              </div>
            ))}
            {rows.length < 200 && (
              <button type="button" onClick={addRow} className="flex h-10 w-full items-center justify-center gap-1 rounded-xl border border-dashed border-line text-[13px] font-semibold text-muted">
                <Plus size={16} /> 단원 추가
              </button>
            )}
            <p className="text-[11px] leading-relaxed text-faint">
              쪽은 선택이에요 — 모든 단원에 적으면 쪽 진도(%)를 보여 주고, 「하루 N쪽」 분량이 마지막 쪽에서 멈춰요. 쪽과 문제 번호는 서로 짐작하지 않아요. 해설 쪽은 복습할 때 답을 확인할 곳으로 보여 줘요. 유형 태그가 같은 문제는 다른 문제집이어도 복습할 때 떨어뜨려 섞어요.
            </p>
          </div>
        )}
      </Field>

      {(problem || error) && <ErrorText>{error ?? problem}</ErrorText>}
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <button type="button" onClick={onCancel} className="h-12 rounded-xl border border-line px-5 text-[14px] font-semibold text-muted">
          취소
        </button>
        <PrimaryButton onClick={save} disabled={busy || !!problem}>
          {busy ? "저장 중…" : wb ? "저장" : "등록"}
        </PrimaryButton>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-semibold text-muted">{label}</p>
      {children}
    </div>
  );
}
