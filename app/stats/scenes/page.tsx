"use client";

import SceneReview from "@/components/scenes/SceneReview";
import { SubHeader } from "@/components/ui";

export default function SceneReviewPage() {
  return (
    <>
      <SubHeader title="새 풍경 후보" back="/stats" />
      <div className="px-5 pb-8">
        <SceneReview />
      </div>
    </>
  );
}
