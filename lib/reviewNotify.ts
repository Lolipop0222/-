"use client";

/**
 * 문제집 복습 알림 (2026-12-10) — APK의 네이티브 플러그인 ReviewNotify(android/…/ReviewNotifyPlugin.java)에
 * 앞으로 14일 동안 보낼 알림을 시각까지 계산해 넘긴다. 웹·아이폰에는 플러그인이 없어 아무 일도 안 한다(홈 카드로만).
 * 알림 종류 (설계서 7절): 매일 정한 시각 「오늘 복습 N문제 · 약 M분」 · 3시간 뒤 아직 남았으면 한 번 더 ·
 * 끝냈지만 채점 안 한 분량은 7일째에 한 번 · 목표 시험 14일 전 마지막 점검 시작 · 일요일 밤 이번 주 요약.
 */
import { dayToYmd, ymdToDay } from "@/lib/lectures";
import { LAST_CHECK_DAYS, UNGRADED_DAYS, forecast } from "@/lib/review";
import type { ReviewData } from "@/lib/useReview";

export type NotifyEvent = { at: number; id: number; title: string; text: string; path: string };
/** 루틴 중 문제집을 단 것 (요일 0=일…6=토) — 아직 만들어지지 않은 날의 문제집 분량을 알리려고 */
export type WbRoutine = { workbook_id: string; weekdays: number[]; active: boolean; wb_mode?: string | null; wb_amount?: number | null };

type Plugin = {
  schedule: (d: { events: NotifyEvent[] }) => Promise<void>;
  /** v 2부터 (2026-12-21 APK): next = 걸어 둔 다음 알림 시각(ms, 없으면 0), count = 저장한 알림 수, exact = 정확한 시각 알람 가능 */
  status: () => Promise<{ enabled: boolean; asked: boolean; v: number; next?: number; count?: number; exact?: boolean }>;
  request: () => Promise<{ enabled: boolean }>;
  /** v 2부터: 지금 바로 시험 알림 한 개 */
  test?: () => Promise<{ shown: boolean }>;
};

