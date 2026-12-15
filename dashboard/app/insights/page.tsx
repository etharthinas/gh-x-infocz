import { ArrowUpRight } from "@phosphor-icons/react/dist/ssr";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { Suspense } from "react";
import Link from "next/link";
import { Opportunities } from "@/components/Opportunities";
import { Section, Stat, StatRow } from "@/components/ui";
import { valueLabel } from "@/lib/axes";
import { GAPS_SQL, type Gap } from "@/lib/blog/gaps";
import { sql } from "@/lib/db";
import { num, pct } from "@/lib/scope";
import { viewToQuery, type View } from "@/lib/view";
import { SortTable } from "@/components/Sort";
import { DomainLink } from "@/components/EntityLink";

export const metadata = { title: "기회 찾기" };

// 매일 측정 최근 7일(다 모은 날, Claude)만 본다. 비율은 패널 가중치로 1,601개 전체 질문 기준으로 환산하고, 개수는 실제 답변 수
const R = `r as (select f.*, coalesce(w.w, 1) as ww from dash.response_fact f join dash.panel_recent using (batch)
  left join dash.panel_w w using (query_id, batch) where f.engine = 'claude')`;
const RATE = "sum(ww * mentioned::int) / nullif(sum(ww), 0)";
const STAGES = ["problem", "tech_name", "tech_detail", "vendor"];
const MARKETS = ["kr_ax", "kr_security", "us_security"];

type Rate = { n: number; v: number; w: number };
type Data = {
  days: string[];
  stages: (Rate & { market: string; stage: string })[];
  own: (Rate & { own_cited: boolean })[];
  topics: (Rate & { topic: string })[];
  domains: { domain: string; k: number }[];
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
    run<Data["stages"][number]>(`with ${R} select market, stage, count(*)::int as n, ${RATE} as v, sum(ww) as w from r group by 1, 2`),
    run<Data["own"][number]>(`with ${R} select own_cited, count(*)::int as n, ${RATE} as v, sum(ww) as w from r group by 1`),
    run<Data["topics"][number]>(`with x as (select distinct response_id, topic, mentioned, w from dash.citation_daily
        where topic is not null and topic not in ('brand', 'other'))
      select topic, count(*)::int as n, sum(w * mentioned::int) / sum(w) as v, sum(w) as w from x group by 1 order by 3 desc`),
  ]);
  const [domains, gaps, days] = await Promise.all([
    run<Data["domains"][number]>(`select domain, count(*)::int as k from dash.citation_daily group by 1 order by 2 desc, 1 limit 12`),
    run<Gap>(GAPS_SQL),
    run<{ d: string }>(`select substr(batch, 7) as d from dash.panel_recent order by 1`),
  ]);
  return JSON.parse(JSON.stringify({ days: days.map((x) => x.d), stages, own, topics, domains, gaps }));
}

function See({ view }: { view: Partial<View> }) {
  return (
    <Link href={`/explore?${viewToQuery({ s: "", f: {}, ...view })}`} className="inline-flex items-center gap-1 text-[13px] text-link hover:underline">
      항목별 분석 <ArrowUpRight size={12} />
    </Link>
  );
}

function Panel({ title, view, children }: { title: string; view: Partial<View>; children: React.ReactNode }) {
  return <Section title={title} aside={<See view={view} />}>{children}</Section>;
}

// 합산 언급률 (패널 가중치 합으로 가중), 답변 수는 실제 개수
const pool = (rows: Rate[]) => {
  const n = rows.reduce((a, r) => a + r.n, 0), w = rows.reduce((a, r) => a + r.w, 0);
  return { n, w, v: w ? rows.reduce((a, r) => a + r.v * r.w, 0) / w : 0 };
};

// 빌드 때 미리 그리지 않는다 (매일 측정 화면과 같은 이유). 결과는 load()의 캐시가 30분 잡는다.
export default function Page() {
  return <Suspense fallback={<main className="mx-auto max-w-[1400px] px-4 pt-0 md:px-8"><div className="skeleton h-[480px] rounded-lg" /></main>}><Insights /></Suspense>;
}

