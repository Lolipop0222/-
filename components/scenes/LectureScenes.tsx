"use client";

/**
 * 인강 그림 (2026-12-07, 사용자: "인강탭도 위젯으로 만들어줘").
 * 인강 탭(/lectures)의 통계를 위젯 비율(가로 448×190·정사각 200×200) 틀(StatScenes의 Frame)에 그린 것 — 통계 그림과 같은 길로
 * PNG 한 장으로 구워 위젯에 들어간다(still). 데이터는 SceneData.lec(WidgetSync가 커리·강 수·인강 기록을 읽어 넣음).
 * 커리를 아직 안 만들었거나 12 전 DB면 "인강 탭에서 커리를 등록하면" 안내.
 */

import { Frame } from "@/components/scenes/StatScenes";
import { f } from "@/components/scenes/kit";
import type { SceneData } from "@/lib/scenes";
import { courseStats, mdOf, paceText, ymdToDay, type Course, type CourseStats } from "@/lib/lectures";
import { WEEKDAYS, dayLabel, hShort, kstDayNo, weekdayOf } from "@/lib/stats";
import { SUBJECT_COLOR } from "@/lib/subjects";

type P = { d: SceneData; t?: number };

/** 그래프 자리 크기 (Frame의 area와 같게) */
const AW = 432;
const AH = 144;
const QW = 196;
const QH = 160;

const todayOf = (d: SceneData) => d.st?.today ?? d.days[d.days.length - 1]?.day ?? 0;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const counted = (sec: number | null) => (sec ?? 0) >= 1 && (sec ?? 0) <= 4 * 3600;

type Row = { c: Course; s: CourseStats; last: number };

/** 보관 안 한 커리 — 아직 듣는 중인 것(최근에 들은 순) 먼저, 완강한 것은 뒤에 */
function rows(d: SceneData): Row[] {
  const p = d.lec;
  if (!p) return [];
  const today = todayOf(d);
  const out = p.courses
    .filter((c) => !c.archived)
    .map((c) => {
      const mine = p.logs.filter((l) => l.course_id === c.id);
      const last = mine.length ? Math.max(...mine.map((l) => ymdToDay(l.day))) : kstDayNo(Date.parse(c.created_at));
      return { c, s: courseStats(c, p.logs, p.sessions, today, 28), last };
    });
  return out.sort((a, b) => Number(a.s.remaining === 0) - Number(b.s.remaining === 0) || b.last - a.last);
}

/** 정사각 그림이 보여 줄 커리 하나 — 가장 최근에 들은, 아직 듣는 중인 커리 */
const mainRow = (d: SceneData) => rows(d)[0] ?? null;

/** 날짜별 강 수 (from~to), 커리별로 */
function dailyBy(d: SceneData, from: number, to: number) {
  const p = d.lec;
  const ids = new Set((p?.courses ?? []).map((c) => c.id));
  const subj = new Map((p?.courses ?? []).map((c) => [c.id, c.subject]));
  return Array.from({ length: to - from + 1 }, (_, i) => {
    const day = from + i;
    const segs = (p?.logs ?? []).filter((l) => ids.has(l.course_id) && ymdToDay(l.day) === day).map((l) => ({ color: SUBJECT_COLOR[subj.get(l.course_id)!], count: l.count }));
    return { day, segs, total: segs.reduce((a, s) => a + s.count, 0) };
  });
}

/** 인강 기록 시간 (from~to 날짜) */
function lectureSec(d: SceneData, from: number, to: number) {
  let sec = 0;
  for (const s of d.lec?.sessions ?? []) {
    if (!s.ended_at || !counted(s.duration)) continue;
    const day = kstDayNo(Date.parse(s.started_at));
    if (day >= from && day <= to) sec += s.duration ?? 0;
  }
  return sec;
}

function Empty({ w, h, wide }: { w: number; h: number; wide: boolean }) {
  return (
    <g>
      <rect x={4} y={4} width={w - 8} height={h - 8} rx={12} fill="var(--surface-2)" opacity={0.45} stroke="var(--line)" strokeDasharray="4 4" />
      <text x={w / 2} y={h / 2 - 4} textAnchor="middle" fontSize={wide ? 12 : 11} fontWeight={700} fill="var(--text)">
        아직 등록한 커리가 없어요
      </text>
      <text x={w / 2} y={h / 2 + 13} textAnchor="middle" fontSize={wide ? 9.5 : 9} fill="var(--muted)">
        {wide ? "인강 탭에서 듣는 강좌를 등록하면 여기에 그려져요" : "인강 탭에서 강좌를 등록해요"}
      </text>
    </g>
  );
}

