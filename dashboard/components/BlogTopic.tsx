"use client";
import Link from "next/link";
import { ChannelIcon } from "@/components/ChannelIcon";
import { InblogPanel } from "@/components/InblogPanel";
import { emptyInblog, h1Of, normalizeInblog, type Inblog } from "@/lib/blog/inblog";
import { INBLOG_AUTHORS, INBLOG_DEFAULT_AUTHOR } from "@/lib/blog/inblog-config";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Check } from "@/lib/blog/check";
import { verifyFlags } from "@/lib/blog/check";

// n번째 [확인 필요] 표시로 스크롤하고 잠깐 강조한다
function jumpToFlag(i: number) {
  const el = document.querySelectorAll<HTMLElement>("mark.verify-flag")[i];
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("verify-flag-on");
  setTimeout(() => el.classList.remove("verify-flag-on"), 1600);
}
import type { Trace } from "@/lib/blog/guide-items";
import { draftBlocks, renderMd } from "@/lib/blog/md";
import { CHANNEL_LABEL, REVIEW_LABEL, type Channel, type Review, type TopicSpec } from "@/lib/blog/types";

const DERIVE_LABEL: Record<Channel, string> = { blog_en: "영문으로", blog_ko: "국문으로", naver: "네이버 블로그용", linkedin: "LinkedIn용" };
import { pct } from "@/lib/scope";
import { valueLabel } from "@/lib/axes";
import { segmentHref } from "@/lib/links";
import { TYPE } from "./Blog";

type Draft = {
  id: string; channel: Channel; version: number; parent_id: string | null; body_md: string | null;
  sources: { url: string; title: string }[]; feedback: string | null; checks: Check[]; notes: string | null;
  status: "writing" | "ready" | "approved" | "failed"; error: string | null; created_at: string; updated_at: string;
  trace: Trace | null; fixed: boolean; review: Review | null; manual: boolean; published_url: string | null; published_at: string | null;
  inblog: Inblog | null; inblog_post_id: string | null; inblog_synced_at: string | null;
};
type Data = { topic: { id: string; status: string; spec: TopicSpec; error: string | null }; drafts: Draft[]; segment: { rate: number; n: number } | null; inblog_api?: boolean };
const ORDER: Channel[] = ["blog_ko", "blog_en", "naver", "linkedin"];
const DSTATUS = { writing: "작성 중", ready: "검토할 초안", approved: "발행 대기", failed: "실패" };