async function Insights() {
  await connection();
  const { days, stages, own, topics, domains, gaps } = await load();
  const cell = (m: string, s: string) => stages.find((r) => r.market === m && r.stage === s);
  const vendorAx = cell("kr_ax", "vendor");
  const problem = pool(stages.filter((r) => r.stage === "problem"));
  const total = pool(stages);
  const cited = own.find((r) => r.own_cited), notCited = own.find((r) => !r.own_cited);
  const maxTopic = Math.max(...topics.map((t) => t.v), 0.01);
  // 지렛대가 먼저: 우리 페이지가 인용되면 언급이 크게 는다 → 인용될 글을 낸다. 이름은 쉬운 말, 숫자는 개수로
  const stats = [
    { title: "우리 페이지가 출처로 쓰인 답변", value: pct(cited && cited.w / total.w, 2), sub: `${num(total.n)}개 중 ${num(cited?.n ?? 0)}개` },
    { title: "그 답변에서 인포시즈 언급", value: pct(cited?.v), sub: `출처로 안 쓰였을 때 ${pct(notCited?.v)}` },
    { title: "문제 인지 질문에서 언급", value: pct(problem.v), sub: `답변 ${num(problem.n)}개` },
    { title: "국내 AX 업체 추천 질문에서 언급", value: pct(vendorAx?.v), sub: `답변 ${num(vendorAx?.n)}개` },
  ];

  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">

      <StatRow>
        {stats.map((x) => <Stat key={x.title} label={x.title} value={x.value}>{x.sub && <span className="tabular-nums">{x.sub}</span>}</Stat>)}
      </StatRow>

      <Opportunities gaps={gaps} days={days} />

      <h2 className="mt-14 border-t border-line pt-8 text-[13px] font-medium text-ink-3">근거</h2>
      <div className="mt-6 grid gap-x-12 gap-y-12 lg:grid-cols-2">
        <Panel title="단계별 언급률" view={{ m: "mention", x: "stage", s: "market", v: "heat" }}>
          <SortTable
            head={[{ label: "시장" }, ...STAGES.map((s) => ({ label: valueLabel("stage", s), className: "num" }))]}
            rows={MARKETS.map((m) => ({
              key: m,
              cells: [
                { v: valueLabel("market", m), c: valueLabel("market", m) },
                ...STAGES.map((s) => {
                  const v = cell(m, s)?.v ?? 0;
                  return { v, c: pct(v), className: `num ${v >= 0.03 ? "font-semibold" : v < 0.005 ? "text-ink-3" : ""}` };
                }),
              ],
            }))}
          />
        </Panel>

        <Panel title="인용 페이지 주제별 언급률" view={{ m: "mention", x: "topic" }}>
          <ul className="space-y-1.5 text-[13px]">
            {topics.map((t) => (
              <li key={t.topic} className="grid grid-cols-[96px_1fr_48px] items-center gap-3">
                <span className="truncate">{valueLabel("topic", t.topic)}</span>
                <span className="h-1.5 rounded-full bg-surface-2">
                  <span className="block h-1.5 rounded-full bg-accent" style={{ width: `${(t.v / maxTopic) * 100}%` }} />
                </span>
                <span className="text-right tabular-nums text-ink-2">{pct(t.v)}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Section title="많이 인용된 출처" aside={<Link href="/domains" className="inline-flex items-center gap-1 text-[13px] text-link hover:underline">출처 분석 <ArrowUpRight size={12} /></Link>}>
          <ol className="grid gap-x-10 sm:grid-cols-2">
            {domains.map((x, i) => (
              <li key={x.domain} className="flex justify-between gap-3 border-b border-line py-2 text-[13px]">
                <span className="flex min-w-0 items-center"><span className="mr-3 w-4 text-right tabular-nums text-ink-3">{i + 1}</span><DomainLink domain={x.domain} /></span>
                <span className="tabular-nums text-ink-2">{num(x.k)}</span>
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </main>
  );
}
