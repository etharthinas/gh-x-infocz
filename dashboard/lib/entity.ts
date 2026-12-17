import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { sql } from "./db";
import { PW } from "./panel";

// 업체·출처 페이지 데이터: 매일 측정 질문 150개(Claude)의 전 기간 답변. 10월 측정(1,601개)은 다시 돌리지 않으므로 여기서 보지 않는다.
// 패널은 언급이 잦은 질문을 일부러 많이 뽑았으므로, 비율은 질문 가중치(pw)로 1,601개 기준으로 환산한다. 개수는 실제 답변 수 그대로
const B = "f.batch like 'panel-%'";

const all = <T>(text: string, params: unknown[] = []) => sql.unsafe(text, params as never[]) as unknown as Promise<T[]>;
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v));

// 시장별(all = 전체) 언급 답변 수 k, 답변 수 n, 가중 언급률 v, 언급될 때 순위 rank
export type EntityStat = { k: number; n: number; rank: number | null; v: number };
export type EntityRow = EntityStat & { name: string; role: string; domains: string[]; by: Record<string, EntityStat> };
export type Named = { name: string; role: string; k: number };

export async function loadEntities(): Promise<EntityRow[]> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  cacheTag("entities");
  // 시장별과 전체(mk = 'all')를 한 번에. 시장을 고르면 그 시장 답변 안에서의 가중 언급률
  const rows = await all<EntityStat & { name: string; role: string; domains: string[]; mk: string }>(`with ${PW},
      b as (select response_id, f.market, coalesce(pw.w, 1) w from dash.response_fact f left join pw using (query_id, batch) where ${B}),
      t as (select coalesce(market, 'all') mk, count(*)::int n, sum(w) w from b group by grouping sets ((market), ())),
      m as (select d.name, d.response_id, min(d.rank) rank from dash.mention_detail d where d.response_id in (select response_id from b) group by 1, 2),
      g as (select m.name, coalesce(b.market, 'all') mk, count(*)::int k, sum(b.w) kw,
                   (sum(b.w * m.rank) filter (where m.rank is not null) / nullif(sum(b.w) filter (where m.rank is not null), 0))::float8 rank
            from m join b using (response_id) group by grouping sets ((m.name, b.market), (m.name)))
    select e.name, e.role, e.domains, t.mk, coalesce(g.k, 0) k, t.n, g.rank, (coalesce(g.kw, 0) / t.w)::float8 v
    from dash.entity e cross join t left join g on g.name = e.name and g.mk = t.mk
    order by (e.role = 'self') desc, t.mk = 'all' desc, v desc, e.name`);
  const out = new Map<string, EntityRow>();
  for (const { mk, name, role, domains, ...st } of rows) {
    const r = out.get(name) ?? { name, role, domains, k: 0, n: 0, rank: null, v: 0, by: {} };
    r.by[mk] = st;
    if (mk === "all") Object.assign(r, st);
    out.set(name, r);
  }
  return plain([...out.values()]);
}

export type Entity = {
  e: { name: string; role: string; aliases: string[]; domains: string[]; markets: string[]; notes: string | null };
  stat: { n: number; k: number; v: number; rank: number | null; positive: number | null; cited: number };
  markets: { market: string; n: number; k: number; v: number }[];
  co: Named[];
  queries: { query_text: string; k: number }[];
};

