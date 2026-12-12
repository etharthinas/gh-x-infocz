import { ArrowUpRight } from "@phosphor-icons/react/dist/ssr";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { Suspense } from "react";
import Link from "next/link";
import { Opportunities } from "@/components/Opportunities";
import { PageHeader } from "@/components/PageHeader";
import { valueLabel } from "@/lib/axes";
import { GAPS_SQL, type Gap } from "@/lib/blog/gaps";
import { sql } from "@/lib/db";
import { num, pct } from "@/lib/scope";
import { viewToQuery, type View } from "@/lib/view";

export const metadata = { title: "기회 찾기 | 인포시즈 GEO" };

// 5개 엔진 측정만 본다 (매일 측정 panel-*은 Claude 하나뿐이라 섞지 않는다)
const B = "batch not like 'panel-%'";
const STAGES = ["problem", "tech_name", "tech_detail", "vendor"];
const MARKETS = ["kr_ax", "kr_security", "us_security"];

type Rate = { n: number; v: number };
type Data = {
  stages: (Rate & { market: string; stage: string })[];
  own: (Rate & { own_cited: boolean })[];
  topics: (Rate & { topic: string })[];
  engines: { engine: string; domain: string; k: number }[];
  gaps: Gap[];
};

function run<T>(text: string) {
  return sql.unsafe(text) as unknown as Promise<T[]>;
}

// 화면 하나를 통째로 캐시하고 커넥션 풀(3)을 넘지 않게 나눠 돌린다 (매일 측정 화면과 같은 이유)
async function load(): Promise<Data> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  const [stages, own, topics] = await Promise.all([
    run<Data["stages"][number]>(`select market, stage, count(*)::int as n, avg(mentioned::int)::float8 as v
      from dash.response_fact where ${B} group by 1, 2`),
    run<Data["own"][number]>(`select own_cited, count(*)::int as n, avg(mentioned::int)::float8 as v
      from dash.response_fact where ${B} group by 1`),
    run<Data["topics"][number]>(`select topic, count(distinct response_id)::int as n,
        (count(distinct response_id) filter (where mentioned))::float8 / count(distinct response_id) as v
      from dash.citation_fact where ${B} and topic is not null and topic not in ('brand', 'other') group by 1 order by 3 desc`),
  ]);
  const [engines, gaps] = await Promise.all([
    run<Data["engines"][number]>(`select engine, domain, k::int from (
        select engine, domain, count(*) as k, row_number() over (partition by engine order by count(*) desc) rk
        from dash.citation_fact where ${B} group by 1, 2) x where rk <= 3 order by 1, 3 desc`),
    run<Gap>(GAPS_SQL),
  ]);
  return JSON.parse(JSON.stringify({ stages, own, topics, engines, gaps }));
}

function See({ view }: { view: Partial<View> }) {
  return (
    <Link href={`/explore?${viewToQuery({ s: "", f: {}, ...view })}`} className="inline-flex items-center gap-1 text-[13px] text-link hover:underline">
      탐색 <ArrowUpRight size={12} />
    </Link>
  );
}

function Panel({ title, view, children }: { title: string; view: Partial<View>; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-line bg-surface p-5">
      <header className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        <See view={view} />
      </header>
      {children}
    </section>
  );
}

// 합산 언급률 (응답 수 가중)
const pool = (rows: Rate[]) => {
  const n = rows.reduce((a, r) => a + r.n, 0);
  return { n, v: n ? rows.reduce((a, r) => a + r.v * r.n, 0) / n : 0 };
};

// 빌드 때 미리 그리지 않는다 (매일 측정 화면과 같은 이유). 결과는 load()의 캐시가 30분 잡는다.
export default function Page() {
  return <Suspense fallback={<main className="mx-auto max-w-[1100px] px-4 pt-8 md:px-8"><div className="skeleton h-[480px] rounded-xl" /></main>}><Insights /></Suspense>;
}

