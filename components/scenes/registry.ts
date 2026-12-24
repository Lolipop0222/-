import type { ComponentType } from "react";
import type { SceneData } from "@/lib/scenes";
import { SCENES } from "@/components/scenes/Scenes";
import { MORE_SCENES, type Mood } from "@/components/scenes/MoreScenes";
import { DAWN_SCENES } from "@/components/scenes/BrightDawn";
import { DAY_SCENES } from "@/components/scenes/BrightDay";
import { DUSK_SCENES } from "@/components/scenes/BrightDusk";
import { STAT_SCENES } from "@/components/scenes/StatScenes";
import { LECTURE_SCENES } from "@/components/scenes/LectureScenes";
import { DDAY_SCENES } from "@/components/scenes/DdayScenes";

/** 위젯·통계 화면이 고를 수 있는 모든 풍경. key는 안드로이드 위젯 설정에서도 그대로 쓴다 (바꾸면 놓아 둔 위젯이 기본 그림으로 돌아감) */
export type SceneDef = {
  key: string;
  title: string;
  note: string;
  /** true = 가로 4×2(400×190), false = 정사각 2×2(200×200) */
  wide: boolean;
  /** 위젯을 누르면 열 화면 */
  path: string;
  C: ComponentType<{ d: SceneData; t?: number }>;
  /** 그림의 시간대 — 풍경 모음 화면에서 묶어 보여 준다 (night = 지금 시각 따라 하늘이 바뀌는 밤 풍경) */
  mood: Mood;
  /** 움직임 없는 그림(통계) — 위젯에는 선명한 한 장만 굽고, 앱 안에서도 다시 그리지 않는다 */
  still?: boolean;
  /** 늘 밤인 그림(오로라·스노우볼) — 시간대 색을 바꾸지 않고, 위젯도 한 벌만 굽는다 */
  night?: boolean;
  /** 날짜가 바뀌면 그림이 달라짐(디데이) — 위젯은 앞으로 2주치를 날짜별로 구워 두고 APK가 오늘 것을 고른다 */
  dated?: boolean;
};

/** 통계 「오늘의 풍경」에 바로 보이는 처음 5장 외의 풍경 (2026-12-06 후보 중 사용자가 고른 것) */
export const MORE: SceneDef[] = [...MORE_SCENES, ...DAWN_SCENES, ...DAY_SCENES, ...DUSK_SCENES, ...STAT_SCENES, ...LECTURE_SCENES, ...DDAY_SCENES];
export const ALL_SCENES: SceneDef[] = [...SCENES.map((s) => ({ ...s, mood: "night" as const })), ...MORE];
export const sceneByKey = (key: string) => ALL_SCENES.find((s) => s.key === key);
export const MOODS: { mood: Mood; label: string; sub: string }[] = [
  { mood: "dawn", label: "새벽", sub: "보랏빛 하늘이 복숭아색으로 밝아오는 시간" },
  { mood: "day", label: "낮", sub: "파란 하늘, 맑고 산뜻한 풍경" },
  { mood: "dusk", label: "노을", sub: "주홍·금빛으로 물드는 저녁" },
  { mood: "night", label: "밤", sub: "지금 시각에 따라 하늘이 바뀌는 밤 풍경" },
  { mood: "stats", label: "통계", sub: "공부 통계 그래프를 위젯 크기로 — 모든 테마에서 같은 밤색" },
  { mood: "lectures", label: "인강", sub: "인강 탭 통계 — 커리 진도·들은 강 수·순공과 인강" },
  { mood: "dday", label: "디데이", sub: "다가오는 디데이까지 흐르는 시간 — 모래시계·행성 공전 (우주라 늘 밤)" },
];
