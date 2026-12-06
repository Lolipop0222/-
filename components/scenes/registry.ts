import type { ComponentType } from "react";
import type { SceneData } from "@/lib/scenes";
import { SCENES } from "@/components/scenes/Scenes";
import { CANDIDATES } from "@/components/scenes/Candidates";

/** 위젯·통계 화면이 고를 수 있는 모든 밤 풍경 (정식 + 후보). key는 안드로이드 위젯 설정에서도 그대로 쓴다 */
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
};

export const ALL_SCENES: SceneDef[] = [...SCENES, ...CANDIDATES.map((c) => ({ ...c, candidate: true }))];
export const sceneByKey = (key: string) => ALL_SCENES.find((s) => s.key === key);
