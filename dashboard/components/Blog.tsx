"use client";
import Link from "next/link";
import { ChannelIcon } from "@/components/ChannelIcon";
import { useCallback, useEffect, useState } from "react";
import { valueLabel } from "@/lib/axes";
import type { TopicSpec } from "@/lib/blog/types";
import { BlogUpload } from "./BlogUpload";

type Topic = { id: string; status: string; spec: TopicSpec; error: string | null; created_at: string; draft_count: number; latest_status: string | null; channels: string[]; langs: string[] };

export const STATUS: Record<string, string> = {
  proposed: "제안됨", approved: "승인됨", rejected: "거절됨", writing: "작성 중", drafted: "초안 있음", failed: "실패",
};
export const TYPE: Record<string, string> = { explainer: "해설", comparison: "비교", case: "사례", guide: "가이드" };
const STAGE: Record<string, string> = { problem: "문제 인지", tech_name: "기술명 인지", tech_detail: "기술 상세", vendor: "업체 탐색" };
const MARKET: Record<string, string> = { kr_ax: "국내 AX", kr_security: "국내 보안", us_security: "미국 보안" };
const ERR = "text-red-600 dark:text-red-400";
const CHANNEL: Record<string, string> = { blog_ko: "블로그 국문", blog_en: "블로그 영문", naver: "네이버 블로그", linkedin: "LinkedIn" };
const LANG: Record<string, string> = { ko: "국문", en: "영문" };

// 필터 축: 주제 하나가 여러 값을 가질 수 있는 축(매체·언어)은 배열로 본다
type Dim = { key: string; label: string; names: Record<string, string>; of: (t: Topic) => string[] };
const DIMS: Dim[] = [
  { key: "channel", label: "매체", names: CHANNEL, of: (t) => t.channels },
  { key: "lang", label: "언어", names: LANG, of: (t) => t.langs },
  { key: "market", label: "시장", names: MARKET, of: (t) => [t.spec.market] },
  { key: "stage", label: "단계", names: STAGE, of: (t) => [t.spec.stage] },
  { key: "type", label: "유형", names: TYPE, of: (t) => [t.spec.type] },
  { key: "status", label: "상태", names: STATUS, of: (t) => [t.status] },
];

async function errOf(r: Response, fallback: string) {
  return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? fallback;
}

