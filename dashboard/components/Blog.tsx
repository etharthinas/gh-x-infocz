"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { TopicSpec } from "@/lib/blog/types";
import { BlogUpload } from "./BlogUpload";

type Topic = { id: string; status: string; spec: TopicSpec; error: string | null; created_at: string; draft_count: number; latest_status: string | null };

const STATUS: Record<string, string> = {
  proposed: "제안됨", approved: "승인됨", rejected: "거절됨", writing: "작성 중", drafted: "초안 있음", failed: "실패",
};
const TYPE: Record<string, string> = { explainer: "해설", comparison: "비교", case: "사례", guide: "가이드" };
const STAGE: Record<string, string> = { problem: "문제 인지", tech_name: "기술명 인지", tech_detail: "기술 상세", vendor: "업체 탐색" };
const MARKET: Record<string, string> = { kr_ax: "국내 AX", kr_security: "국내 보안", us_security: "미국 보안" };
const ERR = "text-red-600 dark:text-red-400";

async function errOf(r: Response, fallback: string) {
  return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? fallback;
}

export function Blog() {
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/blog/topics");
      if (!r.ok) { setErr(await errOf(r, "목록을 불러오지 못했습니다")); return; }
      setTopics(await r.json());
    } catch { setErr("네트워크 오류"); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!topics?.some((t) => t.status === "writing")) return;
    const h = setInterval(load, 5000);
    return () => clearInterval(h);
  }, [topics, load]);

  async function generate() {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/blog/topics", { method: "POST" });
      if (!r.ok) setErr(await errOf(r, "주제 생성 실패"));
    } catch { setErr("네트워크 오류"); }
    setBusy(false); load();
  }
  async function act(id: string, action: "approve" | "reject") {
    setErr(null);
    try {
      const r = await fetch(`/api/blog/topics/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      if (!r.ok) setErr(await errOf(r, "요청 실패"));
    } catch { setErr("네트워크 오류"); }
    load();
  }

  const visible = topics?.filter((t) => showRejected || t.status !== "rejected") ?? [];
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">블로그</h1>
          <p className="mt-1 text-[14px] text-ink-2">GEO 공백에서 주제를 제안받고, 승인한 주제의 초안을 받습니다. <Link href="/blog/guide" className="text-accent underline underline-offset-2">작성 가이드</Link></p>
        </div>
        <button onClick={generate} disabled={busy} className="rounded-lg bg-accent px-4 py-2 text-[14px] font-medium text-white disabled:opacity-50">
          {busy ? "주제 찾는 중… (1~2분)" : "주제 5개 제안받기"}
        </button>
      </div>
      <BlogUpload onDone={load} />
      {err && <p role="alert" className={`mt-4 text-[14px] ${ERR}`}>{err}</p>}
      <label className="mt-6 flex items-center gap-2 text-[13px] text-ink-2">
        <input type="checkbox" checked={showRejected} onChange={(e) => setShowRejected(e.target.checked)} /> 거절한 주제도 보기
      </label>
      {topics === null ? <p className="mt-8 text-ink-2">불러오는 중…</p> : visible.length === 0 ? (
        <p className="mt-8 text-ink-2">아직 주제가 없습니다. 위 버튼으로 제안받으세요.</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {visible.map((t) => (
            <li key={t.id} className="rounded-2xl border border-line bg-surface p-5">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-2">
                <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent">{STATUS[t.status] ?? t.status}</span>
                {t.latest_status === "failed" && <span className={`rounded-full px-2 py-0.5 font-medium ring-1 ring-red-600/40 dark:ring-red-400/40 ${ERR}`}>최근 초안 실패</span>}
                <span>{MARKET[t.spec.market]}</span>·<span>{STAGE[t.spec.stage]}</span>·<span>{TYPE[t.spec.type]}</span>
                {t.spec.brief && <span>· 직접 올림</span>}
                {t.spec.channels && <span>· {t.spec.channels.map((c) => (c === "blog_en" ? "영문" : "국문")).join("·")}</span>}
              </div>
              <Link href={`/blog/${t.id}`} className="mt-2 block text-[17px] font-semibold tracking-tight hover:underline">{t.spec.title}</Link>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-2">{t.spec.rationale}</p>
              {t.error && <p className={`mt-2 text-[13px] ${ERR}`}>{t.error}</p>}
              {t.status === "proposed" && (
                <div className="mt-4 flex gap-2">
                  <button onClick={() => act(t.id, "approve")} className="rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-white">승인하고 초안 쓰기</button>
                  <button onClick={() => act(t.id, "reject")} className="rounded-lg px-3 py-1.5 text-[13px] text-ink-2 ring-1 ring-line hover:text-ink">거절</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
