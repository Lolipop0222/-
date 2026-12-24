"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useStudy } from "@/components/StudyProvider";
import { daysUntil, ddayLabel, kstToday } from "@/lib/dday";
import { LECTURES_CHANGED, dayToYmd, loadLecturePack } from "@/lib/lectures";
import { WEEKDAYS, dailySeries, kstDayNo, streaks, toRecords, weekdayOf, type DayStat, type Rec } from "@/lib/stats";
import { loadSessionsSince } from "@/lib/study";
import { RANKED_SUBJECTS } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";
import { useDdays } from "@/lib/useDdays";
import { hasWidget, installedScenes, pushSceneCatalog, pushScenes, pushWidget } from "@/lib/widget";
import { sceneData, shiftDdays, type LecturePack } from "@/lib/scenes";

/**
 * 안드로이드 홈 화면 위젯에 오늘 공부 정보를 넘긴다 (layout). APK(위젯 플러그인이 있는 앱)에서 로그인했을 때만 움직인다.
 * 넘기는 때: 처음·공부 기록이 바뀔 때(시작·정지)·앱을 벗어날 때·5분마다. 그래프 위젯용 16주 합계는 10분마다 또는 기록이 바뀌면 다시 읽음.
 */
export default function WidgetSync() {
  const auth = useAuth();
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setOn(hasWidget()), 1500);
    return () => clearTimeout(id);
  }, []);
  if (!on || auth.status !== "ready") return null;
  return <Sync />;
}

/** 그래프 위젯용 날짜별 합계 (16주). 10분마다 또는 공부 기록이 바뀌면 다시 읽는다 */
type Daily = { at: number; version: number; lecVer: number; days: DayStat[]; recs: Rec[]; lec: LecturePack | null };

/** 구운 그림 기록 — 앱을 닫았다 열어도 같은 그림을 또 굽지 않게 기기에 남긴다 (위젯 그림 파일은 APK가 들고 있다) */
const BAKED_KEY = "daepumta-widget-baked";
type Baked = Map<string, { sig: string; at: number }>;
function loadBaked(uid: string): Baked {
  try {
    const raw = JSON.parse(localStorage.getItem(BAKED_KEY) ?? "null") as { uid: string; m: [string, { sig: string; at: number }][] } | null;
    if (raw?.uid === uid && Array.isArray(raw.m)) return new Map(raw.m);
  } catch {
    // 저장이 막혔거나 깨짐 — 처음부터
  }
  return new Map();
}
function saveBaked(uid: string, m: Baked) {
  try {
    localStorage.setItem(BAKED_KEY, JSON.stringify({ uid, m: [...m] }));
  } catch {
    // 못 남기면 다음에 다시 구울 뿐
  }
}
/** 앱을 연 뒤 이만큼은 그림을 굽지 않는다 — 처음 화면·첫 터치가 먼저 */
const BAKE_DELAY_MS = 8000;
/** 디데이 그림(dated)은 앞으로 이만큼 날짜별로 구워 둔다 — 앱을 며칠 안 열어도 숫자가 맞게. 앞 이틀만 움직이고 나머지는 한 장 */
const DATED_DAYS = 14;
const DATED_ANIM_DAYS = 2;
/** 지금 시간대가 아닌 그림(새벽·낮·노을·밤 중 셋)은 이만큼에 한 번만 새로 굽는다 */
const LAZY_PHASE_MS = 3 * 3600_000;
/** 배포가 바뀌면(그림 모양이 바뀌었을 수 있음) 한 번 다시 굽는다 */
const ART_VER = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";

