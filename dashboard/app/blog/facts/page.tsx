import { connection } from "next/server";
import { Suspense } from "react";
import { DocLayout } from "@/components/DocLayout";
import { docHeads } from "@/lib/doc-heads";
import { GuideEditor } from "@/components/GuideEditor";
import { getDoc } from "@/lib/blog/guide";
import { renderMd } from "@/lib/blog/md";

export const metadata = { title: "팩트 시트" };

async function Facts() {
  await connection(); // 빌드 때 DB를 읽지 않는다(편집 내용이 바로 보이게, 미리보기 배포에는 DB가 없음)
  const f = await getDoc("facts");
  return (
    <DocLayout heads={docHeads(f.body_md)}>
      <GuideEditor kind="facts" body={f.body_md} note={f.note} at={f.created_at}>
        <article className="prose-blog" dangerouslySetInnerHTML={{ __html: renderMd(f.body_md) }} />
      </GuideEditor>
    </DocLayout>
  );
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-32 pt-0 md:px-8">
      <Suspense fallback={<div className="skeleton h-[480px] rounded-lg" />}><Facts /></Suspense>
    </main>
  );
}
