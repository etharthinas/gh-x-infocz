import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BlogReplay } from "@/components/BlogReplay";
import { bsql } from "@/lib/blog/db";
import { findGaps, findSegments } from "@/lib/blog/gaps";
import { getGuide } from "@/lib/blog/guide";
import { guideItems } from "@/lib/blog/guide-items";
import type { ReplayData } from "@/lib/blog/replay";
import { DEMO_KEYWORDS, topicKeywords } from "@/lib/blog/replay-keywords";

export const metadata = { title: "작성 과정 | 인포시즈 GEO" };

const json = <T,>(x: unknown) => JSON.parse(JSON.stringify(x)) as T;

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Replay({ params, searchParams }: Props) {
  await connection();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const [topic] = await bsql`select id, spec, created_at from blog.topics where id = ${id} and spec ? 'title'`;
  if (!topic) notFound();
  // 개발 미리보기 전용: ?kwdemo=1이면 키워드 없는 주제에 예시 키워드 세트를 넣는다(화면에 링크 없음, 배포 빌드에서는 무시)
  if (process.env.NODE_ENV !== "production" && (await searchParams).kwdemo === "1" && !topicKeywords(topic.spec).length)
    topic.spec = { ...topic.spec, keywords: DEMO_KEYWORDS };
  // 함께 제안된 주제: 한 번의 제안 호출로 같은 시각(몇 초 차이)에 저장된다
  const [batch, drafts, segs, gaps, guide] = await Promise.all([
    bsql`select id, spec from blog.topics where spec ? 'title' and abs(extract(epoch from created_at - ${topic.created_at}::timestamptz)) < 120 order by id`,
    bsql`select id, channel, version, parent_id, body_md, notes, sources, trace, fixed, status, created_at, updated_at
         from blog.drafts where topic_id = ${id} order by id`,
    findSegments(),
    findGaps(),
    getGuide(),
  ]);
  const rules = guideItems(guide.body_md).filter((x) => x.id.startsWith("6."));
  return <BlogReplay data={json<ReplayData>({ topic, batch, drafts, segs, gaps, rules })} />;
}

export default function Page({ params, searchParams }: Props) {
  return (
    <main className="mx-auto max-w-[1120px] px-4 pb-32 pt-8 md:px-6">
      <Suspense fallback={<p className="text-ink-2">기록을 불러오는 중…</p>}><Replay params={params} searchParams={searchParams} /></Suspense>
    </main>
  );
}
