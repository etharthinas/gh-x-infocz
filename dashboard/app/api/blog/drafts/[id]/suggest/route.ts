import { NextRequest, NextResponse } from "next/server";
import { bsql } from "@/lib/blog/db";
import { suggestLinks } from "@/lib/blog/posts";
import { deriveLang, type Channel } from "@/lib/blog/types";

const bad = (m: string, status = 400) => NextResponse.json({ error: m }, { status });

// 편집기에서 선택한 문장(+앞뒤 문단) → 링크할 만한 글 후보 (벡터 검색, LLM 호출 없음)
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return bad("bad id");
  const q = String((await req.json().catch(() => ({})))?.q ?? "").trim().slice(0, 4000);
  if (!q) return bad("q required");
  if (!process.env.VOYAGE_API_KEY) return bad("VOYAGE_API_KEY가 없어 추천을 쓸 수 없습니다", 503);
  const [d] = await bsql<{ topic_id: number; channel: Channel; parent_channel: Channel | null }[]>`
    select d.topic_id, d.channel, p.channel as parent_channel from blog.drafts d left join blog.drafts p on p.id = d.parent_id where d.id = ${id}`;
  if (!d) return bad("not found", 404);
  try {
    return NextResponse.json(await suggestLinks(q, { lang: deriveLang(d.channel, d.parent_channel ?? d.channel), excludeTopic: d.topic_id }));
  } catch (e) {
    console.error("suggest failed:", e);
    // 결제 수단이 없는 Voyage 계정은 분당 3회까지만 된다
    if (String(e).includes("voyage 429")) return bad("추천 요청이 잠시 몰렸습니다. 1분쯤 뒤에 다시 해 주세요", 429);
    return bad("추천을 불러오지 못했습니다", 502);
  }
}