export function BlogTopic({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(0);

  const [busy, setBusy] = useState(false);
  const [pubUrl, setPubUrl] = useState("");
  const [showTrace, setShowTrace] = useState(false);
  // 가이드 반영 분석 요청 후 결과가 올 때까지(최대 3분) 폴링한다
  const [tracing, setTracing] = useState<{ id: string; until: number } | null>(null);

  const load = useCallback(async (): Promise<Data | null> => {
    try {
      const r = await fetch(`/api/blog/topics/${id}`);
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErr(j?.error ?? "불러오지 못했습니다"); return null; }
      setErr(null); setNow(Date.now()); setData(j);
      return j as Data;
    } catch { setErr("네트워크 오류"); return null; }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const waitTrace = tracing && now < tracing.until && !data?.drafts.find((d) => d.id === tracing.id)?.trace;
    if (!data?.drafts.some((d) => d.status === "writing") && !waitTrace) return;
    const h = setInterval(load, 5000);
    return () => clearInterval(h);
  }, [data, load, tracing, now]);

  const channels = useMemo(() => ORDER.filter((c) => data?.drafts.some((d) => d.channel === c)), [data]);
  const ch = channel ?? channels[0] ?? null;
  const versions = data?.drafts.filter((d) => d.channel === ch) ?? [];
  const draft = versions.find((d) => d.id === draftId) ?? versions[versions.length - 1] ?? null;

  async function post(action: object, target = draft?.id) {
    setErr(null); setBusy(true);
    try {
      const r = await fetch(`/api/blog/drafts/${target}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(action) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? "요청 실패"); await load(); return false; }
      const fresh = await load();
      if (j.warning) setErr(j.warning);
      if (j.draft_id) {
        const nid = String(j.draft_id);
        const d = fresh?.drafts.find((x) => x.id === nid);
        if (d) setChannel(d.channel);
        setDraftId(nid);
      }
      return true;
    } catch { setErr("요청 실패"); return false; }
    finally { setBusy(false); }
  }

  if (!data) return err ? <div><p role="alert" className="text-red-600 dark:text-red-400">{err}</p><button onClick={load} className="mt-3 btn btn-line">다시 불러오기</button></div> : <p className="text-ink-2">불러오는 중…</p>;
  const s = data.topic.spec;
  const isOriginal = draft && (draft.channel === "blog_ko" || draft.channel === "blog_en");
  const stuck = draft?.status === "writing" && now - new Date(draft.updated_at).getTime() > 6 * 60_000;
  const derived = (c: Channel) => data.drafts.some((d) => d.channel === c);

  const panel = "border-t border-line pt-5 font-sans text-[13px] leading-relaxed text-ink";
  const ready = draft && (draft.status === "ready" || draft.status === "approved");

  // 인블로그 작성자, 임시 저장, 발행: 어떤 상태든 오른쪽 위에 보이고, 못 쓰는 때는 이유를 띄운다
  const ib = normalizeInblog(draft?.inblog);
  const canEdit = !!(draft?.body_md && isOriginal && ready && !draft.published_url);
  const author = ib?.author ?? INBLOG_DEFAULT_AUTHOR;
  const blocked = !draft || !draft.body_md ? "초안이 아직 없어요"
    : !isOriginal ? "인블로그에는 국문, 영문 원본만 올라가요"
    : !ready ? "초안이 다 쓰이면 쓸 수 있어요"
    : !data.inblog_api ? "인블로그 API 키가 설정되지 않았어요"
    : !ib?.title || !ib.slug ? "아래 인블로그 항목에서 제목과 슬러그를 먼저 채워 주세요"
    : null;
  const publishInblog = async () => {
    if (!draft || !ib) return;
    if (!window.confirm(`blog.infocz.ai에 바로 발행할까요?\n\n${ib.title}\n작성자 ${author}`)) return;
    await post({ action: "inblog_publish" });
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 pt-4 font-sans text-[13px]">
        {draft?.inblog_synced_at && !draft.published_url && (
          <span className="text-ink-3">임시 저장 {new Date(draft.inblog_synced_at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
        )}
        <label className="flex items-center gap-1.5 text-ink-3">
          작성자
          <select value={author} disabled={!canEdit || busy} aria-label="인블로그 작성자"
            onChange={(e) => draft?.body_md && post({ action: "inblog", inblog: { ...(ib ?? { ...emptyInblog(), title: h1Of(draft.body_md) }), author: e.target.value } })}
            className="cursor-pointer bg-transparent pr-1 font-medium text-ink outline-none hover:text-accent disabled:cursor-default disabled:opacity-50">
            {Object.keys(INBLOG_AUTHORS).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        {draft?.published_url ? (
          <a href={draft.published_url} target="_blank" rel="noreferrer" className="btn btn-line">발행된 글 보기</a>
        ) : (
          <>
            <span title={blocked ?? undefined}>
              <button type="button" disabled={!!blocked || busy} onClick={() => post({ action: "inblog_push" })} className="btn btn-line">
                {draft?.inblog_post_id ? "임시 저장 갱신" : "임시 저장"}
              </button>
            </span>
            <span title={blocked ?? undefined}>
              <button type="button" disabled={!!blocked || busy} onClick={publishInblog} className="btn btn-primary">발행</button>
            </span>
          </>
        )}
      </div>
      {err && <p role="alert" className="mt-4 text-[14px] text-red-600 dark:text-red-400">{err}</p>}
      <div className="mt-6 grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,720px)_280px] xl:justify-center">
        {/* 글 영역: blog.infocz.ai 글 화면처럼 보이게 한다 */}
        <section className="min-w-0">
          {data.drafts.length === 0 ? (
            <p className="text-ink-2">초안이 없습니다. 목록에서 주제를 승인하면 작성이 시작됩니다.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1 font-sans">
                {channels.map((c) => (
                  <button key={c} onClick={() => { setChannel(c); setDraftId(null); }}
                    className={`rounded-lg px-3 py-1.5 text-[13px] transition-colors ${c === ch ? "bg-surface-2 font-medium text-ink" : "text-ink-2 hover:text-ink"}`}>
                    <span className="inline-flex items-center gap-1.5"><ChannelIcon channel={c} />{CHANNEL_LABEL[c]}</span>
                  </button>
                ))}
                <select value={draft?.id ?? ""} onChange={(e) => setDraftId(e.target.value)} className="field ml-auto pr-7" aria-label="버전">
                  {versions.map((v) => <option key={v.id} value={v.id}>v{v.version} {v.published_url ? "발행됨" : DSTATUS[v.status]}{v.manual ? ", 직접 수정" : ""}</option>)}
                </select>
              </div>
              {draft?.feedback && <p className="mt-3 rounded-lg bg-surface-2 px-3 py-2 font-sans text-[13px] text-ink-2">이 버전의 수정 요청: {draft.feedback}</p>}
              {draft && (
                <div className="mt-10 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
                  <span className="chip text-[12px]"><ChannelIcon channel={draft.channel} />{CHANNEL_LABEL[draft.channel]}</span>
                  <span className="chip text-[12px]">{TYPE[s.type]}</span>
                  <span className="ml-1 tabular-nums">v{draft.version} {DSTATUS[draft.status]}</span><span className="tabular-nums">{new Date(draft.updated_at).toLocaleDateString("ko-KR")}</span>
                </div>
              )}
              <div className="mt-6">
                {draft?.status === "writing" && !stuck && <p className="text-ink-2">{!isOriginal ? "작성 중입니다. 1~3분 걸립니다." : !draft.parent_id && !draft.notes ? "조사 중 (웹 검색, 최대 4~5분)" : "집필 중 (2~4분)"}{draft.body_md && ", 점검 보완·가이드 분석 중"}</p>}
                {(draft?.status === "failed" || stuck) && (
                  <div><p className="text-red-600 dark:text-red-400">{stuck ? "6분 넘게 응답이 없습니다. 다시 시도할 수 있습니다." : `실패: ${draft?.error}`}</p>
                    <button disabled={busy} onClick={() => post({ action: "retry" })} className="mt-3 btn btn-line">다시 시도</button></div>
                )}
                {draft?.body_md && draft.status !== "writing" && (showTrace && draft.trace ? <TraceView body={draft.body_md} trace={draft.trace} />
                  : <article className="prose-blog" dangerouslySetInnerHTML={{ __html: renderMd(draft.body_md, draft.inblog?.description) }} />)}
              </div>
              {ready && isOriginal && draft.body_md && (
                <InblogPanel key={draft.id} draft={{ ...draft, body_md: draft.body_md }} busy={busy} onError={setErr}
                  onSave={(inblog) => post({ action: "inblog", inblog })} />
              )}
              {draft?.notes && (
                <details className={`mt-10 ${panel}`}>
                  <summary className="cursor-pointer font-semibold">조사 메모</summary>
                  <div className="prose-blog mt-3" dangerouslySetInnerHTML={{ __html: renderMd(draft.notes) }} />
                </details>
              )}
            </>
          )}
        </section>

        {/* 작업 패널: 대시보드 스타일 */}
        <aside className="space-y-4 xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)] xl:self-start xl:overflow-y-auto">
          <div className={panel}>
            <p className="text-[12px] text-ink-3">주제</p>
            <h1 className="mt-1 text-[15px] font-semibold leading-snug">{s.title}</h1>
            {/* 어디서 나온 주제인지: 현황의 그 구간 칸을 연 채로 */}
            {s.market && s.stage && (
              <Link href={segmentHref(s.market, s.stage)} className="mt-1.5 block text-[12px] text-ink-2 hover:text-ink hover:underline">
                {valueLabel("market", s.market)} {valueLabel("stage", s.stage)} 구간{data.segment && <>, 매일 측정 언급 <span className="tabular-nums">{pct(data.segment.rate)}</span></>}
              </Link>
            )}
            <p className="mt-2 text-ink-2">{s.rationale}</p>
            <Link href={`/blog/${id}/process`} className="mt-3 inline-block font-medium text-accent hover:underline">작성 과정 보기 →</Link>
            <details className="mt-3 text-ink-2">
              <summary className="cursor-pointer">주제 상세 (질의, 개요, 필요한 팩트)</summary>
              <div className="mt-2 space-y-3">
                <div><b className="text-ink">근거 질의</b><ul className="mt-1 list-disc pl-4">{s.queries.map((q) => <li key={q}>{q}</li>)}</ul></div>
                <div><b className="text-ink">개요</b><ol className="mt-1 list-decimal pl-4">{s.outline.map((q) => <li key={q}>{q}</li>)}</ol></div>
                <div><b className="text-ink">필요한 팩트</b><ul className="mt-1 list-disc pl-4">{s.facts_needed.map((q) => <li key={q}>{q}</li>)}</ul></div>
                {s.brief && <div><b className="text-ink">올린 자료 요약</b><p className="mt-1 whitespace-pre-wrap">{s.brief}</p></div>}
              </div>
            </details>
          </div>

          {ready && (
            <div className={`${panel} space-y-5`}>
              {/* 할 일: 상태에 따라 다음 한 단계만 크게. 검토(확인할 곳, 승인) → 발행 주소 → 성과 */}
              {draft.published_url ? (
                <div>
                  <p className="font-medium text-ink">발행됨</p>
                  <a href={draft.published_url} target="_blank" rel="noreferrer" className="mt-1 block break-all text-accent underline">{draft.published_url}</a>
                  <Impact id={draft.id} />
                  <button disabled={busy} onClick={() => post({ action: "unpublish" })} className="btn-text mt-2">발행 기록 지우기</button>
                </div>
              ) : draft.status === "approved" ? (
                <form onSubmit={async (e) => { e.preventDefault(); if (await post({ action: "publish", url: pubUrl })) setPubUrl(""); }}>
                  <label htmlFor="pub" className="font-medium text-ink">발행한 주소</label>
                  <div className="mt-2 flex gap-2">
                    <input id="pub" value={pubUrl} onChange={(e) => setPubUrl(e.target.value)} placeholder="https://blog.infocz.ai/…" className="field min-w-0 flex-1" />
                    <button disabled={busy || !pubUrl.trim()} className="btn btn-primary">발행</button>
                  </div>
                </form>
              ) : draft.status === "ready" && (() => {
                const n = verifyFlags(draft.body_md ?? "").length;
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    {n > 0 && <button onClick={() => jumpToFlag(0)} className="btn btn-line text-amber-700 dark:text-amber-400">확인할 곳 {n}</button>}
                    <button disabled={busy} onClick={() => post({ action: "approve" })} className="btn btn-primary">이 버전 승인</button>
                  </div>
                );
              })()}
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                <button onClick={async () => { try { await navigator.clipboard.writeText(draft.body_md ?? ""); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setErr("복사 실패"); } }}
                  className="btn-text">{copied ? "복사됨" : "마크다운 복사"}</button>
                <Link href={`/blog/write/${draft.id}`} className="btn-text">직접 수정</Link>
                {isOriginal && <a href="#inblog" className="btn-text">인블로그 항목</a>}
              </div>
              {isOriginal && (draft.status === "ready" || draft.status === "approved") && (
                <div>
                  <p className="mb-2 font-medium text-ink">다른 매체로 다시 쓰기</p>
                  <div className="flex flex-wrap gap-2">
                    {([draft.channel === "blog_ko" ? "blog_en" : "blog_ko", "naver", "linkedin"] as const).map((c) => (
                      <button key={c} disabled={busy} onClick={() => post({ action: "derive", channel: c })}
                        className="btn btn-line">
                        <span className="inline-flex items-center gap-1.5"><ChannelIcon channel={c} />{DERIVE_LABEL[c]}{derived(c) && " (다시)"}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                {draft.trace ? (
                  <label className="flex items-center gap-1.5 text-ink-2"><input type="checkbox" checked={showTrace} onChange={(e) => setShowTrace(e.target.checked)} /> 가이드 반영 보기</label>
                ) : tracing?.id === draft.id && now < tracing.until ? (
                  <span className="text-ink-2">가이드 반영 분석 중 (1분 안팎)</span>
                ) : (
                  <button disabled={busy} onClick={async () => { if (await post({ action: "trace" })) setTracing({ id: draft.id, until: Date.now() + 3 * 60_000 }); }}
                    className="btn btn-line">가이드 반영 분석</button>
                )}
              </div>
              {draft.review && (draft.review.summary || draft.review.issues.length > 0) && (
                <div>
                  <h2 className="font-semibold">편집 검토</h2>
                  {draft.review.summary && <p className="mt-2 text-ink-2">{draft.review.summary}</p>}
                  {draft.review.issues.length > 0 && (
                    <>
                      <ul className="mt-2 space-y-1.5">
                        {draft.review.issues.map((x, i) => (
                          <li key={i} className="text-ink-2"><span className="mr-1.5 text-ink">{REVIEW_LABEL[x.kind]}</span>{x.where}: {x.problem}</li>
                        ))}
                      </ul>
                      <p className="mt-1 text-[12px] text-ink-3">{draft.review.error ? "고쳐 쓰기에 실패해 진단만 남겼어요." : "위 문제를 고쳐 다시 쓴 본문이에요."}</p>
                    </>
                  )}
                </div>
              )}
              <div>
                <h2 className="font-semibold">점검</h2>
                <ul className="mt-2 space-y-1">
                  {draft.checks.map((c) => (
                    <li key={c.key} className={c.ok ? "text-ink-2" : "text-red-600 dark:text-red-400"}>{c.ok ? "✓" : "✕"} {c.label} {c.detail && <span className="text-ink-2">{c.detail}</span>}</li>
                  ))}
                  {(() => {
                    const flags = verifyFlags(draft.body_md ?? "");
                    return (
                      <li className={flags.length ? "text-amber-700 dark:text-amber-400" : "text-ink-2"}>
                        확인할 곳 {flags.length}
                        {flags.length > 0 && (
                          <ol className="mt-1 space-y-1">
                            {flags.map((f, i) => (
                              <li key={i}>
                                <button onClick={() => jumpToFlag(i)} className="text-left underline decoration-dotted underline-offset-2 hover:text-ink">{i + 1}. {f.replace(/^\[|\]$/g, "")}</button>
                              </li>
                            ))}
                          </ol>
                        )}
                      </li>
                    );
                  })()}
                </ul>
                <div className="mt-2 flex flex-wrap gap-2">
                  {draft.checks.some((c) => !c.ok) && (
                    <button disabled={busy} onClick={() => post({ action: "fix" })} className="btn btn-line">점검 항목 고치기</button>
                  )}
                  {(draft.status === "ready" || draft.status === "approved") && (
                    <button disabled={busy} onClick={() => post({ action: "refresh" })} className="btn btn-line"
                      title="지금 작성 가이드·팩트 시트로 새 버전을 만듭니다. 원본은 편집 검토까지 합니다">새 기준으로 다시 쓰기</button>
                  )}
                </div>
              </div>
              <form onSubmit={async (e) => { e.preventDefault(); if (await post({ action: "revise", feedback })) setFeedback(""); }}>
                <label htmlFor="fb" className="font-semibold">수정 요청</label>
                <textarea id="fb" value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={5} maxLength={2000}
                  placeholder="예: 도입 문단을 줄이고, 비교 표에 도입 기간 행을 추가해줘"
                  className="mt-2 w-full rounded-lg bg-surface-2 p-2.5 outline-none focus:ring-1 focus:ring-ink-3" />
                <button disabled={busy || !feedback.trim()} className="mt-2 btn btn-line">새 버전 만들기</button>
              </form>
              {draft.sources.length > 0 && (
                <div><h2 className="font-semibold">출처</h2>
                  <ul className="mt-2 space-y-1">{draft.sources.map((x) => <li key={x.url} className="break-all">{/^https?:\/\//i.test(x.url) ? <a href={x.url} target="_blank" rel="noreferrer" className="text-accent underline">{x.title}</a> : x.title}</li>)}</ul></div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

// 블록마다 따른 가이드 항목 번호를 옆에(좁은 화면에서는 아래에) 붙인다. 블록 번호는 추적 때와 같은 draftBlocks 기준
function TraceView({ body, trace }: { body: string; trace: Trace }) {
  const text = new Map(trace.items.map((x) => [x.id, x.text]));
  const byBlock = new Map(trace.blocks.map((b) => [b.i, b]));
  return (
    <div>
      {draftBlocks(body).map((block, i) => {
        const t = byBlock.get(i);
        return (
          <div key={i} className="trace-row md:grid md:grid-cols-[minmax(0,1fr)_120px] md:gap-4">
            <div className="prose-blog min-w-0" dangerouslySetInnerHTML={{ __html: renderMd(block) }} />
            {t && (
              // 배지를 누르면(터치 포함) 이유와 항목 링크가 펼쳐진다. 가이드 항목은 펼친 목록의 링크로 연다
              <details className="-mt-2 mb-4 text-[12px] leading-snug md:mt-1 md:mb-0">
                <summary className="flex cursor-pointer list-none flex-wrap gap-1 [&::-webkit-details-marker]:hidden" title={t.why}>
                  {t.ids.map((id) => (
                    <span key={id} title={text.get(id)} className="rounded bg-accent-soft px-1.5 py-0.5 font-medium text-accent hover:ring-1 hover:ring-accent">{id}</span>
                  ))}
                </summary>
                <div className="mt-1.5 space-y-1 text-ink-2">
                  {t.why && <p>{t.why}</p>}
                  {t.ids.map((id) => (
                    <a key={id} href={`/blog/guide#g-${id}`} className="block text-accent underline underline-offset-2">{id}, {text.get(id)}</a>
                  ))}
                </div>
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}

type ImpactData = { since: string; days: number; cites: number; answers: number; before: number | null; after: number | null };

// 발행한 글의 성과: 발행 뒤 매일 측정에서 이 주소가 인용된 횟수, 이 글 구간의 언급률 전후
function Impact({ id }: { id: string }) {
  const [d, setD] = useState<ImpactData | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/blog/drafts/${id}/impact`).then((r) => (r.ok ? r.json() : null)).then((j) => live && setD(j), () => {});
    return () => { live = false; };
  }, [id]);
  if (!d) return null;
  return (
    <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3">
      <div><dt className="text-[12px] text-ink-3">AI 답변 인용</dt><dd className="mt-0.5 text-[17px] font-semibold tabular-nums">{d.cites}번</dd><dd className="text-[12px] text-ink-3">발행 뒤 {d.days}일</dd></div>
      <div><dt className="text-[12px] text-ink-3">이 구간 언급률</dt><dd className="mt-0.5 text-[17px] font-semibold tabular-nums">{d.after == null ? "-" : pct(d.after)}</dd><dd className="text-[12px] text-ink-3">발행 전 {d.before == null ? "-" : pct(d.before)}</dd></div>
    </dl>
  );
}
