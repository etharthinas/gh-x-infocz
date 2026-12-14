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

// 응답이 많고 인포시즈 언급이 적은 질문군 상위 15개 + 대표 도메인·질의. 계산이 무거워 dash.gap(db/dashboard.sql)에 미리 만들어 둔다
export const GAPS_SQL = `select * from dash.gap order by responses * (1 - mention_rate) desc`;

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

// 현황의 구간(시장 × 단계)에서 주제를 받을 때: 그 구간의 질문군(dash.gap)을 쓰고, 상위 15개에 없으면
// 10월 측정에서 구간 하나를 질문군처럼 만든다 (인포시즈가 빠진 질문과 많이 인용된 출처). 매일 측정(panel-*)은 뺀다
export async function gapsForSegment(market: string, stage: string): Promise<Gap[]> {
  const listed = (await findGaps()).filter((g) => g.market === market && g.stage === stage);
  if (listed.length) return listed;
  const [g] = await run<Gap>(`
    select $1::text as market, $2::text as stage, ''::text as topic,
      count(distinct response_id)::int as responses, coalesce(avg(mentioned::int), 0)::float8 as mention_rate,
      coalesce((select array_agg(domain) from (select domain from dash.citation_fact
        where market = $1 and stage = $2 and batch not like 'panel-%' and coalesce(brand_role, 'none') <> 'self'
        group by 1 order by count(*) desc limit 5) d), '{}') as top_domains,
      coalesce((select array_agg(query_text) from (select qd.query_text from dash.response_fact f join dash.query_dim qd using (query_id)
        where f.market = $1 and f.stage = $2 and f.batch not like 'panel-%'
        group by 1 order by count(*) filter (where not f.mentioned) desc limit 6) q), '{}') as sample_queries
    from dash.response_fact where market = $1 and stage = $2 and batch not like 'panel-%'`, [market, stage]);
  return g && g.responses > 0 ? [g] : [];
}
