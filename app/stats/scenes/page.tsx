"use client";

import SceneReview from "@/components/scenes/SceneReview";
import { SubHeader } from "@/components/ui";

export default function SceneReviewPage() {
  return (
    <>
      <SubHeader title="위젯 그림 모음" back="/stats" />
      <div className="px-5 pb-8">
        <SceneReview />
      </div>
    </>
  );
}
