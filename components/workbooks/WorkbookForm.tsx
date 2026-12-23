"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { ErrorText, PrimaryButton } from "@/components/ui";
import { RANKED_SUBJECTS, SUBJECT_COLOR, detailsFor, type RankedSubject } from "@/lib/subjects";
import { koreanError } from "@/lib/supabase";
import { UNIT_SPAN, perUnit, saveWorkbook, type Unit, type Workbook } from "@/lib/workbooks";

const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] outline-none placeholder:text-faint focus:border-accent";
const box = "num h-9 shrink-0 rounded-lg border border-line bg-bg px-1 text-center text-[14px] outline-none placeholder:text-faint focus:border-accent";
const small = "num h-9 w-full min-w-0 rounded-lg border border-line bg-bg px-1.5 text-center text-[13px] outline-none placeholder:text-faint focus:border-accent";

type Numbering = "continuous" | "per_unit";
/** pf~pt = 이어지는 번호, cnt = 단원마다 1번부터일 때 그 단원 문제 수, off = 이미 저장된 단원의 번호 자리 */
type Row = { id?: string; off?: number; name: string; pf: string; pt: string; cnt: string; gf: string; gt: string; ans: string; tag: string };
const blank = (pf = "", gf = ""): Row => ({ name: "", pf, pt: "", cnt: "", gf, gt: "", ans: "", tag: "" });
const toRow = (u: Unit): Row => ({
  id: u.id,
  off: u.num_offset || undefined,
  name: u.name,
  pf: String(u.problem_from),
  pt: String(u.problem_to),
  cnt: String(u.problem_to - u.problem_from + 1),
  gf: u.page_from ? String(u.page_from) : "",
  gt: u.page_to ? String(u.page_to) : "",
  ans: u.answer_page ? String(u.answer_page) : "",
  tag: u.topic_tag ?? "",
});
const digits = (v: string, n = 4) => v.replace(/\D/g, "").slice(0, n);
const num = (v: string) => (v ? Number(v) : null);

/**
 * 문제집 등록·고치기 (설계서 4.1의 Problem·Unit).
 * 2026-12-23 다시 짬 (사용자: "문제집마다 서술된 유형이 달라 헷갈려 — 번호가 쭉 이어지는지, 단원마다 끊기는지"):
 *   ① 번호 방식을 먼저 고른다 — 처음부터 끝까지 이어짐(1…1024) / 단원마다 1번부터 다시
 *   ② 이어지면 "전체 문제 수만" 또는 단원마다 몇 번~몇 번, 단원마다 다시 시작하면 단원 이름 + 문제 수만
 *   ③ 쪽·해설 쪽·유형은 「더 적기」 안에 (선택)
 *   아래에 "1단원 1~20번 · 2단원 1~37번 → 모두 57문제"처럼 어떻게 알아들었는지 보여 준다.
 */
