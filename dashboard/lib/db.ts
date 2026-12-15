import "server-only";
import { cacheLife } from "next/cache";
import postgres from "postgres";
import { retryDropped, withRetry } from "./pgretry";
import { AXIS, METRIC, NULL, OTHER, type Filters } from "./axes";

// Supabase 트랜잭션 풀러(6543)라 prepared statement를 쓰지 않는다. 읽기 전용 계정 dash_ro.
const g = globalThis as unknown as { _sql?: postgres.Sql };
// 읽기 전용이라 끊긴 연결이면 모든 쿼리를 다시 보낸다. 연결은 5분마다 새로 연다
const pool = (g._sql ??= withRetry(postgres(process.env.DATABASE_URL!, { prepare: false, max: 3, idle_timeout: 20, max_lifetime: 300, ssl: "require" }), { retry: "all" }));

// 매일 측정(panel-*)만 읽는 쿼리는 한 트랜잭션 안에서 중첩 루프를 끄고 돌린다.
// dash.response_fact 통계가 패널이 생기기 전 것이라 플래너가 패널 행(2천여 개)을 1행으로 잡고 중첩 루프를 고른다.
// 12/16 실행 시간: 현황 질문 목록 1.5초 → 0.09초, 브랜드 추이 3.1초 → 0.1초, 업체 화면 2.4초 → 0.1초. 다른 쿼리는 그대로 둔다(인덱스 조인이 더 빠르다).
// 근본 해결은 dash.refresh() 뒤 analyze (db/dashboard.sql). 통계가 맞아도 이 쿼리들은 해시 조인이 맞아 그대로 둬도 된다.
const panelOnly = (text: string) => /like 'panel-%'/i.test(text.replace(/not like 'panel-%'/gi, ""));
export const sql = new Proxy(pool, {
  get(target, prop, recv) {
    if (prop !== "unsafe") return Reflect.get(target, prop, recv);
    return (text: string, params?: never[]) =>
      panelOnly(text)
        ? retryDropped(() => target.begin(async (tx) => (await Promise.all([tx.unsafe("set local enable_nestloop = off"), tx.unsafe(text, params)]))[1]))
        : target.unsafe(text, params);
  },
});

// 데이터는 매시 :07에 새로 고쳐진다(pg_cron). 같은 쿼리는 Vercel 공유 캐시에서 바로 돌려준다 (배포마다 비워짐).
export async function run<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  return JSON.parse(JSON.stringify(await sql.unsafe(text, params as never[])));
}

// 식별자는 AXIS 화이트리스트에서만 온다. 값은 전부 $n 파라미터.
export function col(key: string) {
  if (!AXIS[key]) throw new Error(`unknown axis: ${key}`);
  return `${key}::text`;
}

export function parseFilters(raw: string | null): Filters {
  if (!raw) return {};
  const f = JSON.parse(raw) as Filters;
  for (const k of Object.keys(f)) {
    // '!축' 키는 제외 조건 (차트의 '기타' 막대를 누를 때)
    if (!AXIS[k.replace(/^!/, "")] || !Array.isArray(f[k]) || f[k].length === 0) delete f[k];
    else f[k] = f[k].map(String);
  }
  return f;
}

export class Q {
  params: unknown[] = [];
  p(v: unknown) {
    this.params.push(v);
    return `$${this.params.length}`;
  }
  // 값 목록 일치. NULL은 '미분류' 값으로 고른다.
  match(key: string, vals: string[]) {
    const c = col(key);
    const real = vals.filter((v) => v !== NULL);
    const parts: string[] = [];
    if (real.length) parts.push(`${c} = any(${this.p(real)}::text[])`);
    if (vals.includes(NULL)) parts.push(`${key} is null`);
    return `(${parts.join(" or ") || "false"})`;
  }
  // panel: true면 매일 측정(panel-*)만 본다 (추이 차트). 기본은 반대로 뺀다:
  // 매일 측정은 Claude 하나에 언급이 잦은 질문을 일부러 많이 뽑은 표본이라, 회차를 직접 고르지 않으면 섞지 않는다
  where(f: Filters, extra: string[] = [], { panel = false } = {}) {
    const w = Object.entries(f).map(([k, v]) => (k.startsWith("!") ? `not coalesce(${this.match(k.slice(1), v)}, false)` : this.match(k, v)));
    w.push(...extra);
    if (panel) w.push("batch like 'panel-%'");
    else if (!Object.keys(f).some((k) => k.replace(/^!/, "") === "batch")) w.push("batch not like 'panel-%'");
    return `where ${w.join(" and ")}`;
  }
  // 수집일 범위 (YYYY-MM-DD, 양 끝 포함)
  dates(from: string | null, to: string | null) {
    const w: string[] = [];
    if (from) w.push(`executed_at >= ${this.p(from)}::date`);
    if (to) w.push(`executed_at < ${this.p(to)}::date + 1`);
    return w;
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function parseDate(v: string | null) {
  return v && DAY.test(v) ? v : null;
}

export function grainOf(keys: string[], metric?: string) {
  keys = keys.map((k) => k.replace(/^!/, ""));
  return (metric && METRIC[metric]?.grain === "c") || keys.some((k) => AXIS[k]?.grain === "c") ? "c" : "r";
}

export const TABLE = { r: "dash.response_fact", c: "dash.citation_fact" } as const;

// 응답 단위 지표. 인용 테이블에서는 응답이 여러 행으로 늘어나므로 distinct로 센다.
export function metricExpr(metric: string, grain: "r" | "c", hasSeries: boolean) {
  const resp = grain === "r" ? "count(*)" : "count(distinct response_id)";
  const rate = (flag: string) =>
    grain === "r"
      ? `avg(${flag}::int)::float8`
      : `(count(distinct response_id) filter (where ${flag}))::float8 / nullif(count(distinct response_id), 0)`;
  switch (metric) {
    case "mention": return rate("mentioned");
    case "own": return rate("own_cited");
    case "responses": return `${resp}::float8`;
    case "citations": return "count(*)::float8";
    case "top3": return "avg((position <= 3)::int)::float8"; // 인용 단위 지표(grain 'c')
    case "share": return hasSeries
      ? "count(*)::float8 / sum(count(*)) over (partition by x)"
      : "count(*)::float8 / sum(count(*)) over ()";
    default: throw new Error(`unknown metric: ${metric}`);
  }
}

// 축 값 정규화: null → '__null'. 값이 많은 축(top)은 상위 N개 밖을 '__other'로 접는다.
export function folded(key: string, alias: string, limit: number | undefined, from: string, where: string) {
  const c = col(key);
  const base = `coalesce(${c}, '${NULL}')`;
  if (!limit) return { expr: base, cte: "" };
  const cte = `${alias}_top as (select coalesce(${c}, '${NULL}') v from ${from} ${where} group by 1 order by count(*) desc limit ${limit})`;
  return { expr: `case when ${base} in (select v from ${alias}_top) then ${base} else '${OTHER}' end`, cte };
}

export { NULL, OTHER };
