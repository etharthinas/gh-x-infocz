"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { valueLabel } from "@/lib/axes";
import type { TopicSpec } from "@/lib/blog/types";
import { BlogUpload } from "./BlogUpload";
import { PageHeader } from "./PageHeader";

type Topic = { id: string; status: string; spec: TopicSpec; error: string | null; created_at: string; draft_count: number; latest_status: string | null };

export const STATUS: Record<string, string> = {
  proposed: "제안됨", approved: "승인됨", rejected: "거절됨", writing: "작성 중", drafted: "초안 있음", failed: "실패",
};
const TYPE: Record<string, string> = { explainer: "해설", comparison: "비교", case: "사례", guide: "가이드" };
const STAGE: Record<string, string> = { problem: "문제 인지", tech_name: "기술명 인지", tech_detail: "기술 상세", vendor: "업체 탐색" };
const MARKET: Record<string, string> = { kr_ax: "국내 AX", kr_security: "국내 보안", us_security: "미국 보안" };
const ERR = "text-red-600 dark:text-red-400";

async function errOf(r: Response, fallback: string) {
  return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? fallback;
}

// admin Badge처럼: 테두리·글자는 중립, 상태 의미는 점 색으로만
const DOT: Record<string, string> = { proposed: "var(--s1)", writing: "var(--s4)", approved: "var(--good)", drafted: "var(--s3)", failed: "var(--bad)", rejected: "var(--ink-3)" };
export function Badge({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium text-ink ring-1 ring-line">
      <span className="size-1.5 rounded-full" style={{ background: DOT[status] ?? "var(--ink-3)" }} />
      {STATUS[status] ?? status}
    </span>
  );
}

export function Blog() {
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/blog/topics");
      if (!r.ok) { setErr(await errOf(r, "목록을 불러오지 못했어요")); return; }
      setTopics(await r.json());
    } catch { setErr("네트워크 오류"); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!topics?.some((t) => t.status === "writing")) return;
    const h = setInterval(load, 5000);
    return () => clearInterval(h);
  }, [topics, load]);

  async function act(id: string, action: "approve" | "reject") {
    setErr(null);
    try {
      const r = await fetch(`/api/blog/topics/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      if (!r.ok) setErr(await errOf(r, "요청 실패"));
    } catch { setErr("네트워크 오류"); }
    load();
  }

  const live = topics?.filter((t) => t.status !== "rejected") ?? [];
  const groups = [
    { title: "검토 대기", hint: "", items: live.filter((t) => t.status === "proposed") },
    { title: "초안", hint: "", items: live.filter((t) => t.status !== "proposed") },
    ...(showRejected ? [{ title: "거절", hint: "", items: topics?.filter((t) => t.status === "rejected") ?? [] }] : []),
  ];
  return (
    <div>
      <PageHeader
        eyebrow="작업 흐름"
        title="글 작업"
        actions={<>
          <Link href="/blog/guide" className="text-[13px] text-link hover:underline">작성 가이드</Link>
          <Link href="/insights" className="rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-white hover:bg-accent-hover">주제 받기</Link>
        </>}
      />
      <BlogUpload onDone={load} />
      {err && <p role="alert" className={`mt-4 text-[14px] ${ERR}`}>{err}</p>}
      {topics === null ? <div className="skeleton mt-8 h-32 rounded-xl" /> : live.length === 0 && !showRejected ? (
        <p className="mt-8 text-ink-2">아직 주제가 없어요. <Link href="/insights" className="text-link hover:underline">기회 찾기</Link>에서 받아요.</p>
      ) : groups.filter((g) => g.items.length).map((g) => (
        <section key={g.title} className="mt-8">
          <h2 className="text-[15px] font-semibold">{g.title} <span className="font-normal tabular-nums text-ink-3">{g.items.length}</span></h2>
          {g.hint && <p className="mt-0.5 text-xs text-ink-3">{g.hint}</p>}
        <ul className="mt-3 grid gap-3">
          {g.items.map((t) => (
            <li key={t.id} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-2">
                <Badge status={t.status} />
                {t.latest_status === "failed" && <span className={`rounded-full px-2 py-0.5 font-medium ring-1 ring-red-600/40 dark:ring-red-400/40 ${ERR}`}>최근 초안 실패</span>}
                <span>{MARKET[t.spec.market]}</span>·<span>{STAGE[t.spec.stage]}</span>·<span>{TYPE[t.spec.type]}</span>
                {t.spec.gap && <span>· {valueLabel("topic", t.spec.gap.topic)}</span>}
                {t.spec.brief && <span>· 직접 올림</span>}
                {t.spec.channels && <span>· {t.spec.channels.map((c) => (c === "blog_en" ? "영문" : "국문")).join("·")}</span>}
              </div>
              <Link href={`/blog/${t.id}`} className="mt-2 block text-[15px] font-semibold hover:underline">{t.spec.title}</Link>
              <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-2">{t.spec.rationale}</p>
              {t.error && <p className={`mt-2 text-[13px] ${ERR}`}>{t.error}</p>}
              {t.status === "proposed" && (
                <div className="mt-4 flex gap-2">
                  <button onClick={() => act(t.id, "approve")} className="rounded-lg bg-accent hover:bg-accent-hover px-3 py-1.5 text-[13px] font-medium text-white">승인</button>
                  <button onClick={() => act(t.id, "reject")} className="rounded-lg px-3 py-1.5 text-[13px] text-ink-2 ring-1 ring-line hover:text-ink">거절</button>
                </div>
              )}
            </li>
          ))}
        </ul>
        </section>
      ))}
      <label className="mt-8 flex items-center gap-2 text-[13px] text-ink-2">
        <input type="checkbox" checked={showRejected} onChange={(e) => setShowRejected(e.target.checked)} /> 거절 포함
      </label>
    </div>
  );
}
