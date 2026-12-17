import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { Suspense } from "react";
import { Daily, type DailyData } from "@/components/Daily";
import { brandTable } from "@/lib/brands";
import { sql } from "@/lib/db";
import { bsql } from "@/lib/blog/db";
import type { SegRow, SegTopic } from "@/components/Segments";
import { PANEL_IDS, panelWeights } from "@/lib/panel";

export const metadata = { title: "현황" };

// 매일 측정(패널): 대표 질문 150개를 매일 Claude에 묻는다 (batch panel-YYYY-MM-DD, 크롤러 서버 data/run_panel.py).
// 비교 기준은 같은 150개 질문의 10월 기준 측정(baseline-2026-10) Claude 답변.
const P = "batch like 'panel-%'";
// 10월 기준선은 지금 패널의 질문으로 낸다
const IDS = PANEL_IDS;

function run<T>(text: string) {
  return sql.unsafe(text) as unknown as Promise<T[]>;
}

// 화면 하나를 통째로 캐시하고, 커넥션 풀(3)을 넘지 않게 나눠 돌린다 (쿼리마다 따로 캐시하면 멈춘다. Overview와 같은 이유)
async function load(): Promise<DailyData> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  cacheTag("entities"); // 설정 > 경쟁사에서 추적·등록을 바꾸면 비운다
  // 두 번에 나눠 돌린다 (풀 3개). 패널은 언급이 잦은 층을 일부러 많이 뽑았으므로 모든 비율(언급률·자사 인용률·순위·브랜드)을
  // 층 가중치로 환산해 전체 1,601개 질문 기준으로 낸다. 가중치 없이 내면 인포시즈가 부풀려진다 (12/14: 그대로 2위, 환산하면 14위)
  const W = panelWeights("w");
  const [weights, ents] = await Promise.all([
    run<{ id: number; w: number }>(`select query_id::int as id, w from dash.panel_w where batch = 'baseline-2026-10'`),
    run<{ name: string; role: string; tracked: boolean; markets: string[] }>(`select name, role, tracked, markets from dash.entity where role in ('self', 'competitor')`),
  ]);
  const W8: Record<number, number> = Object.fromEntries(weights.map((r) => [r.id, r.w]));
  const [days, baseRows, queries] = await Promise.all([
    run<DailyData["days"][number]>(`with ${W}
      select substr(batch, 7) as d, count(*)::int as n, count(distinct query_id)::int as q,
        sum(coalesce(w.w, 1) * mentioned::int) / nullif(sum(coalesce(w.w, 1)), 0) as v,
        sum(coalesce(w.w, 1) * own_cited::int) / nullif(sum(coalesce(w.w, 1)), 0) as own,
        sum(coalesce(w.w, 1) * infocz_rank) filter (where mentioned) / nullif(sum(coalesce(w.w, 1)) filter (where mentioned), 0) as rank
      from dash.response_fact left join w using (query_id, batch) where ${P} group by 1 order by 1`),
    // 같은 150개 질문의 10월 Claude: 질문별 언급률과 답변 수 (단순·가중 기준선 둘 다 여기서 낸다)
    run<{ id: number; v: number; n: number }>(`select query_id::int as id, avg(mentioned::int)::float8 as v, count(*)::int as n
      from dash.response_fact where batch = 'baseline-2026-10' and engine = 'claude' and ${IDS} group by 1`),
    // 한 번이라도 언급된 질문만: 날짜별 언급 여부 + 기준 측정 언급률
    run<{ id: number; text: string; market: string; stage: string; hits: Record<string, number>; base: number | null }>(`
      with p as (select query_id, substr(batch, 7) as d, avg(mentioned::int)::float8 as v
                 from dash.response_fact where ${P} group by 1, 2),
           b as (select query_id, avg(mentioned::int)::float8 as v from dash.response_fact
                 where batch = 'baseline-2026-10' and engine = 'claude' and ${IDS} group by 1),
           m as (select query_id, max(market) as market, max(stage) as stage from dash.response_fact where ${P} group by 1)
      select p.query_id::int as id, qd.query_text as text, m.market, m.stage, jsonb_object_agg(p.d, p.v) as hits, b.v as base
      from p join dash.query_dim qd using (query_id) join m using (query_id) left join b using (query_id)
      group by p.query_id, qd.query_text, m.market, m.stage, b.v
      having max(p.v) > 0 or coalesce(b.v, 0) > 0
      order by sum(p.v) desc, b.v desc nulls last`),
  ]);
  const [brands, domains, cites] = await Promise.all([
    // 브랜드: 날짜 × 시장(과 전체)별로 업체가 나온 답변의 가중 합. 시장을 고르면 그 시장 답변 안의 가중 언급률이 된다
    run<{ d: string; mk: string; name: string; k: number }>(`with ${W},
           r as (select response_id, market, substr(batch, 7) as d, coalesce(w.w, 1) as w from dash.response_fact left join w using (query_id, batch) where ${P}),
           m as (select distinct response_id, name from dash.brand_mention where response_id in (select response_id from r))
      select r.d, coalesce(r.market, 'all') as mk, m.name, sum(r.w) as k
      from r join m using (response_id) group by grouping sets ((r.d, r.market, m.name), (r.d, m.name))`),
    // 날짜마다 많이 인용된 도메인 12개 (지난 날을 골라도 그날 것을 보인다). 인용을 제대로 모은 날만
    // (답변 수의 절반 이상. 2026-12-10~ 인용을 못 읽은 날은 건너뛴다)
    run<{ domain: string; k: number; own: boolean; d: string }>(`
      with g as (select substr(f.batch, 7) as d, c.domain, count(*)::int as k, bool_or(c.is_infocz) as own
                 from dash.citation_detail c join dash.response_fact f using (response_id) where f.${P} group by 1, 2),
           ok as (select d from g group by 1 having sum(k) >= 75),
           r as (select g.*, row_number() over (partition by g.d order by g.k desc, g.domain) as i from g join ok using (d))
      select domain, k, own, d from r where i <= 12 order by d, k desc`),
    // 수집 점검: 날짜별 인용 수, 검색한 답변 수
    run<{ d: string; k: number; s: number }>(`with c as (select response_id, count(*) as n from dash.citation_detail
                 where response_id in (select response_id from dash.response_fact where ${P}) group by 1)
      select substr(f.batch, 7) as d, coalesce(sum(c.n), 0)::int as k, count(s.response_id)::int as s
      from dash.response_fact f left join c using (response_id) left join dash.response_search s using (response_id)
      where f.${P} group by 1 order by 1`),
  ]);
  // 구간(시장 × 단계)별: 날짜마다 가중 합과 가중 제곱합, 10월 Claude 같은 질문. 화면이 최근 7일을 묶고 유효 표본 수로 우연의 폭을 잰다
  const [segDays, segOct, brandN] = await Promise.all([
    run<SegRow & { d: string }>(`with ${W}
      select market, stage, substr(batch, 7) as d, sum(coalesce(w.w, 1) * mentioned::int) as k,
        sum(coalesce(w.w, 1)) as w, sum(coalesce(w.w, 1) ^ 2) as w2
      from dash.response_fact left join w using (query_id, batch) where ${P} group by 1, 2, 3`),
    run<SegRow>(`with ${W}
      select market, stage, sum(coalesce(w.w, 1) * mentioned::int) as k, sum(coalesce(w.w, 1)) as w, sum(coalesce(w.w, 1) ^ 2) as w2
      from dash.response_fact left join w using (query_id, batch)
      where batch = 'baseline-2026-10' and engine = 'claude' and ${IDS} group by 1, 2`),
    run<{ d: string; mk: string; n: number }>(`with ${W} select substr(batch, 7) as d, coalesce(market, 'all') as mk, sum(coalesce(w.w, 1)) as n
      from dash.response_fact left join w using (query_id, batch) where ${P} group by grouping sets ((1, market), (1))`),
  ]);
  const bn = baseRows.reduce((a, r) => a + r.n, 0);
  let num = 0, den = 0;
  for (const r of baseRows) if (W8[r.id]) { num += W8[r.id] * r.v; den += W8[r.id]; }
  // 10월 기준도 같은 가중치로 환산한다 (매일 측정과 같은 잣대)
  const base = den ? { n: bn, v: num / den } : undefined;
  const citesByDay = Object.fromEntries(cites.map((c) => [c.d, c.k]));
  const searchByDay = Object.fromEntries(cites.map((c) => [c.d, c.s]));
  const brandData = brandTable(days.map((x) => x.d), brands, brandN, ents);
  return JSON.parse(JSON.stringify({ weights: weights.map((r) => r.w), days, base, queries, brands: brandData, domains, citesByDay, searchByDay, segDays, segOct }));
}

// 빌드 때 미리 그리지 않는다 (무거운 쿼리가 빌드 워커끼리 커넥션 풀을 다투다 시간 초과). 요청 때 그리고 결과는 위 캐시가 30분 잡는다.
// 구간별 할 일에 붙일 블로그 주제 (상태가 자주 바뀌니 캐시하지 않는다). 블로그 DB가 안 되면 할 일 없이 그린다
async function topics(): Promise<SegTopic[]> {
  try {
    return await bsql<SegTopic[]>`
      select t.id::int as id, t.status, t.spec->>'market' as market, t.spec->>'stage' as stage, t.spec->>'title' as title,
        exists (select 1 from blog.drafts d where d.topic_id = t.id and d.published_url is not null) as published
      from blog.topics t where t.status not in ('archived', 'rejected') order by t.id desc`;
  } catch (e) {
    console.error("blog topics unavailable on 현황:", e);
    return [];
  }
}

async function Content() {
  await connection();
  const [data, t] = await Promise.all([load(), topics()]);
  return <Daily data={data} topics={t} />;
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">
      <Suspense fallback={<div className="skeleton h-[480px] rounded-2xl" />}><Content /></Suspense>
    </main>
  );
}
