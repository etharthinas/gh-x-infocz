import { NextRequest, NextResponse } from "next/server";
import { Q, parseDate, parseFilters, run } from "@/lib/db";

// 질문별 성과: 매일 측정 질문 150개(Claude)의 기간 내 답변. 10월 측정 1,601개는 다시 돌리지 않으므로 보지 않는다. 정렬·검색은 화면에서.
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const f = parseFilters(sp.get("f"));
  delete f.query_id;
  const q = new Q();
  const where = q.where(f, q.dates(parseDate(sp.get("from")), parseDate(sp.get("to"))), { panel: true });

  // 질문별로 한 번씩만 집계해서 붙인다 (행마다 서브쿼리를 돌리면 1,600번 스캔해서 몇 분 걸린다)
  const sql = `with b as (select * from dash.response_fact ${where}),
    a as (select query_id, min(market) as market, min(stage) as stage, min(lang) as lang, min(industry) as industry,
                 count(*)::int as n, avg(mentioned::int)::float8 as visibility,
                 (avg(infocz_rank) filter (where mentioned))::float8 as rank,
                 avg(own_cited::int)::float8 as own, sum(n_cit)::int as citations
          from b group by query_id),
    e as (select query_id, jsonb_object_agg(engine, jsonb_build_array(v, n)) as engines
          from (select query_id, engine, avg(mentioned::int)::float8 v, count(*)::int n from b group by 1, 2) x group by 1),
    c as (select distinct on (b.query_id) b.query_id, m.name as top_competitor
          from b join dash.brand_mention m using (response_id) where m.role = 'competitor'
          group by b.query_id, m.name order by b.query_id, count(*) desc)
    select a.*, d.query_text, e.engines, c.top_competitor
    from a join dash.query_dim d using (query_id) left join e using (query_id) left join c using (query_id)`;

  try {
    const rows = await run(sql, q.params);
    return NextResponse.json(rows, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "query failed" }, { status: 500 });
  }
}
