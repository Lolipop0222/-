"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { listRoutines } from "@/lib/planner";
import { buildEvents, notifyPlugin, type NotifyEvent, type WbRoutine } from "@/lib/reviewNotify";
import type { ReviewSettings } from "@/lib/review";
import type { ReviewData } from "@/lib/useReview";

type St = { native: boolean; enabled: boolean; asked: boolean; v: number; exact: boolean; count: number };

const WD = ["일", "월", "화", "수", "목", "금", "토"];
function when(ms: number): string {
  const k = new Date(ms + 9 * 3_600_000);
  const hh = String(k.getUTCHours()).padStart(2, "0");
  const mm = String(k.getUTCMinutes()).padStart(2, "0");
  return `${k.getUTCMonth() + 1}/${k.getUTCDate()}(${WD[k.getUTCDay()]}) ${hh}:${mm}`;
}

/**
 * 복습 설정 — 이 기기에서 알림이 켜져 있는지 (APK만). 꺼져 있으면 허용 단추.
 * 2026-12-21 (사용자: "복습 알림이 안 와"): 다음에 올 알림을 미리 보여 주고, 시험 알림 단추(새 APK)와 갤럭시 절전 안내.
 */
export default function ReviewNotifyStatus({ data, settings }: { data?: ReviewData; settings?: ReviewSettings }) {
  const [st, setSt] = useState<St | null>(null);
  const [routines, setRoutines] = useState<WbRoutine[]>([]);
  const [next, setNext] = useState<NotifyEvent | null | undefined>(undefined);
  const [tested, setTested] = useState<string | null>(null);
  const check = useCallback(async () => {
    const p = notifyPlugin();
    if (!p) return setSt({ native: false, enabled: false, asked: false, v: 0, exact: false, count: 0 });
    try {
      const r = await p.status();
      setSt({ native: true, enabled: r.enabled, asked: r.asked, v: r.v ?? 1, exact: r.exact ?? false, count: r.count ?? 0 });
    } catch {
      setSt({ native: false, enabled: false, asked: false, v: 0, exact: false, count: 0 });
    }
  }, []);
  useEffect(() => {
    const id = setTimeout(check, 0);
    const onVis = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [check]);
  useEffect(() => {
    let alive = true;
    listRoutines().then(
      (rs) => alive && setRoutines(rs.filter((r) => r.workbook_id).map((r) => ({ workbook_id: r.workbook_id!, weekdays: r.weekdays, active: r.active, wb_mode: r.wb_mode, wb_amount: r.wb_amount }))),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  // 다음 알림 (지금 고른 설정으로 — 저장 전에도)
  useEffect(() => {
    if (!data || !settings) return;
    const id = setTimeout(() => setNext(buildEvents({ ...data, settings }, Date.now(), routines)[0] ?? null), 0);
    return () => clearTimeout(id);
  }, [data, settings, routines]);

  if (!st) return null;
  const preview =
    settings && next !== undefined ? (
      <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
        <BellRing size={13} className="mt-0.5 shrink-0" />
        {!settings.notify ? (
          <span>알림을 꺼 뒀어요.</span>
        ) : next ? (
          <span>
            다음 알림 <b className="num text-text">{when(next.at)}</b> · {next.title}
          </span>
        ) : (
          <span>앞으로 2주 동안 보낼 알림이 없어요. 루틴에 문제집을 달거나 채점에서 틀린 문제가 생기면 그날 알려 줘요.</span>
        )}
      </p>
    ) : null;
  if (!st.native)
    return (
      <>
        {preview}
        <p className="mt-3 text-[12px] text-faint">이 기기에서는 알림을 보낼 수 없어요. 새 안드로이드 앱(APK)에서 받을 수 있어요.</p>
      </>
    );
  if (!st.enabled)
    return (
      <>
        {preview}
        <div className="mt-3 rounded-xl bg-warn-soft px-3 py-2">
          <p className="text-[12px] font-semibold text-warn">이 기기에서 대품타 알림이 꺼져 있어요.</p>
          <button
            onClick={async () => {
              await notifyPlugin()?.request().catch(() => null);
              setTimeout(check, 1500);
            }}
            className="mt-1.5 h-9 w-full rounded-lg bg-warn text-[13px] font-bold text-bg"
          >
            알림 허용하기
          </button>
          {st.asked && <p className="mt-1 text-[11px] text-muted">허용 창이 안 뜨면 설정 → 애플리케이션 → 대품타 → 알림에서 켜 주세요.</p>}
        </div>
      </>
    );
  const p = notifyPlugin();
  return (
    <>
      {preview}
      <p className="mt-3 text-[12px] font-semibold text-live">이 기기에서 알림을 받을 수 있어요.</p>
      {st.v >= 2 && p?.test ? (
        <button
          onClick={async () => {
            const r = await p.test!().catch(() => null);
            setTested(r?.shown ? "알림을 보냈어요. 위에서 내려 확인해 보세요." : "알림을 띄우지 못했어요. 설정 → 애플리케이션 → 대품타 → 알림을 확인해 주세요.");
          }}
          className="mt-2 h-9 w-full rounded-lg border border-line text-[13px] font-semibold text-text"
        >
          시험 알림 보내기
        </button>
      ) : (
        <p className="mt-1 text-[11px] text-faint">새 APK를 깔면 정한 시각을 더 정확히 지키고, 시험 알림도 보낼 수 있어요.</p>
      )}
      {tested && <p className="mt-1 text-[11px] text-muted">{tested}</p>}
      {st.v >= 2 && !st.exact && <p className="mt-1 text-[11px] text-warn">이 기기에서는 정확한 시각 알람이 꺼져 있어 몇 분 늦을 수 있어요.</p>}
      <p className="mt-2 text-[11px] leading-relaxed text-faint">
        갤럭시에서 알림이 늦거나 안 오면: 설정 → 애플리케이션 → 대품타 → 배터리 → 「제한 없음」으로 바꿔 주세요. (절전이 앱을 재우면 알람이 막혀요)
      </p>
    </>
  );
}
