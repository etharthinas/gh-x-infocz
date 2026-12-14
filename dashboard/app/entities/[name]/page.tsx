import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DomainLink, EntityLink } from "@/components/EntityLink";
import { Section, Stat, StatRow } from "@/components/ui";
import { valueLabel } from "@/lib/axes";
import { loadEntity } from "@/lib/entity";
import { logoSrc } from "@/lib/links";
import { ROLE_LABEL } from "@/lib/roles";
import { num, pct } from "@/lib/scope";

export async function generateMetadata({ params }: PageProps<"/entities/[name]">) {
  return { title: decodeURIComponent((await params).name) };
}

async function Body({ params }: { params: PageProps<"/entities/[name]">["params"] }) {
  const name = decodeURIComponent((await params).name);
  const d = await loadEntity(name);
  if (!d) notFound();
  const { e, stat, engines, co, queries } = d;
  const self = e.role === "self";
  return (
    <>
      <header className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc({ name })} alt="" width={32} height={32} className="size-8 rounded-md bg-surface-2 object-contain" />
        <h2 className={`text-[24px] font-semibold tracking-[-0.02em] ${self ? "text-accent dark:text-link" : "text-ink"}`}>{e.name}</h2>
        <span className="chip">{ROLE_LABEL[e.role] ?? e.role}</span>
        {e.domains.map((x) => <DomainLink key={x} domain={x} className="text-[14px]" />)}
      </header>
      {(e.notes || e.aliases.length > 0) && (
        <p className="-mt-3 mb-6 max-w-[760px] text-[14px] leading-relaxed text-ink-2">
          {e.notes}{e.notes && e.aliases.length > 0 ? " " : ""}{e.aliases.length > 0 && <span className="text-ink-3">다른 표기: {e.aliases.join(", ")}</span>}
        </p>
      )}

      <StatRow>
        <Stat label="언급률" value={pct(stat.k / stat.n)}><span>10월 측정 답변 {num(stat.n)}개 중 {num(stat.k)}개</span></Stat>
        <Stat label="언급될 때 순위" value={stat.rank == null ? "-" : `${stat.rank.toFixed(1)}번째`} />
        <Stat label="긍정적으로 언급" value={pct(stat.positive)} />
        <Stat label="매일 측정 언급률" value={pct(stat.panel)}><span>최근 7일, Claude{stat.cited ? `, 자사 도메인 인용 ${num(stat.cited)}건` : ""}</span></Stat>
      </StatRow>

      <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-2">
        <Section title="엔진별 언급률">
          <table className="tbl">
            <thead><tr><th>엔진</th><th className="num">언급 답변</th><th className="num">언급률</th></tr></thead>
            <tbody>
              {engines.map((x) => (
                <tr key={x.engine}><td>{valueLabel("engine", x.engine)}</td><td className="num">{num(x.k)}</td><td className="num">{pct(x.k / x.n)}</td></tr>
              ))}
            </tbody>
          </table>
        </Section>
        <Section title="같이 언급된 업체">
          {co.length ? (
            <ul className="divide-y divide-line border-y border-line">
              {co.map((x) => (
                <li key={x.name} className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
                  <EntityLink name={x.name} self={x.role === "self"} />
                  <span className="shrink-0 tabular-nums text-ink-2">{num(x.k)}건</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[14px] text-ink-3">없음</p>}
        </Section>
      </div>

      <Section title="언급된 질문" className="mt-10">
        {queries.length ? (
          <table className="tbl">
            <colgroup><col /><col className="w-[100px]" /></colgroup>
            <thead><tr><th>질문</th><th className="num">언급 답변</th></tr></thead>
            <tbody>
              {queries.map((x) => (
                <tr key={x.query_text}><td className="max-w-0 truncate" title={x.query_text}>{x.query_text}</td><td className="num">{num(x.k)}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="text-[14px] text-ink-3">없음</p>}
      </Section>
    </>
  );
}

export default function Page({ params }: PageProps<"/entities/[name]">) {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">
      <Suspense fallback={<div className="skeleton h-[480px] rounded-lg" />}><Body params={params} /></Suspense>
    </main>
  );
}
