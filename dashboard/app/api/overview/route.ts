import { cacheLife } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { Q, parseDate, parseFilters, sql } from "@/lib/db";
import { PANEL_WEIGHT } from "@/lib/panel";

// 개요 화면: KPI(이전 기간 대비), 엔진별·브랜드별 가시성 시계열, 경쟁사 순위, 많이 인용된 도메인.
// 시계열은 되풀이 측정인 매일 측정(panel-*)만 그린다. 10월 기준 측정은 한 번 돈 것이라 날짜 축에 올리지 않는다.
// 매일 측정은 층별로 뽑은 150개 질문이라, 층 가중치로 전체 질문 기준 비율로 환산한다.
// 가시성 = 그 브랜드가 나온 답변의 비율. 점유율(SOV) = 인포시즈·경쟁사 언급 전체에서 그 브랜드가 차지하는 비율.
const CACHE = { "Cache-Control": "private, max-age=300" };
const TOP_BRANDS = 6;
const WEIGHTS = `w(query_id, w) as (values ${Object.entries(PANEL_WEIGHT).map(([id, w]) => `(${Number(id)}, ${Number(w)}::float8)`).join(", ")})`;

function kpiSql(where: string) {
  return `with b as (select response_id, mentioned, own_cited, infocz_rank from dash.response_fact ${where}),
    m as (select role, count(*)::int k from dash.brand_mention where response_id in (select response_id from b) group by 1)
    select (select count(*)::int from b) as responses,
           (select avg(mentioned::int)::float8 from b) as visibility,
           (select avg(own_cited::int)::float8 from b) as own,
           (select avg(infocz_rank)::float8 from b where mentioned) as rank,
           (select coalesce(sum(k) filter (where role = 'self'), 0)::float8 / nullif(sum(k), 0) from m) as sov`;
}

const all = (text: string, params: unknown[] = []) => sql.unsafe(text, params as never[]) as unknown as Promise<Record<string, unknown>[]>;

// 화면 하나 분량을 통째로 캐시한다 (쿼리마다 따로 캐시하면 동시 호출이 커넥션 풀(3)을 넘어 멈췄다)
async function compute(fRaw: string | null, from: string | null, to: string | null, g: "week" | "day") {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  const f = parseFilters(fRaw);

  const q = new Q();
  const where = q.where(f, q.dates(from, to));
  const P = q.params;

  // 이전 기간: 같은 길이만큼 앞 (기간을 고른 경우만)
  let prev: Promise<Record<string, unknown>[]> | null = null;
  if (from && to) {
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
    const pTo = new Date(Date.parse(from) - 864e5).toISOString().slice(0, 10);
    const pFrom = new Date(Date.parse(from) - days * 864e5).toISOString().slice(0, 10);
    const pq = new Q();
    prev = all(kpiSql(pq.where(f, pq.dates(pFrom, pTo))), pq.params);
  }

  const bucket = `date_trunc('${g}', executed_at)::date::text`;
  const tq = new Q();
  const tWhere = tq.where(f, tq.dates(from, to), { panel: true });
  const TP = tq.params;
  const seriesSql = `with ${WEIGHTS}
    select ${bucket} as d, engine, sum(w.w * mentioned::int) / sum(w.w) as v, count(*)::int as n
    from dash.response_fact join w using (query_id) ${tWhere} group by 1, 2 order by 1`;

  const brandSql = `with ${WEIGHTS},
    b as (select response_id, ${bucket} as d, w.w from dash.response_fact join w using (query_id) ${tWhere}),
    tot as (select d, sum(w) as sw, count(*)::int n from b group by 1),
    top as (select name from dash.brand_mention where response_id in (select response_id from b)
            group by name, role order by (role = 'self') desc, count(*) desc limit ${TOP_BRANDS + 1}),
    m as (select distinct response_id, name from dash.brand_mention where name in (select name from top))
    select b.d, m.name, sum(b.w) / tot.sw as v, tot.n
    from b join m using (response_id) join tot using (d) group by b.d, m.name, tot.sw, tot.n order by 1`;

  // 상위 15개 + 인포시즈(순위 밖이어도 항상, 실제 순위와 함께)
  const compSql = `with b as (select response_id from dash.response_fact ${where}),
    m as (select * from dash.brand_mention where response_id in (select response_id from b)),
    x as (select name, role, count(distinct response_id)::int as k,
                 count(distinct response_id)::float8 / nullif((select count(*) from b), 0) as visibility,
                 count(*)::float8 / nullif((select count(*) from m), 0) as sov,
                 avg(rank)::float8 as rank,
                 avg((sentiment = 'positive')::int)::float8 as positive,
                 row_number() over (order by count(distinct response_id) desc)::int as pos
          from m group by name, role)
    select * from x where pos <= 15 or role = 'self' order by pos`;

  const domainSql = `select domain, count(*)::int as k, bool_or(is_infocz) as own,
           count(*)::float8 / sum(count(*)) over () as share
    from dash.citation_fact ${where} group by domain order by k desc limit 12`;

  // 풀(3)을 넘지 않게 두 번에 나눠 돌린다
  const [[kpi], prevRows, series] = await Promise.all([all(kpiSql(where), P), prev ?? Promise.resolve(null), all(seriesSql, TP)]);
  const [brands, competitors, domains] = await Promise.all([all(brandSql, TP), all(compSql, P), all(domainSql, P)]);
  const [meta] = await all("select min(executed_at)::date::text as first, max(executed_at)::date::text as last from dash.response_fact");
  return JSON.parse(JSON.stringify({ kpi, prev: prevRows?.[0] ?? null, series, brands, competitors, domains, range: meta, g }));
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  try {
    const data = await compute(sp.get("f"), parseDate(sp.get("from")), parseDate(sp.get("to")), sp.get("g") === "day" ? "day" : "week");
    return NextResponse.json(data, { headers: CACHE });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "query failed" }, { status: 500 });
  }
}
