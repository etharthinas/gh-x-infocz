import { NextRequest, NextResponse } from "next/server";
import { Q, grainOf, parseFilters, run } from "@/lib/db";

const PAGE = 30;

// 막대를 눌렀을 때의 사례 목록. 필터(막대의 x·분할 값 포함)에 맞는 응답을, 언급·자사 인용된 것부터.
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const f = parseFilters(sp.get("f"));
  const page = Math.max(0, Number(sp.get("page")) || 0);
  const q = new Q();
  const where = q.where(f, [], { panel: sp.get("src") === "panel" });
  const grain = grainOf(Object.keys(f));

  const source = grain === "c"
    ? `(select response_id, array_agg(distinct domain order by domain) as domains from dash.citation_fact ${where} group by 1) m
       join dash.response_fact f using (response_id)`
    : `(select response_id, null::text[] as domains from dash.response_fact ${where}) m
       join dash.response_fact f using (response_id)`;

  const casesSql = `select f.response_id, f.engine, f.run_no, f.market, f.stage, f.mentioned, f.infocz_rank, f.own_cited,
         f.self_stance, f.self_sentiment, m.domains[1:4] as domains, d.query_text, count(*) over ()::int as total
    from ${source} join dash.response_detail d using (response_id)
    order by f.mentioned desc, f.own_cited desc, f.response_id desc
    limit ${PAGE} offset ${page * PAGE}`;

  try {
    const rows = await run<{ total: number }>(casesSql, q.params);
    return NextResponse.json({ rows, total: rows[0]?.total ?? 0, page, pageSize: PAGE }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "query failed" }, { status: 500 });
  }
}
