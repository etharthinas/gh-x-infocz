"use client";
import { ArrowLeft, ArrowSquareOut, X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { valueLabel, type Filters } from "@/lib/axes";
import { DomainLink, EntityLink } from "@/components/EntityLink";

type Case = {
  response_id: number; engine: string; run_no: number; market: string; stage: string; mentioned: boolean;
  infocz_rank: number | null; own_cited: boolean; self_stance: string | null; domains: string[] | null; query_text: string;
};
type Detail = Case & {
  model: string | null; executed_at: string; response_text: string | null; self_sentiment: string | null; accuracy: string | null;
  citations: { position: number; url: string; title: string | null; domain: string; is_infocz: boolean; format: string | null; publisher: string | null; brand_role: string | null }[];
  mentions: { name: string; role: string; rank: number | null; sentiment: string | null; stance: string | null }[];
};

const HL = /(인포시즈|infocz|인포씨즈)/gi;

function Highlight({ text }: { text: string }) {
  return (
    <>
      {text.split(HL).map((part, i) => (i % 2 ? <mark key={i} className="rounded-sm bg-mark px-0.5 text-ink">{part}</mark> : part))}
    </>
  );
}

function Tag({ children, tone = "plain" }: { children: React.ReactNode; tone?: "plain" | "accent" }) {
  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium ${tone === "accent" ? "bg-accent-soft text-accent" : "bg-surface-2 text-ink-2"}`}>
      {children}
    </span>
  );
}

export function CaseDrawer({ title, filters, onClose, panel }: { title: string; filters: Filters; onClose: () => void; panel?: boolean }) {
  const [onlyMentioned, setOnlyMentioned] = useState(false);
  const [rows, setRows] = useState<Case[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loadedKey, setLoadedKey] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const f = onlyMentioned ? { ...filters, mentioned: ["true"] } : filters;
  const fKey = JSON.stringify(f);

  const reqKey = `${fKey}#${page}`;
  const loading = loadedKey !== reqKey;
  useEffect(() => {
    const ac = new AbortController();
    fetch(`/api/cases?f=${encodeURIComponent(fKey)}&page=${page}${panel ? "&src=panel" : ""}`, { signal: ac.signal })
      .then((r) => r.json())
      .then((d) => {
        setRows((prev) => (page === 0 ? d.rows : [...prev, ...d.rows]));
        setTotal(d.total);
        setLoadedKey(`${fKey}#${page}`);
      })
      .catch(() => {});
    return () => ac.abort();
  }, [fKey, page]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (detail ? setDetail(null) : onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, onClose]);

  const open = (id: number) => {
    setDetailLoading(true);
    fetch(`/api/response/${id}`).then((r) => r.json()).then((d) => { setDetail(d); setDetailLoading(false); });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <button aria-label="닫기" onClick={onClose} className="fade-in absolute inset-0 bg-ink/20" />
      <aside role="dialog" aria-modal="true" className="pop-in relative flex max-h-[min(860px,calc(100dvh-2rem))] w-full max-w-[760px] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          {detail ? (
            <button onClick={() => setDetail(null)} className="mt-0.5 rounded-md p-1 text-ink-2 hover:bg-surface-2" aria-label="목록으로">
              <ArrowLeft size={18} />
            </button>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-ink-3">{detail ? "답변 원문" : "해당 답변"}</p>
            <h2 className="mt-0.5 truncate text-[15px] font-semibold">{detail ? detail.query_text : title}</h2>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-ink-2 hover:bg-surface-2" aria-label="닫기">
            <X size={18} />
          </button>
        </div>

        {detail ? (
          <div className="flex-1 overflow-y-auto px-5 py-5">
            <div className="flex flex-wrap gap-1.5">
              <Tag>{valueLabel("engine", detail.engine)}{detail.model ? `, ${detail.model}` : ""}</Tag>
              <Tag>{valueLabel("market", detail.market)}</Tag>
              <Tag>{valueLabel("stage", detail.stage)}</Tag>
              <Tag>{detail.run_no}회차, {new Date(detail.executed_at).toLocaleDateString("ko-KR")}</Tag>
              {detail.mentioned && <Tag tone="accent">인포시즈 언급{detail.infocz_rank ? ` ${detail.infocz_rank}번째` : ""}</Tag>}
              {detail.self_stance && <Tag tone="accent">{valueLabel("self_stance", detail.self_stance)}, {valueLabel("self_sentiment", detail.self_sentiment ?? "")}</Tag>}
              {detail.own_cited && <Tag tone="accent">자사 페이지 인용</Tag>}
            </div>

            {detail.mentions.length > 0 && (
              <section className="mt-6">
                <h3 className="text-xs font-medium text-ink-3">답변에 나온 회사</h3>
                <p className="mt-2 flex flex-wrap gap-1.5">
                  {detail.mentions.map((m) => (
                    <span key={m.name} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] ${m.role === "self" ? "bg-accent-soft" : "bg-surface-2"}`}>
                      {m.rank ? <span className="tabular-nums text-ink-3">{m.rank}</span> : null}
                      <EntityLink name={m.name} self={m.role === "self"} />
                    </span>
                  ))}
                </p>
              </section>
            )}

            <section className="mt-6">
              <h3 className="text-xs font-medium text-ink-3">답변</h3>
              <div className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed text-ink">
                {detail.response_text === null ? <span className="text-ink-3">답변 원문을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</span> : <Highlight text={detail.response_text} />}
              </div>
            </section>

            <section className="mt-8">
              <h3 className="text-xs font-medium text-ink-3">인용 출처 {detail.citations.length}개</h3>
              <ol className="mt-2 divide-y divide-line">
                {detail.citations.map((c) => (
                  <li key={c.position} className="flex gap-3 py-2.5">
                    <span className="w-5 shrink-0 pt-0.5 text-right text-xs tabular-nums text-ink-3">{c.position}</span>
                    <div className="min-w-0 flex-1">
                      <a href={c.url} target="_blank" rel="noreferrer" className="group flex items-center gap-1 text-[13px] text-ink hover:text-accent">
                        <span className="truncate">{c.title || c.url}</span>
                        <ArrowSquareOut size={12} className="shrink-0 opacity-0 group-hover:opacity-100" />
                      </a>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
                        <DomainLink domain={c.domain} className="text-ink-3" />
                        {c.is_infocz && <Tag tone="accent">인포시즈</Tag>}
                        {c.format && <Tag>{valueLabel("format", c.format)}</Tag>}
                        {c.publisher && <Tag>{valueLabel("publisher", c.publisher)}</Tag>}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-5 py-3 text-xs text-ink-2">
              <span className="tabular-nums">{loading && page === 0 ? "불러오는 중" : `답변 ${total.toLocaleString("ko-KR")}건`}</span>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={onlyMentioned} onChange={(e) => { setOnlyMentioned(e.target.checked); setPage(0); }} className="accent-[var(--accent)]" />
                인포시즈 언급만
              </label>
            </div>
            <ul className={`flex-1 overflow-y-auto px-2 pb-6 ${detailLoading ? "opacity-60" : ""}`}>
              {loading && page === 0
                ? Array.from({ length: 6 }, (_, i) => <li key={i} className="skeleton mx-3 my-2 h-16 rounded-lg" />)
                : rows.map((r) => (
                    <li key={r.response_id}>
                      <button onClick={() => open(r.response_id)} className="w-full rounded-lg px-3 py-3 text-left transition hover:bg-surface-2 active:scale-[0.99]">
                        <p className="line-clamp-2 text-[14px] leading-snug text-ink">{r.query_text}</p>
                        <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
                          <span>{valueLabel("engine", r.engine)}, {valueLabel("stage", r.stage)}, {r.run_no}회차</span>
                          {r.mentioned && <Tag tone="accent">언급{r.infocz_rank ? ` ${r.infocz_rank}번째` : ""}</Tag>}
                          {r.own_cited && <Tag tone="accent">자사 인용</Tag>}
                          {r.domains?.map((d) => <Tag key={d}>{d}</Tag>)}
                        </p>
                      </button>
                    </li>
                  ))}
              {!loading && rows.length === 0 && <li className="py-16 text-center text-sm text-ink-3">해당하는 답변이 없어요.</li>}
              {rows.length < total && (
                <li className="px-3 pt-2">
                  <button onClick={() => setPage((p) => p + 1)} disabled={loading} className="w-full rounded-lg border border-line py-2 text-sm text-ink-2 hover:bg-surface-2">
                    {loading ? "불러오는 중" : "더 보기"}
                  </button>
                </li>
              )}
            </ul>
          </>
        )}
      </aside>
    </div>
  );
}