export function Blog() {
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState(false);
  const [filter, setFilter] = useState<Record<string, string>>({});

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

  const pool = topics?.filter((t) => showRejected || filter.status === "rejected" || t.status !== "rejected") ?? [];
  const match = (t: Topic, skip?: string) => DIMS.every((d) => d.key === skip || !filter[d.key] || d.of(t).includes(filter[d.key]));
  const visible = pool.filter((t) => match(t));
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold leading-[1.3] tracking-tight text-[var(--b-title)] md:text-[40px]">블로그</h1>
          <p className="mt-2 text-[15px] text-[var(--b-muted)]">GEO 공백에서 주제를 제안받고, 승인한 주제의 초안을 받습니다. <Link href="/blog/guide" className="text-accent underline underline-offset-2">작성 가이드</Link> · <Link href="/blog/facts" className="text-accent underline underline-offset-2">팩트 시트</Link></p>
        </div>
        <button onClick={generate} disabled={busy} className="rounded-md bg-[var(--b-cta)] px-4 py-2 text-[14px] font-medium text-[var(--b-cta-ink)] hover:opacity-90 disabled:opacity-50">
          {busy ? "주제 찾는 중… (1~2분)" : "주제 5개 제안받기"}
        </button>
      </div>
      <BlogUpload onDone={load} />
      {err && <p role="alert" className={`mt-4 text-[14px] ${ERR}`}>{err}</p>}
      {pool.length > 0 && (
        <div className="mt-8 space-y-2.5 border-y border-[var(--b-line)] py-4 text-[13px]">
          {DIMS.map((d) => {
            // 값별 개수는 다른 축 필터를 적용한 상태에서 센다
            const counts = new Map<string, number>();
            for (const t of pool) if (match(t, d.key)) for (const v of new Set(d.of(t))) counts.set(v, (counts.get(v) ?? 0) + 1);
            const vals = Object.keys(d.names).filter((v) => counts.has(v) || filter[d.key] === v);
            if (vals.length < 2 && !filter[d.key]) return null;
            const pill = (on: boolean) => `rounded-md px-2.5 py-1 transition ${on ? "bg-[var(--b-cta)] font-medium text-[var(--b-cta-ink)]" : "bg-[var(--b-chip)] text-[var(--b-chip-ink)] hover:text-ink"}`;
            return (
              <div key={d.key} className="flex flex-wrap items-center gap-1.5">
                <span className="w-10 shrink-0 text-[var(--b-muted)]">{d.label}</span>
                <button onClick={() => setFilter((f) => ({ ...f, [d.key]: "" }))} className={pill(!filter[d.key])}>전체</button>
                {vals.map((v) => (
                  <button key={v} onClick={() => setFilter((f) => ({ ...f, [d.key]: f[d.key] === v ? "" : v }))} className={pill(filter[d.key] === v)}>
                    <span className="inline-flex items-center gap-1.5">{d.key === "channel" && <ChannelIcon channel={v} size={13} />}{d.names[v]} <span className="opacity-60">{counts.get(v) ?? 0}</span></span>
                  </button>
                ))}
              </div>
            );
          })}
          <div className="flex flex-wrap items-center gap-4 pt-1 text-ink-2">
            <label className="flex items-center gap-2"><input type="checkbox" checked={showRejected} onChange={(e) => setShowRejected(e.target.checked)} /> 거절한 주제도 보기</label>
            {Object.values(filter).some(Boolean) && <button onClick={() => setFilter({})} className="underline underline-offset-2 hover:text-ink">필터 초기화</button>}
            <span className="ml-auto text-[var(--b-muted)]">{visible.length}개</span>
          </div>
        </div>
      )}
      {topics === null ? <p className="mt-8 text-ink-2">불러오는 중…</p> : visible.length === 0 ? (
        <p className="mt-8 text-ink-2">{pool.length ? "조건에 맞는 주제가 없습니다." : "아직 주제가 없습니다. 위 버튼으로 제안받으세요."}</p>
      ) : (
        <ul className="mt-8 grid gap-x-8 gap-y-12 md:grid-cols-2">
          {visible.map((t) => (
            <li key={t.id} className="flex flex-col border-t border-[var(--b-line)] pt-6">
              <Link href={`/blog/${t.id}`} className="text-[22px] font-semibold leading-[1.4] tracking-tight text-[var(--b-title)] hover:opacity-80 md:text-[26px]">{t.spec.title}</Link>
              <p className="mt-3 line-clamp-3 text-[15px] leading-[1.7] text-[var(--b-muted)]">{t.spec.rationale}</p>
              {t.error && <p className={`mt-2 text-[13px] ${ERR}`}>{t.error}</p>}
              {t.channels.length > 0 && <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--b-muted)]">{Object.keys(CHANNEL).filter((c) => t.channels.includes(c)).map((c) => <span key={c} className="inline-flex items-center gap-1.5"><ChannelIcon channel={c} size={13} />{CHANNEL[c]}</span>)}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-5 text-[13px] text-[var(--b-muted)]">
                <span className="rounded-md bg-accent-soft px-2 py-0.5 font-medium text-accent">{STATUS[t.status] ?? t.status}</span>
                {t.latest_status === "failed" && <span className={`rounded-md px-2 py-0.5 font-medium ring-1 ring-red-600/40 dark:ring-red-400/40 ${ERR}`}>최근 초안 실패</span>}
                <span>{new Date(t.created_at).toLocaleDateString("ko-KR")}</span>
                {[MARKET[t.spec.market], STAGE[t.spec.stage], TYPE[t.spec.type], t.spec.gap && valueLabel("topic", t.spec.gap.topic), t.spec.brief && "직접 올린 자료"].filter((x): x is string => !!x).map((x) => <span key={x} className="rounded-md bg-[var(--b-chip)] px-2 py-0.5 font-medium text-[var(--b-chip-ink)]">{x}</span>)}
              </div>
              {t.status === "proposed" && (
                <div className="mt-4 flex gap-2">
                  <button onClick={() => act(t.id, "approve")} className="rounded-md bg-[var(--b-cta)] px-3 py-1.5 text-[13px] font-medium text-[var(--b-cta-ink)] hover:opacity-90">승인하고 초안 쓰기</button>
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
