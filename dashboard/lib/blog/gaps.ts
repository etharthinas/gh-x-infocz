import "server-only";
import { run } from "@/lib/db";
import { selectKeywords, type GapTerm } from "./keywords";
import type { Gap } from "./types";

export type { Gap } from "./types";

// 주제 제안의 근거는 매일 측정(2026-12-16, Jay): 다 모은 최근 7일, Claude, 패널 가중치로 환산한 언급률.
// 질문군 = 시장 × 인지 단계 × 인용 페이지 주제. 답변 14개(질문 2개 × 7일) 이상, 질문 2개 이상만 (db/dashboard.sql dash.gap_daily).
// responses·missed는 실제 답변 수, mention_rate는 1,601개 전체 질문 기준 가중 언급률. 놓친 답변이 많은 순.
export const GAPS_SQL = `select * from dash.gap_daily order by missed desc, responses desc`;
// 전체에서 주제 5개를 받을 때 모델에 넘기는 질문군 수
const TOP = 15;

export type Segment = Pick<Gap, "market" | "stage" | "topic" | "responses" | "mention_rate">;
export const findSegments = () => run<Segment>(`select market, stage, topic, responses, mention_rate from dash.gap_daily`);

type Row = GapTerm & { market: string; stage: string; topic: string };
const segKey = (g: { market: string; stage: string; topic: string }) => `${g.market}/${g.stage}/${g.topic}`;

// 질문군마다 dash.gap_term_daily(이 7일 답변의 팬아웃 검색어)에서 키워드 후보를 붙인다. 표가 없으면 키워드 없이 진행
async function withKeywords(gaps: Gap[]): Promise<Gap[]> {
  let terms: Row[] = [];
  if (gaps.length) {
    try {
      terms = await run<Row>(`select * from dash.gap_term_daily where market || '/' || stage || '/' || topic = any($1::text[])`, [gaps.map(segKey)]);
    } catch (e) {
      console.error("dash.gap_term_daily unavailable, proposing without keywords:", e);
    }
  }
  return gaps.map((g) => ({ ...g, keywords: selectKeywords(terms.filter((t) => segKey(t) === segKey(g)), g) }));
}

// 모든 질문군 (기회 찾기 화면, 질문군 하나에서 주제 받기)
export const allGaps = () => run<Gap>(GAPS_SQL);

// 전체에서 주제 받기: 놓친 답변이 많은 질문군 상위 15개
export async function findGaps(): Promise<Gap[]> {
  return withKeywords((await allGaps()).slice(0, TOP));
}

// 질문군 하나 (기회 찾기의 행에서 주제 받기)
export async function gapByKey(key: { market: string; stage: string; topic: string }): Promise<Gap[]> {
  return withKeywords((await allGaps()).filter((g) => segKey(g) === segKey(key)));
}

// 현황의 구간(시장 × 단계)에서 주제를 받을 때: 그 구간의 질문군을 모두 쓰고, 없으면 같은 7일 답변에서 구간 하나를
// 질문군처럼 만든다 (인포시즈가 빠진 질문과 많이 인용된 출처)
export async function gapsForSegment(market: string, stage: string): Promise<Gap[]> {
  const listed = (await allGaps()).filter((g) => g.market === market && g.stage === stage);
  if (listed.length) return withKeywords(listed);
  const [g] = await run<Gap>(`
    with r as (select f.response_id, f.query_id, f.mentioned, coalesce(w.w, 1) as w
               from dash.response_fact f join dash.panel_recent using (batch) left join dash.panel_w w using (query_id, batch)
               where f.engine = 'claude' and f.market = $1 and f.stage = $2)
    select $1::text as market, $2::text as stage, ''::text as topic,
      count(*)::int as responses, (count(*) filter (where not mentioned))::int as missed, count(distinct query_id)::int as queries,
      coalesce(sum(w) filter (where mentioned) / nullif(sum(w), 0), 0)::float8 as mention_rate,
      coalesce((select array_agg(domain) from (select domain from dash.citation_daily
        where market = $1 and stage = $2 and brand_role <> 'self' group by 1 order by count(*) desc, 1 limit 5) d), '{}') as top_domains,
      coalesce((select array_agg(query_text) from (select q.query_text from r join dash.query_dim q using (query_id)
        group by 1 order by count(*) filter (where not r.mentioned) desc, 1 limit 6) q), '{}') as sample_queries
    from r`, [market, stage]);
  return g && g.responses > 0 ? [g] : [];
}

// 구간(시장 × 단계)의 최근 7일 언급률 (가중)과 답변 수: 글 상세의 "어디서 나온 주제인지" 한 줄
export async function segmentRate(market: string, stage: string): Promise<{ rate: number; n: number } | null> {
  const [r] = await run<{ rate: number | null; n: number }>(`
    select sum(coalesce(w.w, 1) * f.mentioned::int) / nullif(sum(coalesce(w.w, 1)), 0) as rate, count(*)::int as n
    from dash.response_fact f join dash.panel_recent using (batch) left join dash.panel_w w using (query_id, batch)
    where f.engine = 'claude' and f.market = $1 and f.stage = $2`, [market, stage]);
  return r && r.n > 0 && r.rate != null ? { rate: r.rate, n: r.n } : null;
}