/** 체크무늬 깃발 (완강 지점) */
function Flag({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <path d={`M${x} ${y + 6}V${y - 7}`} stroke="var(--muted)" strokeWidth={1.2} />
      {[0, 1].map((r) =>
        [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={x + 0.6 + c * 2.8} y={y - 7 + r * 2.8} width={2.8} height={2.8} fill={(r + c) % 2 ? "var(--surface-2)" : "var(--text)"} />),
      )}
    </g>
  );
}

// ───────────────────────── 가로 ─────────────────────────

/** 완강 레이스: 커리마다 트랙 한 줄 — 동그라미 = 지금 진도, 주황 눈금 = 목표일에 맞추려면 오늘 있어야 할 곳 */
function Race({ d }: P) {
  const today = todayOf(d);
  const all = rows(d);
  const lanes = all.slice(0, 4);
  const todayN = dailyBy(d, today, today)[0].total;
  const ws = today - weekdayOf(today);
  const weekN = dailyBy(d, ws, today).reduce((a, x) => a + x.total, 0);
  const rowH = 34;
  const y0 = Math.max(2, (AH - lanes.length * rowH) / 2);
  const [x0, x1] = [6, 410];
  return (
    <Frame label="완강 레이스" wide title="완강 레이스" sub={all.length ? `오늘 ${todayN}강 · 이번 주 ${weekN}강` : "인강 커리 진도"}>
      {!lanes.length ? (
        <Empty w={AW} h={AH} wide />
      ) : (
        lanes.map(({ c, s }, i) => {
          const y = y0 + i * rowH;
          const color = SUBJECT_COLOR[c.subject];
          const pct = Math.min(100, s.pct);
          const px = x0 + ((x1 - x0) * pct) / 100;
          const s0 = ymdToDay(c.start_date);
          const tg = c.target_date ? ymdToDay(c.target_date) : null;
          const ghost = tg !== null && tg > s0 && s.remaining > 0 ? (c.base_count + (c.total - c.base_count) * Math.min(1, Math.max(0, (today - s0 + 1) / (tg - s0 + 1)))) / c.total : null;
          const right =
            s.remaining === 0
              ? "완강!"
              : `${Math.floor(pct)}% · ${s.remaining}강 남음${s.etaDay !== null ? ` · ${mdOf(s.etaDay)} 완강` : ""}`;
          return (
            <g key={c.id}>
              <circle cx={x0 + 3} cy={y + 7.5} r={3} fill={color} />
              <text x={x0 + 10} y={y + 11} fontSize={11} fontWeight={700} fill="var(--text)">
                {cut(c.title, 17)}
                {s.todayCount > 0 && (
                  <tspan dx={6} fontSize={9} fontWeight={800} fill="var(--live)">
                    오늘 +{s.todayCount}
                  </tspan>
                )}
              </text>
              <text x={AW - 6} y={y + 11} textAnchor="end" fontSize={9.5} fill={s.remaining === 0 ? "var(--accent)" : "var(--muted)"} fontWeight={s.remaining === 0 ? 800 : 500}>
                {right}
              </text>
              <rect x={x0} y={y + 19} width={x1 - x0} height={4} rx={2} fill="var(--surface-2)" />
              <rect x={x0} y={y + 19} width={f(Math.max(4, px - x0))} height={4} rx={2} fill={color} />
              {ghost !== null && <rect x={f(x0 + (x1 - x0) * ghost - 1)} y={y + 14} width={2} height={14} rx={1} fill="var(--warn)" />}
              <circle cx={f(px)} cy={y + 21} r={5.5} fill={color} stroke="var(--surface)" strokeWidth={2} />
              <Flag x={x1 + 9} y={y + 23} />
            </g>
          );
        })
      )}
    </Frame>
  );
}

