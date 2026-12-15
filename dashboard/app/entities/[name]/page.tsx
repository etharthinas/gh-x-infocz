import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DomainLink, EntityLink } from "@/components/EntityLink";
import { Section, Stat, StatRow } from "@/components/ui";
import { valueLabel } from "@/lib/axes";
import { loadEntity } from "@/lib/entity";
import { logoSrc } from "@/lib/links";
import { ROLE_LABEL } from "@/lib/roles";
import { SortTable } from "@/components/Sort";
import { num, pct } from "@/lib/scope";

export async function generateMetadata({ params }: PageProps<"/entities/[name]">) {
  return { title: decodeURIComponent((await params).name) };
}

async function Body({ params }: { params: PageProps<"/entities/[name]">["params"] }) {
  const name = decodeURIComponent((await params).name);
  const d = await loadEntity(name);
  if (!d) notFound();
  const { e, stat, markets, co, queries } = d;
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
        <Stat label="언급률" value={pct(stat.v)}><span>매일 측정 답변 {num(stat.n)}개 중 {num(stat.k)}개</span></Stat>
        <Stat label="언급될 때 순위" value={stat.rank == null ? "-" : `${stat.rank.toFixed(1)}번째`} />
        <Stat label="긍정적으로 언급" value={pct(stat.positive)} />
        <Stat label="자사 도메인 인용" value={`${num(stat.cited)}건`} />
      </StatRow>

      <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-2">
        <Section title="시장별 언급률">
          <SortTable
            head={[{ label: "시장" }, { label: "언급 답변", className: "num" }, { label: "언급률", className: "num" }]}
            rows={markets.map((x) => ({ key: x.market, cells: [
              { v: valueLabel("market", x.market), c: valueLabel("market", x.market) },
              { v: x.k, c: num(x.k), className: "num" },
              { v: x.v, c: pct(x.v), className: "num" },
            ] }))}
          />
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
          <SortTable
            colgroup={<colgroup><col /><col className="w-[100px]" /></colgroup>}
            head={[{ label: "질문" }, { label: "언급 답변", className: "num" }]}
            rows={queries.map((x) => ({ key: x.query_text, cells: [
              { v: x.query_text, c: <span title={x.query_text}>{x.query_text}</span>, className: "max-w-0 truncate" },
              { v: x.k, c: num(x.k), className: "num" },
            ] }))}
          />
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
