import "server-only";
import { run } from "@/lib/db";
import { selectKeywords, type GapTerm } from "./keywords";
import type { Gap } from "./types";

export type { Gap } from "./types";

// 질문군 전체: 시장 × 인지 단계 × 인용 페이지 주제, 응답 50건 이상.
// 매일 측정(panel-*)은 Claude 하나뿐이고 언급이 잦은 질문을 일부러 많이 뽑았으므로 뺀다
const SEGS = `
  select market, stage, topic, count(distinct response_id)::int as responses,
         (count(distinct response_id) filter (where mentioned))::float8 / count(distinct response_id) as mention_rate
  from dash.citation_fact
  where topic is not null and topic not in ('brand', 'other') and batch not like 'panel-%'
  group by 1, 2, 3 having count(distinct response_id) >= 50`;

// 인용 페이지 주제별로: 응답이 많고 인포시즈 언급이 적은 질문군 상위 15개 + 대표 도메인·질의
export const GAPS_SQL = `
with seg as (${SEGS}
  order by count(distinct response_id) * (1 - (count(distinct response_id) filter (where mentioned))::float8 / count(distinct response_id)) desc
  limit 15),
dom as (
  select market, stage, topic, domain, row_number() over (partition by market, stage, topic order by count(*) desc) rk
  from dash.citation_fact join seg using (market, stage, topic)
  where coalesce(brand_role, 'none') <> 'self' and batch not like 'panel-%' group by 1, 2, 3, 4),
qry as (
  select c.market, c.stage, c.topic, d.query_text,
         row_number() over (partition by c.market, c.stage, c.topic order by count(*) desc) rk
  from dash.citation_fact c join seg using (market, stage, topic) join dash.query_dim d using (query_id)
  where c.batch not like 'panel-%' group by 1, 2, 3, 4)
select s.*,
  (select array_agg(domain order by rk) from dom where (dom.market, dom.stage, dom.topic) = (s.market, s.stage, s.topic) and rk <= 5) as top_domains,
  (select array_agg(query_text order by rk) from qry where (qry.market, qry.stage, qry.topic) = (s.market, s.stage, s.topic) and rk <= 4) as sample_queries
from seg s order by s.responses * (1 - s.mention_rate) desc`;

export type Segment = Pick<Gap, "market" | "stage" | "topic" | "responses" | "mention_rate">;
export const findSegments = () => run<Segment>(SEGS);

type Row = GapTerm & { market: string; stage: string; topic: string };
const segKey = (g: { market: string; stage: string; topic: string }) => `${g.market}/${g.stage}/${g.topic}`;

// 질문군마다 dash.gap_term에서 키워드 후보를 붙인다. 뷰가 아직 없으면(적용 전) 키워드 없이 진행
export async function findGaps(): Promise<Gap[]> {
  const gaps = await run<Gap>(GAPS_SQL);
  let terms: Row[] = [];
  try {
    terms = await run<Row>(`select * from dash.gap_term where market || '/' || stage || '/' || topic = any($1::text[])`, [gaps.map(segKey)]);
  } catch (e) {
    console.error("dash.gap_term unavailable, proposing without keywords:", e);
  }
  return gaps.map((g) => ({ ...g, keywords: selectKeywords(terms.filter((t) => segKey(t) === segKey(g)), g) }));
}
