import "server-only";
import { cacheLife } from "next/cache";
import { sql } from "./db";
import { PANEL_WEIGHT } from "./panel";

// 업체·출처 페이지 데이터. 비율은 10월 측정(5개 엔진) 기준, 매일 측정(Claude)은 최근 7일을 층 가중치로 따로 본다
const B = "f.batch not like 'panel-%'";

const all = <T>(text: string, params: unknown[] = []) => sql.unsafe(text, params as never[]) as unknown as Promise<T[]>;
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export type EntityRow = { name: string; role: string; domains: string[]; k: number; n: number; rank: number | null };
export type Named = { name: string; role: string; k: number };

export async function loadEntities(): Promise<EntityRow[]> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  return plain(await all<EntityRow>(`with b as (select response_id from dash.response_fact f where ${B}),
      m as (select name, count(distinct response_id)::int k, avg(rank)::float8 rank from dash.mention_detail
            where response_id in (select response_id from b) group by 1)
    select e.name, e.role, e.domains, coalesce(m.k, 0) k, (select count(*)::int from b) n, m.rank
    from dash.entity e left join m using (name) order by (e.role = 'self') desc, k desc, e.name`));
}

export type Entity = {
  e: { name: string; role: string; aliases: string[]; domains: string[]; markets: string[]; notes: string | null };
  stat: { n: number; k: number; rank: number | null; positive: number | null; panel: number | null; cited: number };
  engines: { engine: string; n: number; k: number }[];
  co: Named[];
  queries: { query_text: string; k: number }[];
};

export async function loadEntity(name: string): Promise<Entity | null> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  const [e] = await all<Entity["e"]>("select name, role, aliases, domains, markets, notes from dash.entity where name = $1", [name]);
  if (!e) return null;
  const mine = `select distinct response_id from dash.mention_detail where name = $1`;
  // 매일 측정: 질문별 언급 수만 받아서 층 가중치는 여기서 곱한다 (최근 날짜를 CTE로 조인하면 행마다 다시 계산해 20초 넘게 걸렸다)
  const [[stat], engines, panelRows] = await Promise.all([
    all<Omit<Entity["stat"], "panel">>(`with b as (select response_id from dash.response_fact f where ${B}),
        m as (select response_id, rank, sentiment from dash.mention_detail where name = $1 and response_id in (select response_id from b))
      select (select count(*)::int from b) n, (select count(distinct response_id)::int from m) k,
             (select avg(rank)::float8 from m) rank, (select avg((sentiment = 'positive')::int)::float8 from m) positive,
             (select count(*)::int from dash.citation_fact f where ${B} and domain = any($2::text[])) cited`, [name, e.domains]),
    all<Entity["engines"][number]>(`select engine, count(*)::int n, count(*) filter (where response_id in (${mine}))::int k
      from dash.response_fact f where ${B} group by 1 order by 1`, [name]),
    all<{ query_id: number; n: number; k: number }>(`with mine as materialized (${mine})
      select f.query_id::int, count(*)::int n, count(mine.response_id)::int k
      from dash.response_fact f left join mine using (response_id)
      where f.batch like 'panel-%' and f.executed_at > (select max(executed_at) from dash.response_fact where batch like 'panel-%') - interval '7 days'
      group by 1`, [name]),
  ]);
  let sw = 0, sk = 0;
  for (const r of panelRows) {
    const w = PANEL_WEIGHT[r.query_id];
    if (w) { sw += w * r.n; sk += w * r.k; }
  }
  const fullStat: Entity["stat"] = { ...stat, panel: sw ? sk / sw : null };
  const [co, queries] = await Promise.all([
    all<Named>(`select o.name, o.role, count(distinct o.response_id)::int k from dash.mention_detail o
      join dash.response_fact f using (response_id)
      where ${B} and o.name <> $1 and o.response_id in (${mine}) group by 1, 2 order by 3 desc limit 12`, [name]),
    all<Entity["queries"][number]>(`select q.query_text, count(*)::int k from dash.response_fact f join dash.query_dim q using (query_id)
      where ${B} and f.response_id in (${mine}) group by 1 order by 2 desc, 1 limit 15`, [name]),
  ]);
  return plain({ e, stat: fullStat, engines, co, queries });
}

export type DomainRow = { domain: string; k: number; r: number; v: number; owner: string | null };

export async function loadDomains(): Promise<DomainRow[]> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  return plain(await all<DomainRow>(`select domain, count(*)::int k, count(distinct response_id)::int r,
        (count(distinct response_id) filter (where mentioned))::float8 / count(distinct response_id) v,
        (select e.name from dash.entity e where domain = any(e.domains) limit 1) owner
      from dash.citation_fact f where ${B} and domain is not null group by 1 order by 2 desc limit 200`));
}

export type Domain = {
  domain: string;
  owner: Named | null;
  stat: { k: number; r: number; q: number; pos: number | null; top3: number | null; v: number | null };
  engines: { engine: string; k: number }[];
  genres: { genre: string | null; k: number }[];
  pages: { url: string; title: string | null; k: number }[];
  co: Named[];
};

export async function loadDomain(domain: string): Promise<Domain | null> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  const D = `from dash.citation_fact f where ${B} and domain = $1`;
  const [[stat], engines, genres] = await Promise.all([
    all<Domain["stat"]>(`select count(*)::int k, count(distinct response_id)::int r, count(distinct query_id)::int q, avg(position)::float8 pos, avg((position <= 3)::int)::float8 top3,
      (count(distinct response_id) filter (where mentioned))::float8 / nullif(count(distinct response_id), 0) v ${D}`, [domain]),
    all<Domain["engines"][number]>(`select engine, count(*)::int k ${D} group by 1 order by 2 desc`, [domain]),
    all<Domain["genres"][number]>(`select genre, count(*)::int k ${D} group by 1 order by 2 desc`, [domain]),
  ]);
  if (!stat?.k) return null;
  const [pages, co, owner] = await Promise.all([
    all<Domain["pages"][number]>(`select url, max(title) title, count(*)::int k from dash.citation_detail
      where domain = $1 and response_id in (select response_id from dash.response_fact f where ${B}) group by 1 order by 3 desc, 1 limit 20`, [domain]),
    all<Named>(`select name, role, count(distinct response_id)::int k from dash.mention_detail
      where response_id in (select response_id ${D}) group by 1, 2 order by 3 desc limit 12`, [domain]),
    all<Named>("select name, role, 0 k from dash.entity where $1 = any(domains) limit 1", [domain]),
  ]);
  return plain({ domain, owner: owner[0] ?? null, stat, engines, genres, pages, co });
}

// 로고용 이름 → 대표 도메인. 로고 요청이 한 화면에 수십 개씩 동시에 오므로 쿼리 한 번으로 전부 받아 메모리에 둔다(1시간)
let logoMap: { at: number; p: Promise<Map<string, string>> } | null = null;
export function logoDomain(name: string): Promise<string | undefined> {
  if (!logoMap || Date.now() - logoMap.at > 3600_000) {
    const p = all<{ name: string; aliases: string[]; d: string | null }>("select name, aliases, domains[1] d from dash.entity").then(
      (rows) => new Map(rows.flatMap((r) => (r.d ? [r.name, ...r.aliases].map((n) => [n, r.d!] as [string, string]) : []))),
    );
    logoMap = { at: Date.now(), p };
    p.catch(() => { logoMap = null; });
  }
  return logoMap.p.then((m) => m.get(name));
}
