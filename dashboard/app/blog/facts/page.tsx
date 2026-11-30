import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { GuideEditor } from "@/components/GuideEditor";
import { getDoc } from "@/lib/blog/guide";
import { renderMd } from "@/lib/blog/md";

export const metadata = { title: "팩트 시트 | 인포시즈 GEO" };

async function Facts() {
  await connection(); // 빌드 때 DB를 읽지 않는다(편집 내용이 바로 보이게, 미리보기 배포에는 DB가 없음)
  const f = await getDoc("facts");
  return (
    <GuideEditor kind="facts" body={f.body_md} note={f.note} at={f.created_at}>
      <article className="prose-blog" dangerouslySetInnerHTML={{ __html: renderMd(f.body_md) }} />
    </GuideEditor>
  );
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[752px] px-4 pb-32 pt-10 md:pt-14">
      <p className="mb-6 text-[14px] text-ink-2">
        글에 쓰는 인포시즈 수치·고객·제품 사실은 여기 있는 것만 씁니다. 없는 내용은 본문에 [확인 필요]로 표시됩니다. 저장하면 다음 초안부터 반영됩니다. <Link href="/blog/guide" className="text-accent underline underline-offset-2">작성 가이드</Link>
      </p>
      <Suspense fallback={<p className="text-ink-2">불러오는 중…</p>}><Facts /></Suspense>
    </main>
  );
}
