import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { Suspense } from "react";
import { Daily, type DailyData } from "@/components/Daily";
import { sql } from "@/lib/db";
import { PANEL_WEIGHT } from "@/lib/panel";

export const metadata = { title: "변화 추적 | 인포시즈 GEO" };

// 매일 측정(패널): 대표 질문 150개를 매일 Claude에 묻는다 (batch panel-YYYY-MM-DD, 크롤러 서버 data/run_panel.py).
// 비교 기준은 같은 150개 질문의 10월 기준 측정(baseline-2026-10) Claude 답변.
const P = "batch like 'panel-%'";
const IDS = `query_id in (select distinct query_id from dash.response_fact where ${P})`;

function run<T>(text: string) {
  return sql.unsafe(text) as unknown as Promise<T[]>;
}

// 화면 하나를 통째로 캐시하고, 커넥션 풀(3)을 넘지 않게 나눠 돌린다 (쿼리마다 따로 캐시하면 멈춘다. Overview와 같은 이유)
async function load(): Promise<DailyData> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  // 두 번에 나눠 돌린다 (풀 3개). 전체 환산(가중) 언급률은 층 가중치를 values로 넘겨 SQL에서 바로 낸다
  const W = `w(query_id, w) as (values ${Object.entries(PANEL_WEIGHT).map(([id, w]) => `(${Number(id)}, ${Number(w)}::float8)`).join(", ")})`;
  const [days, baseRows, queries] = await Promise.all([
    run<DailyData["days"][number] & { wv: number }>(`with ${W}
      select substr(batch, 7) as d, count(*)::int as n, count(distinct query_id)::int as q,
        avg(mentioned::int)::float8 as v, avg(own_cited::int)::float8 as own, avg(infocz_rank) filter (where mentioned)::float8 as rank,
        sum(w.w * mentioned::int) / nullif(sum(w.w), 0) as wv
      from dash.response_fact left join w using (query_id) where ${P} group by 1 order by 1`),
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
    run<{ d: string; name: string; role: string; v: number }>(`
      with r as (select response_id, substr(batch, 7) as d from dash.response_fact where ${P}),
           t as (select d, count(*) as n from r group by 1),
           top as (select name from dash.brand_mention where response_id in (select response_id from r)
                   group by name, role order by (role = 'self') desc, count(*) desc limit 9)
      select r.d, m.name, m.role, count(distinct m.response_id)::float8 / t.n as v
      from r join dash.brand_mention m using (response_id) join t using (d)
      where m.name in (select name from top) group by 1, 2, 3, t.n order by 1`),
    run<{ domain: string; k: number; own: boolean; d: string }>(`
      select c.domain, count(*)::int as k, bool_or(c.is_infocz) as own, substr(max(f.batch), 7) as d
      from dash.citation_detail c join dash.response_fact f using (response_id)
      -- 인용을 모은 마지막 날 (답변 수의 절반 이상. 2026-12-10~14는 추정 인용으로 채워져 있다)
      where f.batch = (select f2.batch from dash.response_fact f2 join dash.citation_detail c2 using (response_id) where f2.${P}
                       group by 1 having count(*) >= 75 order by 1 desc limit 1)
      group by 1 order by 2 desc limit 12`),
    // 수집 점검: 날짜별 인용 수, 검색한 답변 수
    // i: 검색 결과로 추정해 채운 인용 수 (2026-12-10~ 인용을 못 읽은 날, scripts/infer_claude_citations.py)
    run<{ d: string; k: number; s: number; i: number }>(`with c as (select response_id, count(*) as n, count(*) filter (where inferred) as i
                 from dash.citation_detail
                 where response_id in (select response_id from dash.response_fact where ${P}) group by 1)
      select substr(f.batch, 7) as d, coalesce(sum(c.n), 0)::int as k, count(s.response_id)::int as s, coalesce(sum(c.i), 0)::int as i
      from dash.response_fact f left join c using (response_id) left join dash.response_search s using (response_id)
      where f.${P} group by 1 order by 1`),
  ]);
  const weighted = Object.fromEntries(days.map((r) => [r.d, r.wv ?? 0]));
  const bn = baseRows.reduce((a, r) => a + r.n, 0);
  const base = { n: bn, v: bn ? baseRows.reduce((a, r) => a + r.v * r.n, 0) / bn : 0 };
  let num = 0, den = 0;
  for (const r of baseRows) if (PANEL_WEIGHT[r.id]) { num += PANEL_WEIGHT[r.id] * r.v; den += PANEL_WEIGHT[r.id]; }
  const baseW = den ? num / den : undefined;
  const citesByDay = Object.fromEntries(cites.map((c) => [c.d, c.k]));
  const searchByDay = Object.fromEntries(cites.map((c) => [c.d, c.s]));
  const inferredByDay = Object.fromEntries(cites.map((c) => [c.d, c.i]));
  return JSON.parse(JSON.stringify({ days, base, queries, brands, domains, weighted, baseW, citesByDay, searchByDay, inferredByDay }));
}

// 빌드 때 미리 그리지 않는다 (무거운 쿼리가 빌드 워커끼리 커넥션 풀을 다투다 시간 초과). 요청 때 그리고 결과는 위 캐시가 30분 잡는다.
async function Content() {
  await connection();
  return <Daily data={await load()} />;
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[1200px] px-4 pb-24 pt-8 md:px-10">
      <Suspense fallback={<div className="skeleton h-[480px] rounded-2xl" />}><Content /></Suspense>
    </main>
  );
}
