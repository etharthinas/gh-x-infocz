import { connection, NextResponse } from "next/server";
import { bsql } from "@/lib/blog/db";
import { library, syncSite } from "@/lib/blog/posts";

// 실제로 있는 글 목록 + 우리 초안 몇 개가 그 글을 링크하는지
export async function GET() {
  await connection();
  await library(); // 오래됐으면 사이트 RSS를 먼저 받는다
  const rows = await bsql`
    select p.url, p.title, p.summary, p.category, p.image, p.lang, p.source, p.published_at, p.synced_at, p.draft_id, d.topic_id,
           (select count(distinct x.topic_id)::int from blog.drafts x where x.body_md like '%' || p.url || '%' and x.topic_id is distinct from d.topic_id) as linked_from
    from blog.posts p left join blog.drafts d on d.id = p.draft_id
    order by p.published_at desc nulls last, p.id desc`;
  return NextResponse.json(rows);
}

export async function POST() {
  try {
    return NextResponse.json({ ok: true, n: await syncSite() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "sync failed" }, { status: 502 });
  }
}
