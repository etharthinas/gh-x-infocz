import { connection } from "next/server";
import { Suspense } from "react";
import { GuideEditor } from "@/components/GuideEditor";
import { GuideEvidence } from "@/components/GuideEvidence";
import { getGuide } from "@/lib/blog/guide";
import { renderGuide } from "@/lib/blog/md";

export const metadata = { title: "작성 가이드 | 인포시즈 GEO" };

async function Guide() {
  await connection(); // 빌드 때 DB를 읽지 않는다(편집 내용이 바로 보이게, 미리보기 배포에는 DB가 없음)
  const g = await getGuide();
  return (
    <GuideEditor body={g.body_md} note={g.note} at={g.created_at}>
      <GuideEvidence key={g.id ?? 0} html={renderGuide(g.body_md)} />
    </GuideEditor>
  );
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[752px] px-4 pb-32 pt-10 md:pt-14">
      <Suspense fallback={<p className="text-ink-2">불러오는 중…</p>}><Guide /></Suspense>
    </main>
  );
}
