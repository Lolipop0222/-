import HomeDday from "@/components/HomeDday";
import HomePlanner from "@/components/HomePlanner";
import HomeReview from "@/components/HomeReview";
import HomeRecoveryNudge from "@/components/HomeRecoveryNudge";
import HomeStudy, { HomeWeek } from "@/components/HomeStudy";
import InstallHint from "@/components/InstallHint";
import TodayLabel from "@/components/TodayLabel";
import TodayMealLine from "@/components/TodayMealLine";
import { PageHeader } from "@/components/ui";

export default function HomePage() {
  return (
    <>
      <PageHeader title="대품타" sub={<TodayLabel />} />

      <div className="space-y-4 px-5">
        {/* 오늘 급식 한 줄 */}
        <TodayMealLine />

        <InstallHint dismissible />

        <HomeRecoveryNudge />

        {/* 2026-12-11 개편: 공부 시간 → 플래너 → 이번 주 통계를 위로, 워마·프린트는 내정보 「더 보기」로 */}
        <HomeStudy />

        <HomePlanner />

        <HomeWeek />

        <HomeReview />

        <HomeDday />
      </div>
    </>
  );
}