export default function WorkbookForm({
  wb,
  hasRecords,
  onDone,
  onCancel,
}: {
  wb: Workbook | null;
  /** 이미 푼 기록·복습이 있으면 번호 방식은 못 바꾼다 (저장된 번호의 뜻이 바뀌므로) */
  hasRecords?: boolean;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const auth = useAuth();
  const grade = auth.status === "ready" ? auth.profile.grade : null;
  const track = auth.status === "ready" ? (auth.profile.track ?? null) : null;
  const [title, setTitle] = useState(wb?.title ?? "");
  const [subject, setSubject] = useState<RankedSubject>(wb?.subject ?? "수학");
  const [detail, setDetail] = useState<string | null>(wb?.detail ?? null);
  const startPerUnit = !!wb && perUnit(wb);
  const [numbering, setNumbering] = useState<Numbering | null>(wb ? (startPerUnit ? "per_unit" : "continuous") : null);
  const simpleStart = !wb || (!startPerUnit && wb.units.length === 1 && !wb.units[0].page_from && !wb.units[0].answer_page && !wb.units[0].topic_tag && wb.units[0].problem_from === 1);
  const [simple, setSimple] = useState(simpleStart);
  const [total, setTotal] = useState(wb && simpleStart ? String(wb.units[0]?.problem_to ?? "") : "");
  const [rows, setRows] = useState<Row[]>(wb && wb.units.length && !simpleStart ? [...wb.units].sort((a, b) => a.ord - b.ord).map(toRow) : [blank("1")]);
  const [more, setMore] = useState(!!wb && wb.units.some((u) => u.page_from || u.answer_page || u.topic_tag));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const details = detailsFor(grade, track, subject);
  const split = numbering === "per_unit";

  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  function addRow() {
    setRows((r) => {
      const last = r[r.length - 1];
      const nextNo = last && last.pt ? String(Number(last.pt) + 1) : "";
      const nextPage = last && last.gt ? String(Number(last.gt) + 1) : "";
      return [...r, blank(nextNo, nextPage)].slice(0, 200);
    });
  }
  function pick(n: Numbering) {
    if (n === numbering) return;
    setNumbering(n);
    if (n === "per_unit") {
      // 이어지는 번호로 적어 둔 단원이 있으면 문제 수로 옮긴다
      setRows((r) => r.map((x) => (x.cnt || !x.pf || !x.pt ? x : { ...x, cnt: String(Math.max(1, Number(x.pt) - Number(x.pf) + 1)) })));
    } else {
      // 문제 수로 적어 둔 단원은 이어지는 번호로
      setRows((r) => {
        let next = 1;
        return r.map((x) => {
          if (!x.cnt || (x.pf && x.pt && !x.off)) return x;
          const pf = next;
          next += Number(x.cnt);
          return { ...x, off: undefined, pf: String(pf), pt: String(pf + Number(x.cnt) - 1) };
        });
      });
    }
  }

  // 단원마다 1번부터 — 이미 있는 단원은 자리를 그대로, 새 단원은 가장 뒤 자리 다음 (순서대로 커져야 진도 계산이 맞다)
  const maxOff = Math.max(0, ...rows.map((r) => r.off ?? 0));
  let nextOff = maxOff;
  const units: Unit[] = !numbering
    ? []
    : !split && simple
      ? [{ id: wb && !startPerUnit ? wb.units[0]?.id : undefined, ord: 0, name: "전체", problem_from: 1, problem_to: Number(total) || 0, page_from: null, page_to: null, answer_page: null, topic_tag: null }]
      : rows.map((r, i) => {
          const base = {
            id: r.id,
            ord: i,
            name: r.name.trim() || `${i + 1}단원`,
            page_from: more ? num(r.gf) : null,
            page_to: more ? num(r.gt) : null,
            answer_page: more ? num(r.ans) : null,
            topic_tag: more ? r.tag.trim() || null : null,
          };
          if (!split) return { ...base, problem_from: Number(r.pf) || 0, problem_to: Number(r.pt) || 0, num_offset: 0 };
          const off = r.off ?? (nextOff += UNIT_SPAN);
          return { ...base, problem_from: off + 1, problem_to: off + (Number(r.cnt) || 0), num_offset: off };
        });

  const count = (u: Unit) => Math.max(0, u.problem_to - u.problem_from + 1);
  const badUnit = split
    ? rows.findIndex((r) => !(Number(r.cnt) >= 1 && Number(r.cnt) <= 999))
    : units.findIndex((u) => !(u.problem_from >= 1 && u.problem_to >= u.problem_from && u.problem_to <= 9999));
  const badPage = units.findIndex((u) => !!u.page_from !== !!u.page_to || (!!u.page_from && !!u.page_to && u.page_to < u.page_from));
  // 이어지는 번호는 단원 순서대로 커져야 한다 — 뒤 단원이 다시 1번(또는 더 작은 번호)부터면 "단원마다 1번부터"일 가능성이 크다
  const restart = !split && !simple && units.findIndex((u, i) => i > 0 && u.problem_from >= 1 && u.problem_from <= units[i - 1].problem_to);
  const problem = !title.trim()
    ? "문제집 이름을 적어 주세요"
    : !numbering
      ? "문제 번호가 어떻게 매겨져 있는지 골라 주세요"
      : !split && simple && !(Number(total) >= 1 && Number(total) <= 9999)
        ? "전체 문제 수는 1~9999예요"
        : badUnit >= 0
          ? split
            ? `${badUnit + 1}번째 단원의 문제 수를 적어 주세요 (1~999)`
            : `${badUnit + 1}번째 단원의 문제 번호를 확인해 주세요`
          : typeof restart === "number" && restart > 0
            ? `${restart + 1}번째 단원 번호가 앞 단원과 겹쳐요`
            : badPage >= 0
              ? `${badPage + 1}번째 단원의 쪽은 시작과 끝을 둘 다 적거나 둘 다 비워 주세요`
              : split && nextOff > 300_000
                ? "단원을 너무 많이 바꿨어요. 새 문제집으로 등록해 주세요"
                : null;

  // 어떻게 알아들었는지 — "1단원 1~20번 · 2단원 1~37번 → 모두 57문제"
  const valid = units.filter((u) => u.problem_to >= u.problem_from && u.problem_from >= 1);
  const all = valid.reduce((s, u) => s + count(u), 0);
  const parts = valid.slice(0, 4).map((u) => (split ? `${u.name} 1~${count(u)}번` : `${!simple ? `${u.name} ` : ""}${u.problem_from}~${u.problem_to}번`));
  const summary = all > 0 ? `${parts.join(" · ")}${valid.length > 4 ? ` 외 ${valid.length - 4}단원` : ""} → 모두 ${all}문제` : null;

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

  const choiceBtn = (n: Numbering, head: string, ex: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={numbering === n}
      disabled={hasRecords && numbering !== n}
      onClick={() => pick(n)}
      className={`w-full rounded-xl border px-3 py-2.5 text-left disabled:opacity-40 ${numbering === n ? "border-accent bg-accent-soft" : "border-line"}`}
    >
      <span className="flex items-center gap-2">
        <span className={`grid size-4 shrink-0 place-items-center rounded-full border-2 ${numbering === n ? "border-accent" : "border-faint"}`}>
          {numbering === n && <span className="size-1.5 rounded-full bg-accent" />}
        </span>
        <span className="text-[14px] font-semibold">{head}</span>
      </span>
      <span className="num mt-0.5 block pl-6 text-[12px] text-muted">{ex}</span>
    </button>
  );

  return (
    <div className="space-y-5">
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

      <Field label="문제 번호가 어떻게 매겨져 있나요?">
        <div className="space-y-1.5" role="radiogroup" aria-label="문제 번호 방식">
          {choiceBtn("continuous", "처음부터 끝까지 쭉 이어져요", "예: 1, 2, 3 … 1024번")}
          {choiceBtn("per_unit", "단원마다 1번부터 다시 시작해요", "예: 1단원 1~20번, 2단원 1~37번")}
        </div>
        {hasRecords && <p className="mt-1.5 text-[11px] text-faint">이미 푼 기록이 있어서 번호 방식은 바꿀 수 없어요.</p>}
      </Field>

      {numbering && (
        <Field label={split ? "단원과 문제 수" : "문제 범위"}>
          {!split && (
            <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 text-[13px] font-semibold">
              {[
                [true, "전체 문제 수만"],
                [false, "단원도 적기"],
              ].map(([v, l]) => (
                <button type="button" key={String(v)} aria-pressed={simple === v} onClick={() => setSimple(v as boolean)} className={`h-9 rounded-lg ${simple === v ? "bg-surface text-text shadow-sm" : "text-muted"}`}>
                  {l as string}
                </button>
              ))}
            </div>
          )}
          {!split && simple ? (
            <div className="flex items-center gap-2">
              <span className="text-[14px] text-muted">1번부터</span>
              <input aria-label="전체 문제 수" inputMode="numeric" value={total} onChange={(e) => setTotal(digits(e.target.value))} placeholder="320" className={`${field} num w-28 text-center`} />
              <span className="text-[14px] text-muted">번까지</span>
            </div>
          ) : (
            <div className="space-y-2">
              {rows.map((r, i) => (
                <div key={i} className="rounded-xl border border-line p-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      value={r.name}
                      onChange={(e) => set(i, { name: e.target.value.slice(0, 30) })}
                      aria-label={`${i + 1}번째 단원 이름`}
                      placeholder={`${i + 1}단원 이름 (예: 테마 1-6)`}
                      className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-[14px] outline-none placeholder:text-faint focus:border-accent"
                    />
                    {split ? (
                      <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[12px] text-muted">
                        <input aria-label={`${i + 1}번째 단원 문제 수`} inputMode="numeric" value={r.cnt} onChange={(e) => set(i, { cnt: digits(e.target.value, 3) })} placeholder="20" className={`${box} w-14`} />
                        문제
                      </span>
                    ) : (
                      <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[12px] text-muted">
                        <input aria-label={`${i + 1}번째 단원 첫 번호`} inputMode="numeric" value={r.pf} onChange={(e) => set(i, { pf: digits(e.target.value) })} className={`${box} w-12`} />~
                        <input aria-label={`${i + 1}번째 단원 끝 번호`} inputMode="numeric" value={r.pt} onChange={(e) => set(i, { pt: digits(e.target.value) })} className={`${box} w-12`} />번
                      </span>
                    )}
                    {rows.length > 1 && (
                      <button type="button" aria-label={`${i + 1}번째 단원 지우기`} onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="grid size-8 shrink-0 place-items-center rounded-lg text-faint">
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                  {more && (
                    <div className="mt-2 grid grid-cols-[auto_1fr_auto_1fr] items-center gap-x-1.5 gap-y-1.5 text-[12px] text-muted">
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
                        className="col-span-3 h-9 min-w-0 rounded-lg border border-line bg-bg px-1.5 text-[13px] outline-none placeholder:text-faint focus:border-accent"
                      />
                    </div>
                  )}
                </div>
              ))}
              {rows.length < 200 && (
                <button type="button" onClick={addRow} className="flex h-10 w-full items-center justify-center gap-1 rounded-xl border border-dashed border-line text-[13px] font-semibold text-muted">
                  <Plus size={16} /> 단원 추가
                </button>
              )}
              <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex items-center gap-1 text-[12px] font-semibold text-muted">
                <ChevronDown size={14} className={more ? "rotate-180" : ""} /> 쪽·해설 쪽·유형도 적기 <span className="font-normal text-faint">(선택)</span>
              </button>
              {more && (
                <p className="text-[11px] leading-relaxed text-faint">
                  모든 단원에 쪽을 적으면 쪽 진도(%)를 보여 주고 「하루 N쪽」이 마지막 쪽에서 멈춰요. 쪽과 문제 번호는 서로 짐작하지 않아요. 해설 쪽은 복습할 때 답을 확인할 곳으로, 유형이 같은 문제는 다른 문제집이어도 복습할 때 떨어뜨려 섞어요.
                </p>
              )}
            </div>
          )}
          {summary && !problem && (
            <p className="num mt-2 rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
              {summary}
              {split && <span className="block text-faint">채점·복습할 때 「단원 이름 + 번호」로 보여 줘요.</span>}
            </p>
          )}
        </Field>
      )}

      {(problem || error) && (
        <div className="space-y-1.5">
          <ErrorText>{error ?? problem}</ErrorText>
          {!error && typeof restart === "number" && restart > 0 && !hasRecords && (
            <button type="button" onClick={() => pick("per_unit")} className="w-full rounded-xl bg-accent-soft px-3 py-2 text-left text-[13px] font-semibold text-accent">
              단원마다 1번부터 다시 시작하는 문제집인가요? 눌러서 바꾸기 →
            </button>
          )}
        </div>
      )}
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
