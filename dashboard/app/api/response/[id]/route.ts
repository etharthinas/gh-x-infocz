import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

// 사례 하나: 답변 원문, 언급된 회사, 인용 출처(+페이지 라벨).
export async function GET(_req: Request, ctx: RouteContext<"/api/response/[id]">) {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  try {
    const [[resp], citations, mentions] = await Promise.all([
      sql`select d.query_text, d.model, d.executed_at, d.response_text, f.*
          from dash.response_detail d join dash.response_fact f using (response_id) where d.response_id = ${id}`,
      sql`select c.position, c.url, c.title, c.domain, c.is_infocz, c.inferred, l.format, l.publisher, l.brand_role
          from dash.citation_detail c
          left join dash.citation_fact l on l.response_id = c.response_id and l.position = c.position
          where c.response_id = ${id} order by c.position`,
      sql`select name, role, rank, sentiment, stance from dash.mention_detail where response_id = ${id}
          order by rank nulls last, name`,
    ]);
    if (!resp) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ ...resp, citations, mentions });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "query failed" }, { status: 500 });
  }
}