/** 날짜별 인강: 최근 14일 들은 강 수 (커리 과목 색으로 쌓기) + 평균선 */
function Daily({ d }: P) {
  const today = todayOf(d);
  const days = dailyBy(d, today - 13, today);
  const sum = days.reduce((a, x) => a + x.total, 0);
  const avg = sum / days.length;
  const has = (d.lec?.courses.length ?? 0) > 0;
  const [left, right, top, bottom] = [18, AW - 4, 12, AH - 16];
  const max = Math.max(3, ...days.map((x) => x.total));
  const slot = (right - left) / days.length;
  const bw = Math.min(20, slot * 0.62);
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  return (
    <Frame label="날짜별 인강" wide title="날짜별 인강" sub={has ? `최근 14일 · ${sum}강 · 하루 평균 ${paceText(avg)}강` : "최근 14일 들은 강의 수"}>
      {!has ? (
        <Empty w={AW} h={AH} wide />
      ) : (
        <g>
          {[0, 0.5, 1].map((k) => (
            <g key={k}>
              <path d={`M${left} ${f(y(max * k))}H${right}`} stroke="var(--line)" strokeDasharray={k ? "2 3" : undefined} />
              <text x={left - 5} y={f(y(max * k) + 3)} textAnchor="end" fontSize={8} fill="var(--faint)">
                {Math.round(max * k)}
              </text>
            </g>
          ))}
          {days.map((x, i) => {
            const bx = left + slot * i + (slot - bw) / 2;
            let yy = bottom;
            const now = x.day === today;
            return (
              <g key={x.day}>
                {x.segs.map((s, k) => {
                  const h = (s.count / max) * (bottom - top);
                  yy -= h;
                  return <rect key={k} x={f(bx)} y={f(yy)} width={f(bw)} height={f(Math.max(0, h - (k ? 1 : 0)))} rx={k === x.segs.length - 1 ? 3 : 0} fill={s.color} opacity={now ? 1 : 0.82} />;
                })}
                {x.total > 0 && (
                  <text x={f(bx + bw / 2)} y={f(yy - 3)} textAnchor="middle" fontSize={8.5} fontWeight={700} fill={now ? "var(--text)" : "var(--muted)"}>
                    {x.total}
                  </text>
                )}
                <text x={f(bx + bw / 2)} y={AH - 3} textAnchor="middle" fontSize={8} fontWeight={now ? 800 : 400} fill={now ? "var(--text)" : "var(--faint)"}>
                  {now ? "오늘" : i % 2 === 1 ? WEEKDAYS[weekdayOf(x.day)] : dayLabel(x.day)}
                </text>
              </g>
            );
          })}
          {avg > 0 && <path d={`M${left} ${f(y(avg))}H${right}`} stroke="var(--accent)" strokeWidth={1.1} strokeDasharray="4 3" />}
        </g>
      )}
    </Frame>
  );
}

/** 인강 잔디: 16주, 칸 = 하루 · 진할수록 많이 들음 + 오른쪽에 연속·이번 주·합계 */
function Grass({ d }: P) {
  const today = todayOf(d);
  const has = (d.lec?.courses.length ?? 0) > 0;
  const monday = today - weekdayOf(today);
  const from = monday - 15 * 7;
  const days = dailyBy(d, from, today);
  const max = Math.max(1, ...days.map((x) => x.total));
  const [cell, gap, left, top] = [14.5, 3, 16, 2];
  let streak = 0;
  const byDay = new Map(days.map((x) => [x.day, x.total]));
  for (let x = byDay.get(today) ? today : today - 1; (byDay.get(x) ?? 0) > 0; x--) streak++;
  const week = days.filter((x) => x.day >= monday).reduce((a, x) => a + x.total, 0);
  const total = days.reduce((a, x) => a + x.total, 0);
  const active = days.filter((x) => x.total > 0).length;
  const px = left + 16 * (cell + gap) + 18;
  const stat = (y: number, label: string, value: string, big = false) => (
    <g>
      <text x={px} y={y} fontSize={8.5} fill="var(--muted)">
        {label}
      </text>
      <text x={px} y={y + (big ? 24 : 16)} fontSize={big ? 24 : 14} fontWeight={800} fill={big ? "var(--accent)" : "var(--text)"}>
        {value}
      </text>
    </g>
  );
  return (
    <Frame label="인강 잔디" wide title="인강 잔디" sub="16주 · 칸 하나 = 하루">
      {!has ? (
        <Empty w={AW} h={AH} wide />
      ) : (
        <g>
          {[0, 2, 4, 6].map((wd) => (
            <text key={wd} x={0} y={f(top + wd * (cell + gap) + cell - 3)} fontSize={8} fill="var(--faint)">
              {WEEKDAYS[wd]}
            </text>
          ))}
          {days.map((x) => {
            const col = Math.floor((x.day - from) / 7);
            const row = weekdayOf(x.day);
            return (
              <rect
                key={x.day}
                x={f(left + col * (cell + gap))}
                y={f(top + row * (cell + gap))}
                width={cell}
                height={cell}
                rx={3}
                fill={x.total ? "var(--brand-gold)" : "var(--surface-2)"}
                opacity={x.total ? 0.3 + 0.7 * (x.total / max) : 1}
                stroke={x.day === today ? "var(--text)" : "none"}
                strokeWidth={1.2}
              />
            );
          })}
          {[0, 8, 15].map((c) => (
            <text key={c} x={f(left + c * (cell + gap))} y={AH - 1} fontSize={8} fill="var(--faint)">
              {dayLabel(from + c * 7)}
            </text>
          ))}
          {stat(10, "연속으로 들은 날", `${streak}일`, true)}
          {stat(62, "이번 주", `${week}강`)}
          {stat(100, "16주 동안", `${total}강 · ${active}일`)}
        </g>
      )}
    </Frame>
  );
}

