import { ArrowSquareOut } from "@phosphor-icons/react/dist/ssr";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EntityLink } from "@/components/EntityLink";
import { Section, Stat, StatRow } from "@/components/ui";
import { valueLabel } from "@/lib/axes";
import { loadDomain } from "@/lib/entity";
import { logoSrc } from "@/lib/links";
import { num, pct } from "@/lib/scope";

export async function generateMetadata({ params }: PageProps<"/domains/[domain]">) {
  return { title: decodeURIComponent((await params).domain) };
}

function Bars({ rows }: { rows: { label: string; k: number }[] }) {
  const max = Math.max(...rows.map((r) => r.k), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[120px_minmax(0,1fr)_56px] items-center gap-3 text-[14px]">
          <span className="truncate text-ink-2">{r.label}</span>
          <span className="h-1.5 rounded-full bg-surface-2"><span className="block h-full rounded-full bg-accent" style={{ width: `${(r.k / max) * 100}%` }} /></span>
          <span className="text-right tabular-nums text-ink-2">{num(r.k)}</span>
        </li>
      ))}
    </ul>
  );
}

async function Body({ params }: { params: PageProps<"/domains/[domain]">["params"] }) {
  const domain = decodeURIComponent((await params).domain);
  const d = await loadDomain(domain);
  if (!d) notFound();
  const { owner, stat, engines, genres, pages, co } = d;
  return (
    <>
      <header className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc({ domain })} alt="" width={32} height={32} className="size-8 rounded-md bg-surface-2 object-contain" />
        <h2 className="text-[24px] font-semibold tracking-[-0.02em] text-ink">{domain}</h2>
        {owner && <EntityLink name={owner.name} self={owner.role === "self"} className="text-[14px]" />}
        <a href={`https://${domain}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] text-ink-3 hover:text-ink">사이트 열기 <ArrowSquareOut size={12} /></a>
      </header>

      <StatRow>
        <Stat label="인용" value={`${num(stat.k)}건`}><span>답변 {num(stat.r)}개, 질문 {num(stat.q)}개</span></Stat>
        <Stat label="평균 인용 위치" value={stat.pos == null ? "-" : `${stat.pos.toFixed(1)}번째`} />
        <Stat label="인용될 때 인포시즈 언급률" value={pct(stat.v)} />
        <Stat label="상위 3번째 안에 인용" value={pct(stat.top3)} />
      </StatRow>

      <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-3">
        <Section title="엔진별 인용"><Bars rows={engines.map((x) => ({ label: valueLabel("engine", x.engine), k: x.k }))} /></Section>
        <Section title="글 장르"><Bars rows={genres.slice(0, 8).map((x) => ({ label: valueLabel("genre", x.genre ?? "__null"), k: x.k }))} /></Section>
        <Section title="같이 언급된 업체">
          {co.length ? (
            <ul className="divide-y divide-line border-y border-line">
              {co.map((x) => (
                <li key={x.name} className="flex items-center justify-between gap-4 py-2 text-[14px]">
                  <EntityLink name={x.name} self={x.role === "self"} />
                  <span className="shrink-0 tabular-nums text-ink-2">{num(x.k)}건</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[14px] text-ink-3">없음</p>}
        </Section>
      </div>

      <Section title="많이 인용된 페이지" className="mt-10">
        <table className="tbl">
          <colgroup><col /><col className="w-[90px]" /></colgroup>
          <thead><tr><th>페이지</th><th className="num">인용</th></tr></thead>
          <tbody>
            {pages.map((p) => (
              <tr key={p.url}>
                <td className="max-w-0">
                  <a href={p.url} target="_blank" rel="noreferrer" className="block truncate text-ink hover:underline" title={p.url}>{p.title || p.url}</a>
                  <span className="block truncate text-[12px] text-ink-3">{p.url.replace(/^https?:\/\//, "")}</span>
                </td>
                <td className="num">{num(p.k)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </>
  );
}

export default function Page({ params }: PageProps<"/domains/[domain]">) {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">
      <Suspense fallback={<div className="skeleton h-[480px] rounded-lg" />}><Body params={params} /></Suspense>
    </main>
  );
}
