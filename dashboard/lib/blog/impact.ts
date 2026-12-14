import "server-only";
import { run } from "@/lib/db";
import { PANEL_WEIGHT } from "@/lib/panel";

// 발행한 글의 성과: 발행 뒤 매일 측정(Claude) 답변이 그 주소를 몇 번 인용했는지, 그리고 그 글의 구간(시장 × 단계)
// 언급률이 발행 전후로 어떻게 움직였는지 (층 가중치로 환산, 현황과 같은 잣대)
export type Impact = { since: string; days: number; cites: number; answers: number; before: number | null; after: number | null };

const W = `w(query_id, w) as (values ${Object.entries(PANEL_WEIGHT).map(([id, w]) => `(${Number(id)}, ${Number(w)}::float8)`).join(", ")})`;

export async function impactOf(url: string, publishedAt: string, market: string, stage: string): Promise<Impact> {
  // 같은 글만 센다: 끝 / 와 # 뒤는 무시하고 나머지(쿼리 포함)가 같아야 한다 (?wr_id= 식 주소가 사이트 전체와 섞이지 않게)
  const base = url.trim().replace(/#.*$/, "").replace(/\/+$/, "");
  const since = publishedAt.slice(0, 10);
  const [c] = await run<{ cites: number; answers: number; days: number }>(`
    select count(*)::int as cites, count(distinct c.response_id)::int as answers, count(distinct f.batch)::int as days
    from dash.citation_detail c join dash.response_fact f using (response_id)
    where f.batch like 'panel-%' and substr(f.batch, 7) >= $2 and rtrim(split_part(c.url, '#', 1), '/') = $1`, [base, since]);
  const seg = await run<{ after: boolean; v: number }>(`with ${W}
    select substr(batch, 7) >= $3 as after, sum(coalesce(w.w, 1) * mentioned::int) / nullif(sum(coalesce(w.w, 1)), 0) as v
    from dash.response_fact left join w using (query_id)
    where batch like 'panel-%' and market = $1 and stage = $2 group by 1`, [market, stage, since]);
  const [d] = await run<{ days: number }>(`select count(distinct batch)::int as days from dash.response_fact where batch like 'panel-%' and substr(batch, 7) >= $1`, [since]);
  return { since, days: d?.days ?? 0, cites: c?.cites ?? 0, answers: c?.answers ?? 0, before: seg.find((r) => !r.after)?.v ?? null, after: seg.find((r) => r.after)?.v ?? null };
}