export async function loadEntity(name: string): Promise<Entity | null> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  const [e] = await all<Entity["e"]>("select name, role, aliases, domains, markets, notes from dash.entity where name = $1", [name]);
  if (!e) return null;
  const mine = `select distinct response_id from dash.mention_detail where name = $1`;
  // 답변마다 가중치 w와 이 업체 언급 여부. 비율은 가중, 개수는 실제 답변 수
  const base = `with ${PW}, mine as materialized (${mine}),
      b as (select f.response_id, f.market, coalesce(pw.w, 1) w, (mine.response_id is not null) hit
            from dash.response_fact f left join pw using (query_id, batch) left join mine using (response_id) where ${B})`;
  const [[stat], markets] = await Promise.all([
    all<Entity["stat"]>(`${base},
        m as (select d.response_id, min(d.rank) rank, bool_or(d.sentiment = 'positive') pos from dash.mention_detail d join b using (response_id) where d.name = $1 group by 1)
      select (select count(*)::int from b) n, (select count(*)::int from b where hit) k,
             ((select sum(w) from b where hit) / (select sum(w) from b))::float8 v,
             (select (sum(b.w * m.rank) / nullif(sum(b.w) filter (where m.rank is not null), 0))::float8 from m join b using (response_id)) rank,
             (select (sum(b.w) filter (where m.pos) / sum(b.w))::float8 from m join b using (response_id)) positive,
             (select count(*)::int from dash.citation_fact f where ${B} and domain = any($2::text[])) cited`, [name, e.domains]),
    all<Entity["markets"][number]>(`${base}
      select market, count(*)::int n, count(*) filter (where hit)::int k, (sum(w) filter (where hit) / sum(w))::float8 v
      from b group by 1 order by 1`, [name]),
  ]);
  const [co, queries] = await Promise.all([
    all<Named>(`select o.name, o.role, count(distinct o.response_id)::int k from dash.mention_detail o
      join dash.response_fact f using (response_id)
      where ${B} and o.name <> $1 and o.response_id in (${mine}) group by 1, 2 order by 3 desc limit 12`, [name]),
    all<Entity["queries"][number]>(`select q.query_text, count(*)::int k from dash.response_fact f join dash.query_dim q using (query_id)
      where ${B} and f.response_id in (${mine}) group by 1 order by 2 desc, 1 limit 15`, [name]),
  ]);
  return plain({ e, stat: { ...stat, v: stat.v ?? 0 }, markets, co, queries });
}

export type DomainRow = { domain: string; k: number; r: number; v: number; owner: string | null };

export async function loadDomains(): Promise<DomainRow[]> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  return plain(await all<DomainRow>(`with ${PW},
      c as (select f.domain, f.response_id, bool_or(f.mentioned) mentioned, count(*) k, max(coalesce(pw.w, 1)) w
            from dash.citation_fact f left join pw using (query_id, batch) where ${B} and f.domain is not null group by 1, 2)
    select domain, sum(k)::int k, count(*)::int r, (sum(w) filter (where mentioned) / sum(w))::float8 v,
           (select e.name from dash.entity e where c.domain = any(e.domains) limit 1) owner
    from c group by 1 order by 2 desc limit 200`));
}

export type Domain = {
  domain: string;
  owner: Named | null;
  stat: { k: number; r: number; q: number; pos: number | null; top3: number | null; v: number | null };
  markets: { market: string; k: number }[];
  genres: { genre: string | null; k: number }[];
  pages: { url: string; title: string | null; k: number }[];
  co: Named[];
};

export async function loadDomain(domain: string): Promise<Domain | null> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  const D = `from dash.citation_fact f where ${B} and domain = $1`;
  const [[stat], markets, genres] = await Promise.all([
    all<Domain["stat"]>(`with ${PW} select count(*)::int k, count(distinct response_id)::int r, count(distinct query_id)::int q, avg(position)::float8 pos, avg((position <= 3)::int)::float8 top3,
      (select (sum(w) filter (where m) / nullif(sum(w), 0))::float8 from (select response_id, bool_or(mentioned) m, max(coalesce(pw.w, 1)) w
         from dash.citation_fact f left join pw using (query_id, batch) where ${B} and domain = $1 group by 1) x) v ${D}`, [domain]),
    all<Domain["markets"][number]>(`select market, count(*)::int k ${D} group by 1 order by 2 desc`, [domain]),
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
  return plain({ domain, owner: owner[0] ?? null, stat, markets, genres, pages, co });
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