async function Insights() {
  await connection();
  const { stages, own, topics, engines, gaps } = await load();
  const cell = (m: string, s: string) => stages.find((r) => r.market === m && r.stage === s);
  const vendorAx = cell("kr_ax", "vendor");
  const problem = pool(stages.filter((r) => r.stage === "problem"));
  const total = pool(stages);
  const cited = own.find((r) => r.own_cited), notCited = own.find((r) => !r.own_cited);
  const maxTopic = Math.max(...topics.map((t) => t.v), 0.01);
  const byEngine = [...new Set(engines.map((e) => e.engine))];
  const stats = [
    { title: "업체 탐색 언급률 (국내 AX)", value: pct(vendorAx?.v) },
    { title: "문제 인지 언급률", value: pct(problem.v) },
    { title: "자사 페이지 인용 시 언급률", value: pct(cited?.v), sub: `미인용 ${pct(notCited?.v)}` },
    { title: "자사 페이지 인용 답변", value: pct(cited && cited.n / total.n, 2), sub: `${num(cited?.n)} / ${num(total.n)}건` },
  ];

  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-24 pt-8 md:px-8">
      <PageHeader eyebrow="작업 흐름" title="기회 찾기" />

      <dl className="grid grid-cols-2 gap-4 rounded-xl border border-line bg-surface p-5 md:grid-cols-4">
        {stats.map((x) => (
          <div key={x.title}>
            <dt className="text-xs text-ink-2">{x.title}</dt>
            <dd className="mt-1 text-[22px] font-semibold tabular-nums">{x.value}</dd>
            {x.sub && <dd className="text-xs tabular-nums text-ink-3">{x.sub}</dd>}
          </div>
        ))}
      </dl>

      <Opportunities gaps={gaps} />

      <h2 className="mt-10 text-[17px] font-semibold">근거</h2>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="단계별 언급률" view={{ m: "mention", x: "stage", s: "market", v: "heat" }}>
          <table className="w-full text-[13px] tabular-nums">
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-3">
                <th className="py-2 font-normal">시장</th>
                {STAGES.map((s) => <th key={s} className="py-2 text-right font-normal">{valueLabel("stage", s)}</th>)}
              </tr>
            </thead>
            <tbody>
              {MARKETS.map((m) => (
                <tr key={m} className="border-b border-line last:border-0">
                  <td className="py-2">{valueLabel("market", m)}</td>
                  {STAGES.map((s) => {
                    const v = cell(m, s)?.v ?? 0;
                    return <td key={s} className={`py-2 text-right ${v >= 0.03 ? "font-semibold" : v < 0.005 ? "text-ink-3" : ""}`}>{pct(v)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="인용 페이지 주제별 언급률" view={{ m: "mention", x: "topic" }}>
          <ul className="space-y-1.5 text-[13px]">
            {topics.map((t) => (
              <li key={t.topic} className="grid grid-cols-[96px_1fr_48px] items-center gap-3">
                <span className="truncate">{valueLabel("topic", t.topic)}</span>
                <span className="h-1.5 rounded-full bg-surface-2">
                  <span className="block h-1.5 rounded-full bg-[var(--s1)]" style={{ width: `${(t.v / maxTopic) * 100}%` }} />
                </span>
                <span className="text-right tabular-nums text-ink-2">{pct(t.v)}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="엔진별 상위 인용 도메인" view={{ m: "share", x: "engine", s: "publisher", v: "bar" }}>
          <dl className="space-y-2.5 text-[13px]">
            {byEngine.map((e) => (
              <div key={e} className="grid grid-cols-[120px_1fr] gap-3">
                <dt className="font-medium">{valueLabel("engine", e)}</dt>
                <dd className="text-ink-2">{engines.filter((x) => x.engine === e).map((x) => `${x.domain} ${num(x.k)}`).join(" · ")}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </main>
  );
}