export function notifyPlugin(): Plugin | null {
  if (typeof window === "undefined") return null;
  const cap = (window as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
  const p = cap?.Plugins?.ReviewNotify as Plugin | undefined;
  return p && typeof p.schedule === "function" ? p : null;
}

const at = (ymd: string, hhmm: string, plusMin = 0) => Date.parse(`${ymd}T${hhmm}:00+09:00`) + plusMin * 60_000;
const KIND = { daily: 1, remind: 2, ungraded: 3, lastCheck: 4, weekly: 5 } as const;
const idOf = (kind: number, day: number) => kind * 1000 + (((day % 1000) + 1000) % 1000);

/** 지금(now)보다 뒤의 알림 목록 */
export function buildEvents(d: ReviewData, now: number, routines: WbRoutine[] = []): NotifyEvent[] {
  const s = d.settings;
  if (!s.notify || d.workbooks.every((w) => w.archived)) return [];
  const time = /^\d{2}:\d{2}$/.test(s.notify_time) ? s.notify_time : "19:00";
  const out: NotifyEvent[] = [];
  const fc = forecast(d.items, d.wbs, d.today, s, d.exam, d.est, 14);
  fc.forEach((f, k) => {
    const day = d.today + k;
    // 그날 풀 문제집 분량 (2026-12-21 — 틀린 문제가 아직 없으면 복습 알림이 하나도 없어서 "알림이 안 와"였다)
    const books = wbOfDay(d, routines, day);
    if (f.count <= 0 && books.length === 0) return;
    if (f.count <= 0) {
      out.push({
        at: at(f.day, time),
        id: idOf(KIND.daily, day),
        title: `오늘 문제집 ${books.length}권 · ${books.map((b) => b.amount).join(" · ")}`,
        text: `${books.map((b) => `「${b.title}」`).join(" ")} — 다 풀면 플래너에서 체크하고 채점해요`,
        path: "/planner",
      });
      return;
    }
    const by = Object.entries(f.by)
      .map(([sub, n]) => `${sub} ${n}`)
      .join(" · ");
    const bookLine = books.length ? ` · 문제집 ${books.map((b) => `「${b.title}」`).join(" ")}` : "";
    out.push({ at: at(f.day, time), id: idOf(KIND.daily, day), title: `오늘 복습 ${f.count}문제 · 약 ${Math.max(1, f.minutes)}분`, text: (by ? `${by} — 해설 없이 다시 풀어 봐요` : "해설 없이 다시 풀어 봐요") + bookLine, path: "/review" });
    // 3시간 뒤 한 번 더 (그날 안에서만). 끝내면 앱이 남은 수를 다시 보내 이 알림이 빠진다
    const r = at(f.day, time, 180);
    if (r < at(f.day, "23:59")) out.push({ at: r, id: idOf(KIND.remind, day), title: `복습 ${f.count}문제가 남았어요`, text: "오늘 몫만 하면 돼요. 내일로 밀리면 간격이 꼬여요.", path: "/review" });
  });
  for (const t of d.ungraded) {
    const day = ymdToDay(t.task_date) + UNGRADED_DAYS;
    if (day < d.today) continue;
    const wb = d.wbs.get(t.workbook_id);
    out.push({
      at: at(dayToYmd(day), time, 1),
      id: idOf(KIND.ungraded, day),
      title: `채점 안 한 분량이 있어요`,
      text: `「${wb?.title ?? "문제집"}」 ${t.task_date.slice(5).replace("-", "/")} 분량 — 오늘 채점하지 않으면 틀린 문제가 복습에 안 들어가요.`,
      path: "/workbooks",
    });
  }
  if (d.exam) {
    const day = d.exam.day - LAST_CHECK_DAYS;
    const live = d.items.filter((i) => i.state === "active").length;
    if (day >= d.today && live > 0)
      out.push({ at: at(dayToYmd(day), time, 2), id: idOf(KIND.lastCheck, day), title: `${d.exam.name} D-${LAST_CHECK_DAYS} · 마지막 점검 시작`, text: `복습 중인 ${live}문제를 시험 전까지 한 번씩 모두 다시 풀어요.`, path: "/review" });
  }
  // 일요일 밤 9시: 이번 주(월~지금) 요약
  const dow = new Date(d.today * 86_400_000).getUTCDay();
  const sunday = d.today + ((7 - dow) % 7);
  const monday = sunday - 6;
  const week = d.attempts.filter((a) => a.kind === "review" && ymdToDay(a.day) >= monday);
  const ok = week.filter((a) => a.result === "o").length;
  const grad = d.items.filter((i) => i.state === "graduated" && i.last_reviewed && ymdToDay(i.last_reviewed) >= monday).length;
  out.push({
    at: at(dayToYmd(sunday), "21:00"),
    id: idOf(KIND.weekly, sunday),
    title: "이번 주 복습",
    text: week.length ? `${week.length}문제 다시 풂 · ○ ${Math.round((ok / week.length) * 100)}% · 졸업 ${grad}문제. 다음 주도 하루 ${s.daily_minutes}분!` : "이번 주엔 복습을 안 했어요. 다음 주엔 하루 몇 문제만이라도!",
    path: "/workbooks",
  });
  return out.filter((e) => e.at > now + 30_000).sort((a, b) => a.at - b.at);
}

/** 그날(day) 아직 안 끝낸 문제집 분량 — 이미 만들어진 과제 + (그 문제집 과제가 아직 없으면) 그 요일 루틴 */
function wbOfDay(d: ReviewData, routines: WbRoutine[], day: number): { title: string; amount: string }[] {
  const ymd = dayToYmd(day);
  const sum = new Map<string, { problems: number; pages: number }>();
  const add = (id: string, mode: string | null | undefined, n: number | null | undefined) => {
    const v = sum.get(id) ?? { problems: 0, pages: 0 };
    v[mode === "pages" ? "pages" : "problems"] += Math.max(1, n || 10);
    sum.set(id, v);
  };
  const seen = new Set<string>();
  for (const t of d.tasks) {
    if (t.task_date !== ymd || t.wb_direct || t.wb_mode === "review") continue; // 바로 기록은 할 일이 아니고, 오답 복습은 복습 알림이 맡는다
    seen.add(t.workbook_id);
    if (!t.done) add(t.workbook_id, t.wb_mode, t.wb_amount);
  }
  const dow = new Date(day * 86_400_000).getUTCDay();
  for (const r of routines) {
    if (!r.active || !r.workbook_id || r.wb_mode === "review" || seen.has(r.workbook_id) || !r.weekdays.includes(dow)) continue;
    add(r.workbook_id, r.wb_mode, r.wb_amount);
  }
  return [...sum]
    .map(([id, v]) => ({ wb: d.wbs.get(id), v }))
    .filter((x) => x.wb && !x.wb.archived)
    .map((x) => ({ title: x.wb!.title, amount: [x.v.problems && `${x.v.problems}문제`, x.v.pages && `${x.v.pages}쪽`].filter(Boolean).join("+") }));
}

let lastSent = "";
export async function sendEvents(events: NotifyEvent[]): Promise<void> {
  const p = notifyPlugin();
  if (!p) return;
  const sig = JSON.stringify(events);
  if (sig === lastSent) return;
  try {
    await p.schedule({ events });
    lastSent = sig;
  } catch {
    // 예전 APK — 조용히
  }
}
