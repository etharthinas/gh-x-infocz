import { NextRequest, NextResponse } from "next/server";
import { bsql } from "@/lib/blog/db";
import { impactOf } from "@/lib/blog/impact";

// 발행한 초안의 성과 (발행 주소가 없으면 404)
export async function GET(_: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const [d] = await bsql<{ url: string | null; at: string | null; market: string; stage: string }[]>`
    select d.published_url as url, d.published_at::text as at, t.spec->>'market' as market, t.spec->>'stage' as stage
    from blog.drafts d join blog.topics t on t.id = d.topic_id where d.id = ${id}`;
  if (!d?.url || !d.at) return NextResponse.json({ error: "not published" }, { status: 404 });
  try {
    return NextResponse.json(await impactOf(d.url, d.at, d.market, d.stage));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "성과를 불러오지 못했어요" }, { status: 500 });
  }
}
