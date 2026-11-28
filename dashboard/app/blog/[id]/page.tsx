import { Suspense } from "react";
import { BlogTopic } from "@/components/BlogTopic";

// Nav(layout)의 usePathname이 동적 세그먼트에서 prerender를 막는다. 비공개 대시보드라 블로킹 렌더 허용.
export const instant = false;

async function Topic({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BlogTopic id={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-24 pt-8 md:px-8">
      <Suspense><Topic params={params} /></Suspense>
    </main>
  );
}
