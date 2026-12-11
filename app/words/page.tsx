import { SubHeader } from "@/components/ui";
import WordsHub from "@/components/words/WordsHub";

export default function WordsPage() {
  return (
    <>
      <SubHeader title="워마" back="/me" />
      <div className="px-5 pb-6">
        <p className="mb-3 text-[13px] text-muted">워드마스터 수능 2000 · 외우고 복습하기</p>
        <WordsHub />
      </div>
    </>
  );
}
