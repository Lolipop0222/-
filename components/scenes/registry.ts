import type { ComponentType } from "react";
import type { SceneData } from "@/lib/scenes";
import { SCENES } from "@/components/scenes/Scenes";
import { CANDIDATES, type Mood } from "@/components/scenes/Candidates";
import { DAWN_SCENES } from "@/components/scenes/BrightDawn";
import { DAY_SCENES } from "@/components/scenes/BrightDay";
import { DUSK_SCENES } from "@/components/scenes/BrightDusk";

/** 위젯·통계 화면이 고를 수 있는 모든 풍경 (정식 + 후보). key는 안드로이드 위젯 설정에서도 그대로 쓴다 */
export type SceneDef = {
  key: string;
  title: string;
  note: string;
  /** true = 가로 4×2(400×190), false = 정사각 2×2(200×200) */
  wide: boolean;
  /** 위젯을 누르면 열 화면 */
  path: string;
  C: ComponentType<{ d: SceneData; t?: number }>;
  /** 사용자 검토 중인 후보 (2026-12-06) */
  candidate?: boolean;
  /** 그림의 시간대 — 검토 화면에서 묶어 보여 준다 (night = 지금 시각 따라 하늘이 바뀌는 밤 풍경) */
  mood?: Mood;
};

/** 검토 중인 후보 전체 (밤 후보 + 새벽·낮·노을 20장) */
export const CANDIDATE_SCENES: SceneDef[] = [...CANDIDATES, ...DAWN_SCENES, ...DAY_SCENES, ...DUSK_SCENES].map((c) => ({ ...c, candidate: true }));
export const ALL_SCENES: SceneDef[] = [...SCENES, ...CANDIDATE_SCENES];
export const sceneByKey = (key: string) => ALL_SCENES.find((s) => s.key === key);
export const MOODS: { mood: Mood; label: string; sub: string }[] = [
  { mood: "dawn", label: "새벽", sub: "보랏빛 하늘이 복숭아색으로 밝아오는 시간" },
  { mood: "day", label: "낮", sub: "파란 하늘, 맑고 산뜻한 풍경" },
  { mood: "dusk", label: "노을", sub: "주홍·금빛으로 물드는 저녁" },
  { mood: "night", label: "밤", sub: "지금 시각에 따라 하늘이 바뀌는 밤 풍경" },
];
