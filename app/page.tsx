import HomeDday from "@/components/HomeDday";
import HomePlanner from "@/components/HomePlanner";
import HomePrints from "@/components/HomePrints";
import HomeReview from "@/components/HomeReview";
import HomeRecoveryNudge from "@/components/HomeRecoveryNudge";
import HomeStudy from "@/components/HomeStudy";
import HomeWords from "@/components/HomeWords";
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

        <HomeDday />

        <InstallHint dismissible />

        <HomeRecoveryNudge />

        <HomeStudy />

        <HomePlanner />

        <HomeReview />

        <HomePrints />

        <HomeWords />
      </div>
    </>
  );
}
