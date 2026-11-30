import { Suspense } from "react";
import { GuideEditor } from "@/components/GuideEditor";
import { getGuide } from "@/lib/blog/guide";
import { renderMd } from "@/lib/blog/md";

export const metadata = { title: "작성 가이드 | 인포시즈 GEO" };

async function Guide() {
  const g = await getGuide();
  return (
    <GuideEditor body={g.body_md} note={g.note} at={g.created_at}>
      <article className="prose-blog" dangerouslySetInnerHTML={{ __html: renderMd(g.body_md) }} />
    </GuideEditor>
  );
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[860px] px-4 pb-32 pt-10 md:px-8">
      <Suspense fallback={<p className="text-ink-2">불러오는 중…</p>}><Guide /></Suspense>
    </main>
  );
}