/** 순공 vs 인강: 주마다 위로 순공 시간(--study 하늘색), 아래로 인강 시간(금색) (8주) */
function Balance({ d }: P) {
  const today = todayOf(d);
  const monday = today - weekdayOf(today);
  const weeks = Array.from({ length: 8 }, (_, i) => monday - (7 - i) * 7);
  const study = weeks.map((w) => (d.st?.recs ?? []).filter((r) => r.day >= w && r.day < w + 7 && r.day <= today).reduce((a, r) => a + r.sec, 0));
  const lec = weeks.map((w) => lectureSec(d, w, Math.min(today, w + 6)));
  const [left, right, top, bottom] = [40, AW - 4, 4, AH - 12];
  const mid = (top + bottom) / 2;
  const max = Math.max(3600, ...study, ...lec);
  const slot = (right - left) / weeks.length;
  const bw = Math.min(28, slot * 0.56);
  const h = (v: number) => (v / max) * (mid - top - 10);
  const hr = (s: number) => (s >= 36000 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 360) / 10}h`);
  const sumS = study[7];
  const sumL = lec[7];
  const ratio = sumS + sumL > 0 ? Math.round((sumL / (sumS + sumL)) * 100) : 0;
  return (
    <Frame label="순공 vs 인강" wide title="순공 vs 인강" sub={sumS + sumL > 0 ? `이번 주 인강 비율 ${ratio}%` : "8주 · 주별 순공과 인강 시간"}>
      <path d={`M${left - 4} ${mid}H${right}`} stroke="var(--line)" />
      <text x={0} y={mid - 8} fontSize={9} fontWeight={800} fill="var(--study)">
        ▲ 순공
      </text>
      <text x={0} y={mid + 15} fontSize={9} fontWeight={800} fill="var(--brand-gold)">
        ▼ 인강
      </text>
      {weeks.map((w, i) => {
        const x = left + slot * i + (slot - bw) / 2;
        const last = i === weeks.length - 1;
        return (
          <g key={w}>
            <rect x={f(x)} y={f(mid - 1 - h(study[i]))} width={f(bw)} height={f(h(study[i]))} rx={3} fill="var(--study)" opacity={last ? 1 : 0.6} />
            <rect x={f(x)} y={mid + 1} width={f(bw)} height={f(h(lec[i]))} rx={3} fill="var(--brand-gold)" opacity={last ? 1 : 0.6} />
            {study[i] > 0 && (
              <text x={f(x + bw / 2)} y={f(mid - 4 - h(study[i]))} textAnchor="middle" fontSize={8} fill="var(--muted)">
                {hr(study[i])}
              </text>
            )}
            {lec[i] > 0 && (
              <text x={f(x + bw / 2)} y={f(mid + 10 + h(lec[i]))} textAnchor="middle" fontSize={8} fill="var(--muted)">
                {hr(lec[i])}
              </text>
            )}
            <text x={f(x + bw / 2)} y={AH} textAnchor="middle" fontSize={8} fontWeight={last ? 800 : 400} fill={last ? "var(--text)" : "var(--faint)"}>
              {last ? "이번 주" : dayLabel(w)}
            </text>
          </g>
        );
      })}
    </Frame>
  );
}

// ───────────────────────── 정사각 ─────────────────────────

/** 커리 진도: 가장 최근에 들은 커리 하나 — 진도 고리 + 남은 강·예상 완강일 */
function Ring({ d }: P) {
  const m = mainRow(d);
  const R = 46;
  const C = 2 * Math.PI * R;
  const [cx, cy] = [QW / 2, 60];
  if (!m)
    return (
      <Frame label="커리 진도" wide={false} title="커리 진도" sub="가장 최근에 들은 커리">
        <Empty w={QW} h={QH} wide={false} />
      </Frame>
    );
  const { c, s } = m;
  const color = SUBJECT_COLOR[c.subject];
  const pct = Math.min(100, s.pct);
  const line2 =
    s.remaining === 0
      ? "완강했어요!"
      : s.etaDay !== null
        ? `${s.remaining}강 남음 · ${mdOf(s.etaDay)} 완강`
        : `${s.remaining}강 남음`;
  const slack = s.slack === null || s.remaining === 0 ? null : s.slack >= 0 ? `목표보다 ${s.slack}일 여유` : `목표보다 ${-s.slack}일 늦어요`;
  return (
    <Frame label="커리 진도" wide={false} title="커리 진도" sub={s.todayCount > 0 ? `오늘 ${s.todayCount}강 들었어요` : `하루 평균 ${paceText(s.pace)}강`}>
      <circle cx={cx} cy={cy} r={R} fill="none" stroke="var(--surface-2)" strokeWidth={11} />
      <circle
        cx={cx}
        cy={cy}
        r={R}
        fill="none"
        stroke={color}
        strokeWidth={11}
        strokeLinecap="round"
        strokeDasharray={`${f((C * pct) / 100)} ${f(C)}`}
        transform={`rotate(-90 ${cx} ${cy})`}
      />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize={24} fontWeight={800} fill="var(--text)">
        {Math.floor(pct)}%
      </text>
      <text x={cx} y={cy + 19} textAnchor="middle" fontSize={9} fill="var(--muted)">
        {s.done}/{c.total}강
      </text>
      <text x={cx} y={128} textAnchor="middle" fontSize={11.5} fontWeight={800} fill="var(--text)">
        {cut(c.title, 15)}
      </text>
      <text x={cx} y={143} textAnchor="middle" fontSize={9} fill={s.remaining === 0 ? "var(--accent)" : "var(--muted)"}>
        {line2}
      </text>
      {slack && (
        <text x={cx} y={156} textAnchor="middle" fontSize={8.5} fontWeight={700} fill={s.slack! >= 0 ? "var(--live)" : "var(--warn)"}>
          {slack}
        </text>
      )}
    </Frame>
  );
}

/** 오늘의 인강: 오늘 들은 강 수 크게 + 인강 시간 + 최근 7일 작은 막대 */
function Today({ d }: P) {
  const today = todayOf(d);
  const has = (d.lec?.courses.length ?? 0) > 0;
  const days = dailyBy(d, today - 6, today);
  const n = days[6].total;
  const sec = lectureSec(d, today, today);
  const week = dailyBy(d, today - weekdayOf(today), today).reduce((a, x) => a + x.total, 0);
  const max = Math.max(3, ...days.map((x) => x.total));
  const [left, bottom, bh] = [14, 150, 46];
  const slot = (QW - 2 * left) / 7;
  const bw = slot * 0.56;
  return (
    <Frame label="오늘의 인강" wide={false} title="오늘의 인강" sub={has ? `이번 주 ${week}강` : "오늘 들은 강의"}>
      {!has ? (
        <Empty w={QW} h={QH} wide={false} />
      ) : (
        <g>
          <text x={QW / 2} y={46} textAnchor="middle" fill="var(--text)">
            <tspan fontSize={40} fontWeight={800} fill={n ? "var(--brand-gold)" : "var(--faint)"}>
              {n}
            </tspan>
            <tspan fontSize={16} fontWeight={700} dx={3}>
              강
            </tspan>
          </text>
          <text x={QW / 2} y={66} textAnchor="middle" fontSize={9.5} fill="var(--muted)">
            {sec > 0 ? `들은 시간 ${hShort(sec)}` : n ? "오늘 들었어요" : "아직 안 들었어요"}
          </text>
          {days.map((x, i) => {
            const now = i === 6;
            const h = x.total ? Math.max(4, (x.total / max) * bh) : 2;
            const bx = left + slot * i + (slot - bw) / 2;
            return (
              <g key={x.day}>
                <rect x={f(bx)} y={f(bottom - 12 - h)} width={f(bw)} height={f(h)} rx={3} fill={x.total ? "var(--brand-gold)" : "var(--surface-2)"} opacity={now ? 1 : 0.6} />
                {x.total > 0 && (
                  <text x={f(bx + bw / 2)} y={f(bottom - 15 - h)} textAnchor="middle" fontSize={8} fill="var(--muted)">
                    {x.total}
                  </text>
                )}
                <text x={f(bx + bw / 2)} y={bottom} textAnchor="middle" fontSize={8} fontWeight={now ? 800 : 400} fill={now ? "var(--text)" : "var(--faint)"}>
                  {now ? "오늘" : WEEKDAYS[weekdayOf(x.day)]}
                </text>
              </g>
            );
          })}
        </g>
      )}
    </Frame>
  );
}

/** 진도 모자이크: 칸 하나 = 1강. 들은 칸은 과목 색(오늘 들은 칸은 밝게), 등록 전에 들은 칸은 옅게, 다음에 들을 칸은 테두리 */
function Mosaic({ d }: P) {
  const today = todayOf(d);
  const m = mainRow(d);
  if (!m)
    return (
      <Frame label="진도 모자이크" wide={false} title="진도 모자이크" sub="칸 하나 = 1강">
        <Empty w={QW} h={QH} wide={false} />
      </Frame>
    );
  const { c, s } = m;
  const color = SUBJECT_COLOR[c.subject];
  // 칸마다 들은 날 (base = -1, 아직 = null)
  const mine = (d.lec?.logs ?? []).filter((l) => l.course_id === c.id).sort((a, b) => a.day.localeCompare(b.day));
  const cells: (number | null)[] = Array.from({ length: Math.min(c.total, c.base_count) }, () => -1);
  for (const l of mine) for (let i = 0; i < l.count && cells.length < c.total; i++) cells.push(ymdToDay(l.day));
  while (cells.length < c.total) cells.push(null);
  const [top, gh] = [18, QH - 22];
  const n = cells.length;
  let cols = Math.ceil(Math.sqrt((n * QW) / gh));
  let rowsN = Math.ceil(n / cols);
  while (rowsN * (QW / cols) > gh && cols < n) rowsN = Math.ceil(n / ++cols);
  const step = Math.min(QW / cols, gh / rowsN);
  const gap = Math.max(1, step * 0.16);
  const ox = (QW - cols * step) / 2;
  const next = cells.indexOf(null);
  return (
    <Frame label="진도 모자이크" wide={false} title="진도 모자이크" sub={cut(c.title, 18)}>
      <text x={QW / 2} y={11} textAnchor="middle" fontSize={9.5} fill="var(--muted)">
        <tspan fontWeight={800} fill="var(--text)">
          {s.done}
        </tspan>
        /{c.total}강 · {Math.floor(s.pct)}%{s.todayCount > 0 ? ` · 오늘 +${s.todayCount}` : ""}
      </text>
      {cells.map((v, i) => {
        const x = ox + (i % cols) * step;
        const y = top + Math.floor(i / cols) * step;
        const now = v === today;
        return (
          <rect
            key={i}
            x={f(x + gap / 2)}
            y={f(y + gap / 2)}
            width={f(step - gap)}
            height={f(step - gap)}
            rx={f(Math.min(3, step * 0.2))}
            fill={v === null ? "var(--surface-2)" : color}
            opacity={v === -1 ? 0.35 : v === null ? 1 : now ? 1 : 0.78}
            stroke={now ? "var(--text)" : i === next ? "var(--accent)" : "none"}
            strokeWidth={now || i === next ? 1.2 : 0}
          />
        );
      })}
    </Frame>
  );
}

export const LECTURE_SCENES = [
  { key: "lec-race", title: "완강 레이스", note: "듣는 커리마다 진도·남은 강·예상 완강일, 목표 페이스 눈금", wide: true, C: Race },
  { key: "lec-daily", title: "날짜별 인강", note: "최근 14일 들은 강 수 (커리 과목 색으로 쌓기)와 평균선", wide: true, C: Daily },
  { key: "lec-grass", title: "인강 잔디", note: "16주 동안 인강을 들은 날, 연속·이번 주·합계", wide: true, C: Grass },
  { key: "lec-balance", title: "순공 vs 인강", note: "8주, 주마다 위로 순공 시간 · 아래로 인강 시간", wide: true, C: Balance },
  { key: "lec-ring", title: "커리 진도", note: "가장 최근에 들은 커리의 진도 고리와 예상 완강일", wide: false, C: Ring },
  { key: "lec-today", title: "오늘의 인강", note: "오늘 들은 강 수와 시간, 최근 7일", wide: false, C: Today },
  { key: "lec-mosaic", title: "진도 모자이크", note: "칸 하나 = 1강, 가장 최근에 들은 커리", wide: false, C: Mosaic },
].map((s) => ({ ...s, path: "/lectures", mood: "lectures" as const, still: true }));