function Sync() {
  const study = useStudy();
  const auth = useAuth();
  const uid = auth.status === "ready" ? auth.user.id : "";
  const dd = useDdays();
  const latest = useRef<() => void>(() => {});
  const daily = useRef<Daily | null>(null);
  // 구운 그림마다(key, 시간대) 마지막 내용 서명과 시각
  const baked = useRef<Baked | null>(null);
  const mountedAt = useRef(0);
  const delayed = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    mountedAt.current = Date.now();
    return () => clearTimeout(delayed.current);
  }, []);
  const sceneBusy = useRef(false);
  const catalogSent = useRef(false);
  // 인강 커리·강 수가 바뀐 횟수 (lib/lectures가 알림) — 바뀌면 16주 캐시를 버리고 다시 읽는다
  const lecVer = useRef(0);

  useEffect(() => {
    latest.current = async () => {
      const now = Date.now();
      const today = kstToday(now);
      const dayNo = kstDayNo(now);
      const monday = dayNo - ((dayNo + 3) % 7);
      const s = study.summary;
      const bySubject: Record<string, number> = {};
      for (const x of RANKED_SUBJECTS) bySubject[x] = Math.round(s.todayBySubject[x] ?? 0);
      // 오늘 과제·오늘 들은 강 (없으면 건너뜀)
      let tasks: { done: number; total: number } | null = null;
      let lectures: { label: string } | null = null;
      try {
        let t: { data: unknown[] | null; error: unknown } = await supabase().from("tasks").select("done").eq("task_date", today).eq("skipped", false).eq("wb_direct", false);
        if (t.error) t = await supabase().from("tasks").select("done").eq("task_date", today).eq("skipped", false); // wb_direct 열 전 DB
        if (!t.error && t.data) tasks = { done: t.data.filter((x) => (x as { done: boolean }).done).length, total: t.data.length };
        const l = await supabase().from("lecture_logs").select("count").eq("day", today);
        if (!l.error && l.data) {
          const n = l.data.reduce((a, x) => a + Number((x as { count: number }).count), 0);
          lectures = n > 0 ? { label: `인강 ${n}강` } : null;
        }
      } catch {
        // 인터넷이 끊겼으면 있는 것만
      }
      const upcoming = dd.ready ? dd.items.map((i) => ({ i, d: daysUntil(i.date, today) })).filter((x) => x.d >= 0) : [];
      const next = upcoming[0];
      // 그래프 위젯: 16주 날짜별 합계
      const from = monday - 15 * 7;
      let days: DayStat[] | null = null;
      let recs: Rec[] = [];
      let lec: LecturePack | null = null;
      const c = daily.current;
      if (c && now - c.at < 10 * 60_000 && c.version === study.version && c.lecVer === lecVer.current && c.days[c.days.length - 1]?.day === dayNo) ({ days, recs, lec } = c);
      else {
        try {
          const ver = lecVer.current;
          const ss = await loadSessionsSince(from * 86400_000 - 9 * 3600_000);
          recs = toRecords(ss).recs;
          days = dailySeries(recs, from, dayNo);
          // 인강 그림(LectureScenes)용 커리·강 수 — 12 전 DB면 null
          lec = await loadLecturePack(ss);
          daily.current = { at: now, version: study.version, lecVer: ver, days, recs, lec };
        } catch {
          if (c?.days[c.days.length - 1]?.day === dayNo) ({ days, recs, lec } = c);
        }
      }
      const graph = days
        ? (() => {
            const last7 = days.slice(-7);
            const prev = days.slice(-15, -1).filter((x) => x.total > 0);
            return {
              days7: last7.map((x) => ({
                label: x.day === dayNo ? "오늘" : WEEKDAYS[weekdayOf(x.day)],
                by: RANKED_SUBJECTS.map((k) => Math.round(x.by[k])),
                total: Math.round(x.total),
              })),
              heat: { secs: days.map((x) => Math.round(x.total)) },
              streak: streaks(days, dayNo).current,
              avg14: prev.length ? Math.round(prev.reduce((a, x) => a + x.total, 0) / prev.length) : 0,
            };
          })()
        : {};
      const running = study.running;
      await pushWidget({
        v: 1,
        date: today,
        weekStart: dayToYmd(monday),
        updatedAt: now,
        todaySec: Math.round(s.todaySec),
        weekSec: Math.round(s.weekSec),
        todayLectureSec: Math.round(s.todayLectureSec),
        bySubject,
        running: running && running.subject !== "기타" ? { subject: running.subject, lecture: !!running.lecture, startedAt: now - study.elapsed * 1000 } : null,
        dday: next ? { label: `${next.i.title} ${ddayLabel(next.d)}` } : null,
        tasks,
        lectures,
        ...graph,
        ddays: upcoming.slice(0, 3).map((x) => ({ title: x.i.title, days: x.d })),
      });
      // 밤 풍경 위젯: 놓인 것만(위젯마다 고른 그림), 내용(오늘·최근 14일·시각·공부 중)이 바뀌었을 때만 PNG로 굽는다.
      // v2 이상 APK는 움직임 여러 장, 예전 APK는 한 장.
      // 앱을 연 직후에는 굽지 않고 BAKE_DELAY_MS 뒤에 다시 (2026-12-11, 사용자: "처음 들어갈 때 로딩시간 왜 이렇게 길어졌어")
      const wait = mountedAt.current + BAKE_DELAY_MS - Date.now();
      if (days && !sceneBusy.current && wait > 0) {
        clearTimeout(delayed.current);
        delayed.current = setTimeout(() => latest.current(), wait + 100);
      } else if (days && !sceneBusy.current) {
        if (!baked.current) baked.current = loadBaked(uid);
        const bakedMap = baked.current;
        const { keys, version, px } = await installedScenes();
        if (version >= 2 && !catalogSent.current) {
          // 위젯 설정 화면(어떤 그림을 띄울지 고르기)에 보일 목록 — 앱을 열 때 한 번
          catalogSent.current = true;
          const { ALL_SCENES } = await import("@/components/scenes/registry");
          await pushSceneCatalog(ALL_SCENES.map((x) => ({ key: x.key, title: x.title, wide: x.wide, candidate: false, path: x.path })));
        }
        if (keys.length) {
          const runSubj = running && !running.lecture && running.subject !== "기타" ? running.subject : null;
          const sd = { ...sceneData(days, dayNo, now, runSubj, streaks(days, dayNo).current, recs, lec, runSubj ? study.elapsed : 0), dd: upcoming.map((x) => ({ title: x.i.title, days: x.d })) };
          // 디데이 그림 서명 — 디데이 날짜(상대 날 수가 아니라)로 만들어 같은 날짜 그림은 다음 날 다시 굽지 않는다
          const ddSig = JSON.stringify([ART_VER, version, upcoming.map((x) => [x.i.title, x.i.date])]);
          const lecSig = lec ? [lec.courses.map((x) => `${x.id}${x.total}${x.base_count}${x.archived}${x.target_date}${x.title}`).join(), lec.logs.map((x) => `${x.day}${x.count}`).join(), lec.sessions.length] : 0;
          // 공부 중이면 5분 단위로만 다시 굽는다 (움직임 여러 장은 무거워서).
          // APK _v 5(2026-12-07, 사용자: "위젯에서 시간에 따라서 바깥 낮과 밤 풍경이 달라지도록")는 풍경을 새벽·낮·노을·밤 네 벌로 받아
          // 지금 시각에 맞는 것을 스스로 고른다(SceneWidget.phaseNow) → 서명에 시각을 넣지 않는다. 예전 APK는 지금 시각 한 벌.
          const phased = version >= 5;
          const dataSig = JSON.stringify([ART_VER, version, sd.running, Math.round(s.todaySec / (runSubj ? 300 : 60)), sd.days.map((x) => Math.round(x.total / 60)), lecSig, phased ? 0 : sd.hour]);
          const [{ sceneByKey }, { PHASES, PHASE_HOUR, phaseOf }] = await Promise.all([import("@/components/scenes/registry"), import("@/components/scenes/kit")]);
          const cur = phaseOf(sd.hour);
          const jobs: { k: string; sk: string; d: typeof sd; sig: string; lazy: boolean; still?: boolean }[] = [];
          for (const k of keys) {
            const def = sceneByKey(k);
            const sig = dataSig + JSON.stringify(px[k] ?? null);
            if (def?.dated) {
              // 디데이 (2026-12-11): APK _v 6이면 앞으로 2주를 날짜별로(<key>--d20261211) — APK가 오늘 것을 고르고 자정에 바꾼다.
              // 예전 APK는 오늘 한 벌(날이 바뀌면 앱을 열 때까지 어제 숫자)
              const psig = ddSig + JSON.stringify(px[k] ?? null);
              if (version >= 6) {
                for (let i = 0; i < DATED_DAYS; i++) {
                  const still = i >= DATED_ANIM_DAYS;
                  jobs.push({ k, sk: `${k}--d${dayToYmd(dayNo + i).replace(/-/g, "")}`, d: { ...sd, dd: shiftDdays(sd.dd, i) }, sig: psig + (still ? "s" : "a"), lazy: false, still });
                }
              } else jobs.push({ k, sk: k, d: sd, sig: psig + today, lazy: false });
              continue;
            }
            if (phased && def && !def.still && !def.night) {
              // 지금 시간대부터
              for (const p of [cur, ...PHASES.filter((x) => x !== cur)]) jobs.push({ k, sk: `${k}--${p}`, d: { ...sd, hour: PHASE_HOUR[p] }, sig, lazy: p !== cur });
            } else jobs.push({ k, sk: k, d: sd, sig, lazy: false });
          }
          // 지난 날짜의 디데이 그림 기록은 버린다 (APK도 지운다)
          const todayYmd = today.replace(/-/g, "");
          for (const sk of [...bakedMap.keys()]) {
            const m = /--d(\d{8})$/.exec(sk);
            if (m && m[1] < todayYmd) bakedMap.delete(sk);
          }
          const todo = jobs.filter((j) => {
            const b = bakedMap.get(j.sk);
            if (b?.sig === j.sig) return false;
            // 지금 시간대가 아닌 그림은 3시간에 한 번만 (네 벌을 기록이 바뀔 때마다 굽기엔 무거워서)
            return !(j.lazy && b && now - b.at < LAZY_PHASE_MS);
          });
          if (todo.length) {
            sceneBusy.current = true;
            try {
              const { renderSceneFrames } = await import("@/lib/sceneRaster");
              const anim = version >= 2;
              for (const j of todo) {
                try {
                  // v3 이상: 24장(200ms), v2: 32장(150ms) — 둘 다 한 바퀴 4.8초. 위젯 실제 크기에 맞춰 굽는다(v3부터 알려 줌)
                  const frames = await renderSceneFrames(j.k, j.d, !anim || j.still ? 1 : version >= 3 ? 24 : 32, px[j.k]);
                  if (!frames.length) continue;
                  // 한 그림씩 넘긴다 — 다 굽기 전에도 먼저 끝난 위젯부터 바뀌게
                  await pushScenes(anim ? { frames: { [j.sk]: frames } } : { images: { [j.sk]: frames[0] } });
                  bakedMap.set(j.sk, { sig: j.sig, at: Date.now() });
                  saveBaked(uid, bakedMap);
                } catch {
                  // 그 그림만 건너뜀
                }
              }
            } finally {
              sceneBusy.current = false;
            }
          }
        }
      }
    };
  });

  // 공부 기록이 바뀌거나 시작·정지, 디데이를 다 불러오면
  const runningId = study.running?.id ?? null;
  useEffect(() => {
    const id = setTimeout(() => latest.current(), 800);
    return () => clearTimeout(id);
  }, [study.version, runningId, dd.ready]);

  // 인강 커리·강 수가 바뀌면 (인강 탭에서 +1강 등) — 공부 기록이 아니라 study.version이 안 바뀐다
  useEffect(() => {
    let id: ReturnType<typeof setTimeout> | undefined;
    const on = () => {
      lecVer.current++;
      clearTimeout(id);
      id = setTimeout(() => latest.current(), 1500);
    };
    window.addEventListener(LECTURES_CHANGED, on);
    return () => {
      window.removeEventListener(LECTURES_CHANGED, on);
      clearTimeout(id);
    };
  }, []);

  // 앱을 벗어날 때·돌아올 때(위젯 설정에서 그림을 바꾸고 오면 새 그림을 굽는다)·5분마다
  useEffect(() => {
    let back: ReturnType<typeof setTimeout> | undefined;
    const onVis = () => {
      clearTimeout(back);
      if (document.hidden) latest.current();
      else back = setTimeout(() => latest.current(), 1200);
    };
    document.addEventListener("visibilitychange", onVis);
    const id = setInterval(() => latest.current(), 5 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      clearTimeout(back);
      clearInterval(id);
    };
  }, []);

  return null;
}
