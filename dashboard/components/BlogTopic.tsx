"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Check } from "@/lib/blog/check";
import { verifyCount } from "@/lib/blog/check";
import { renderMd } from "@/lib/blog/md";
import { CHANNEL_LABEL, type Channel, type TopicSpec } from "@/lib/blog/types";

type Draft = {
  id: string; channel: Channel; version: number; parent_id: string | null; body_md: string | null;
  sources: { url: string; title: string }[]; feedback: string | null; checks: Check[]; notes: string | null;
  status: "writing" | "ready" | "approved" | "failed"; error: string | null; created_at: string; updated_at: string;
};
type Data = { topic: { id: string; status: string; spec: TopicSpec; error: string | null }; drafts: Draft[] };
const ORDER: Channel[] = ["blog_ko", "blog_en", "naver", "linkedin"];
const DSTATUS = { writing: "작성 중", ready: "검토 대기", approved: "승인됨", failed: "실패" };

export function BlogTopic({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(0);

  const [busy, setBusy] = useState(false);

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
    if (!data?.drafts.some((d) => d.status === "writing")) return;
    const h = setInterval(load, 5000);
    return () => clearInterval(h);
  }, [data, load]);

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

  if (!data) return err ? <div><p role="alert" className="text-red-600 dark:text-red-400">{err}</p><button onClick={load} className="mt-3 rounded-lg px-3 py-1.5 text-[13px] ring-1 ring-line">다시 불러오기</button></div> : <p className="text-ink-2">불러오는 중…</p>;
  const s = data.topic.spec;
  const isOriginal = draft && (draft.channel === "blog_ko" || draft.channel === "blog_en");
  const stuck = draft?.status === "writing" && now - new Date(draft.updated_at).getTime() > 6 * 60_000;
  const derived = (c: Channel) => data.drafts.some((d) => d.channel === c);

  return (
    <div>
      <Link href="/blog" className="text-[13px] text-ink-2 hover:text-ink">← 블로그</Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{s.title}</h1>
      <p className="mt-2 max-w-[72ch] text-[14px] leading-relaxed text-ink-2">{s.rationale}</p>
      <details className="mt-3 text-[13px] text-ink-2">
        <summary className="cursor-pointer">주제 상세 (질의, 개요, 필요한 팩트)</summary>
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          <div><b className="text-ink">근거 질의</b><ul className="mt-1 list-disc pl-4">{s.queries.map((q) => <li key={q}>{q}</li>)}</ul></div>
          <div><b className="text-ink">개요</b><ol className="mt-1 list-decimal pl-4">{s.outline.map((q) => <li key={q}>{q}</li>)}</ol></div>
          <div><b className="text-ink">필요한 팩트</b><ul className="mt-1 list-disc pl-4">{s.facts_needed.map((q) => <li key={q}>{q}</li>)}</ul></div>
        </div>
        {s.brief && <div className="mt-3"><b className="text-ink">올린 자료 요약 (brief)</b><p className="mt-1 whitespace-pre-wrap">{s.brief}</p></div>}
      </details>
      {err && <p role="alert" className="mt-4 text-[14px] text-red-600 dark:text-red-400">{err}</p>}

      {data.drafts.length === 0 ? (
        <p className="mt-8 text-ink-2">초안이 없습니다. 목록에서 주제를 승인하면 작성이 시작됩니다.</p>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
          <section className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {channels.map((c) => (
                <button key={c} onClick={() => { setChannel(c); setDraftId(null); }}
                  className={`rounded-lg px-3 py-1.5 text-[13px] ${c === ch ? "bg-surface font-medium text-ink ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}>
                  {CHANNEL_LABEL[c]}
                </button>
              ))}
              <select value={draft?.id ?? ""} onChange={(e) => setDraftId(e.target.value)} className="ml-auto rounded-lg border border-line bg-surface px-2 py-1 text-[13px]" aria-label="버전">
                {versions.map((v) => <option key={v.id} value={v.id}>v{v.version} · {DSTATUS[v.status]}</option>)}
              </select>
            </div>
            {draft?.feedback && <p className="mt-3 rounded-lg bg-surface px-3 py-2 text-[13px] text-ink-2">이 버전의 수정 요청: {draft.feedback}</p>}
            <div className="mt-4 rounded-2xl border border-line bg-surface p-5 md:p-8">
              {draft?.status === "writing" && !stuck && <p className="text-ink-2">{!isOriginal ? "작성 중입니다. 1~3분 걸립니다." : !draft.parent_id && !draft.notes ? "조사 중 (웹 검색, 최대 4~5분)" : "집필 중 (2~4분)"}</p>}
              {(draft?.status === "failed" || stuck) && (
                <div><p className="text-red-600 dark:text-red-400">{stuck ? "6분 넘게 응답이 없습니다. 다시 시도할 수 있습니다." : `실패: ${draft?.error}`}</p>
                  <button disabled={busy} onClick={() => post({ action: "retry" })} className="mt-3 rounded-lg px-3 py-1.5 text-[13px] ring-1 ring-line disabled:opacity-40">다시 시도</button></div>
              )}
              {draft?.body_md && draft.status !== "writing" && <article className="prose-blog" dangerouslySetInnerHTML={{ __html: renderMd(draft.body_md) }} />}
            </div>
            {draft?.notes && (
              <details className="mt-4 rounded-2xl border border-line bg-surface p-5 text-[13px]">
                <summary className="cursor-pointer font-semibold text-ink">조사 메모</summary>
                <div className="prose-blog mt-3" dangerouslySetInnerHTML={{ __html: renderMd(draft.notes) }} />
              </details>
            )}
          </section>

          {draft && (draft.status === "ready" || draft.status === "approved") && (
            <aside className="space-y-5 text-[13px]">
              <div className="flex flex-wrap gap-2">
                <button onClick={async () => { try { await navigator.clipboard.writeText(draft.body_md ?? ""); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setErr("복사 실패"); } }}
                  className="rounded-lg px-3 py-1.5 ring-1 ring-line">{copied ? "복사됨" : "마크다운 복사"}</button>
                {draft.status === "ready" && <button disabled={busy} onClick={() => post({ action: "approve" })} className="rounded-lg bg-accent px-3 py-1.5 font-medium text-white disabled:opacity-50">이 버전 승인</button>}
              </div>
              {isOriginal && draft.status === "approved" && (
                <div className="flex flex-wrap gap-2">
                  {(draft.channel === "blog_en" ? (["linkedin"] as const) : (["naver", "linkedin"] as const)).map((c) => (
                    <button key={c} disabled={busy || derived(c)} onClick={() => post({ action: "derive", channel: c })}
                      className="rounded-lg px-3 py-1.5 ring-1 ring-line disabled:opacity-40">{CHANNEL_LABEL[c]} 변형 만들기</button>
                  ))}
                </div>
              )}
              <div>
                <h2 className="font-semibold text-ink">점검</h2>
                <ul className="mt-2 space-y-1">
                  {draft.checks.map((c) => (
                    <li key={c.key} className={c.ok ? "text-ink-2" : "text-red-600 dark:text-red-400"}>{c.ok ? "✓" : "✕"} {c.label} {c.detail && <span className="text-ink-2">· {c.detail}</span>}</li>
                  ))}
                  <li className={verifyCount(draft.body_md ?? "") ? "text-amber-600 dark:text-amber-400" : "text-ink-2"}>확인 필요 표시 {verifyCount(draft.body_md ?? "")}곳</li>
                </ul>
              </div>
              <form onSubmit={async (e) => { e.preventDefault(); if (await post({ action: "revise", feedback })) setFeedback(""); }}>
                <label htmlFor="fb" className="font-semibold text-ink">수정 요청</label>
                <textarea id="fb" value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={5} maxLength={2000}
                  placeholder="예: 도입 문단을 줄이고, 비교 표에 도입 기간 행을 추가해줘"
                  className="mt-2 w-full rounded-lg border border-line bg-surface p-2" />
                <button disabled={busy || !feedback.trim()} className="mt-2 rounded-lg px-3 py-1.5 ring-1 ring-line disabled:opacity-40">새 버전 만들기</button>
              </form>
              {draft.sources.length > 0 && (
                <div><h2 className="font-semibold text-ink">출처</h2>
                  <ul className="mt-2 space-y-1">{draft.sources.map((x) => <li key={x.url} className="break-all">{/^https?:\/\//i.test(x.url) ? <a href={x.url} target="_blank" rel="noreferrer" className="text-accent underline">{x.title}</a> : x.title}</li>)}</ul></div>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
