import { connection } from "next/server";
import { Suspense } from "react";
import { DocLayout } from "@/components/DocLayout";
import { docHeads } from "@/lib/doc-heads";
import { GuideEditor } from "@/components/GuideEditor";
import { GuideEvidence } from "@/components/GuideEvidence";
import { getGuide } from "@/lib/blog/guide";
import { renderGuide } from "@/lib/blog/md";

export const metadata = { title: "작성 가이드" };

async function Guide() {
  await connection(); // 빌드 때 DB를 읽지 않는다(편집 내용이 바로 보이게, 미리보기 배포에는 DB가 없음)
  const g = await getGuide();
  return (
    <DocLayout heads={docHeads(g.body_md)}>
      <GuideEditor body={g.body_md} note={g.note} at={g.created_at}>
        <GuideEvidence key={g.id ?? 0} html={renderGuide(g.body_md)} />
      </GuideEditor>
    </DocLayout>
  );
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-32 pt-0 md:px-8">
      <Suspense fallback={<div className="skeleton h-[480px] rounded-lg" />}><Guide /></Suspense>
    </main>
  );
}
