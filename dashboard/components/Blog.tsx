"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChannelIcon } from "@/components/ChannelIcon";
import { SortTh } from "@/components/Sort";
import { UnderTabs } from "@/components/ui";
import { valueLabel } from "@/lib/axes";
import { STAGES, type TopicSpec } from "@/lib/blog/types";
import { blogHref } from "@/lib/links";
import { BlogUpload } from "./BlogUpload";
import { HeaderActions } from "./SectionHeader";

type Topic = {
  id: string; status: string; spec: TopicSpec; error: string | null; created_at: string; touched_at: string;
  draft_count: number; latest_status: string | null; channels: string[]; langs: string[]; published: string[]; flags: number | null;
};

export const STATUS: Record<string, string> = {
  proposed: "고를 주제", approved: "발행 대기", rejected: "거절됨", writing: "작성 중", drafted: "검토할 초안", failed: "실패", archived: "보관됨",
};
export const TYPE: Record<string, string> = { explainer: "해설", comparison: "비교", case: "사례", guide: "가이드" };
const MARKET: Record<string, string> = { kr_ax: "국내 AX", kr_security: "국내 보안", us_security: "미국 보안" };
const CHANNEL: Record<string, string> = { blog_ko: "블로그 국문", blog_en: "블로그 영문", naver: "네이버 블로그", linkedin: "LinkedIn" };
const ERR = "text-red-600 dark:text-red-400";

// 목록에서 보는 상태: 발행 주소가 하나라도 있으면 발행됨
const stateOf = (t: Topic) => (t.published.length && t.status !== "archived" ? "published" : t.status);
const STATE_LABEL: Record<string, string> = { ...STATUS, published: "발행됨" };
const STATE_ORDER = ["proposed", "writing", "drafted", "approved", "published", "failed", "rejected", "archived"];

// 탭은 글이 만들어지는 순서대로: 고를 주제 → 작성 중 → 검토할 초안 → 발행 대기 → 발행됨. 처음 열 때는 할 일이 있는 탭을 연다
// 보관·거절한 주제는 목록에 두지 않는다 (API의 보관 동작은 그대로)
type TabKey = "all" | "proposed" | "writing" | "drafted" | "approved" | "published" | "failed";
const TABS: { key: TabKey; label: string; has: (s: string) => boolean }[] = [
  { key: "proposed", label: "고를 주제", has: (s) => s === "proposed" },
  { key: "writing", label: "작성 중", has: (s) => s === "writing" },
  { key: "drafted", label: "검토할 초안", has: (s) => s === "drafted" },
  { key: "approved", label: "발행 대기", has: (s) => s === "approved" },
  { key: "published", label: "발행됨", has: (s) => s === "published" },
  { key: "failed", label: "실패", has: (s) => s === "failed" },
  { key: "all", label: "전체", has: (s) => s !== "archived" && s !== "rejected" },
];

// 매체 정렬 값: 언어 + 변형 매체
const media = (t: { langs: string[]; channels: string[] }) => [...t.langs].sort().join(" ") + " " + t.channels.filter((c) => c === "naver" || c === "linkedin").sort().join(" ");
type SortKey = "title" | "state" | "media" | "market" | "touched";

async function errOf(r: Response, fallback: string) {
  return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? fallback;
}

const day = (s: string) => {
  const d = new Date(s);
  return d.getFullYear() === new Date().getFullYear() ? `${d.getMonth() + 1}/${d.getDate()}` : d.toLocaleDateString("ko-KR");
};

// 주소의 ?market=&stage=&tab=로 구간과 탭을 골라 연다 (현황, 기회 찾기에서 넘어올 때). ?new=1,2는 방금 받은 주제를 표시한다
export function Blog() {
  const params = useSearchParams();
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [chosen, setTab] = useState<TabKey | null>(() => (TABS.find((x) => x.key === params.get("tab"))?.key ?? null));
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ q: string; m: Map<string, string | null> } | null>(null);
  const [market, setMarket] = useState(() => (params.get("market") && MARKET[params.get("market")!] ? params.get("market")! : ""));
  const [stage, setStage] = useState(() => ((STAGES as readonly string[]).includes(params.get("stage") ?? "") ? params.get("stage")! : ""));
  const [fresh] = useState(() => new Set((params.get("new") ?? "").split(",").filter(Boolean)));
  const [type, setType] = useState("");
  const [channel, setChannel] = useState("");
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: "touched", desc: true });
  const [sel, setSel] = useState<Set<string>>(new Set());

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

  // 고른 구간과 탭을 주소에 남긴다 (새로 고침, 뒤로 가기, 링크 공유)
  useEffect(() => {
    const href = blogHref({ market, stage, tab: chosen ?? undefined });
    if (href !== location.pathname + location.search) history.replaceState(null, "", href);
  }, [market, stage, chosen]);

  // 본문 검색은 서버에서 (입력이 멈추고 0.3초 뒤)
  const term = q.trim();
  useEffect(() => {
    if (term.length < 2) return;
    const ctl = new AbortController();
    const h = setTimeout(async () => {
      try {
        const r = await fetch(`/api/blog/topics?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        if (r.ok) setHits({ q: term, m: new Map(((await r.json()) as { id: string; snippet: string | null }[]).map((x) => [x.id, x.snippet])) });
      } catch { /* 다음 입력에서 다시 */ }
    }, 300);
    return () => { clearTimeout(h); ctl.abort(); };
  }, [term]);

  async function generate() {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/blog/topics", { method: "POST" });
      if (!r.ok) setErr(await errOf(r, "주제 생성 실패"));
    } catch { setErr("네트워크 오류"); }
    setBusy(false); load();
  }
  async function act(ids: string[], action: "approve" | "reject") {
    setErr(null);
    const res = await Promise.all(ids.map((id) =>
      fetch(`/api/blog/topics/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null)));
    const bad = res.filter((r) => !r?.ok).length;
    if (bad) setErr(`${bad}개는 바꾸지 못했습니다 (상태가 맞지 않음)`);
    setSel(new Set());
    load();
  }

  const all = useMemo(() => topics ?? [], [topics]);
  const searched = useMemo(() => {
    if (!term) return all;
    const low = term.toLowerCase();
    const local = (t: Topic) => [t.spec.title, t.spec.question, t.spec.rationale, ...(t.spec.keywords ?? []).map((k) => k.term)].some((x) => x?.toLowerCase().includes(low));
    return all.filter((t) => local(t) || (hits?.q === term && hits.m.has(t.id)));
  }, [all, term, hits]);
  const filtered = searched.filter((t) => (!market || t.spec.market === market) && (!stage || t.spec.stage === stage) && (!type || t.spec.type === type) && (!channel || t.channels.includes(channel)));
  const counts = Object.fromEntries(TABS.map((x) => [x.key, filtered.filter((t) => x.has(stateOf(t))).length]));
  // 고르기 전에는 할 일이 있는 첫 탭 (검토할 초안 → 발행 대기 → 고를 주제), 없으면 전체
  const tab: TabKey = chosen ?? (["drafted", "approved", "proposed"] as TabKey[]).find((k) => filtered.some((t) => TABS.find((x) => x.key === k)!.has(stateOf(t)))) ?? "all";
  const tabDef = TABS.find((x) => x.key === tab)!;
  const rows = filtered.filter((t) => tabDef.has(stateOf(t))).sort((a, b) => {
    const v = sort.k === "title" ? a.spec.title.localeCompare(b.spec.title, "ko")
      : sort.k === "state" ? STATE_ORDER.indexOf(stateOf(a)) - STATE_ORDER.indexOf(stateOf(b)) || (b.flags ?? 0) - (a.flags ?? 0)
      : sort.k === "media" ? media(a).localeCompare(media(b))
      : sort.k === "market" ? `${MARKET[a.spec.market]} ${TYPE[a.spec.type]}`.localeCompare(`${MARKET[b.spec.market]} ${TYPE[b.spec.type]}`, "ko")
      : a.touched_at.localeCompare(b.touched_at);
    return sort.desc ? -v : v;
  });

  const picked = rows.filter((t) => sel.has(t.id));
  const allOn = rows.length > 0 && picked.length === rows.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const head = (k: SortKey, label: string, cls = "") => (
    <SortTh key={k} label={label} className={cls} on={sort.k === k ? sort.desc : null} onClick={() => setSort((s) => ({ k, desc: s.k === k ? !s.desc : k === "touched" }))} />
  );
  const ids = (f: (t: Topic) => boolean) => picked.filter(f).map((t) => t.id);
  const opts = (names: Record<string, string>, present: string[]) => Object.keys(names).filter((v) => present.includes(v));

  return (
    <div>
      <HeaderActions>
        <button onClick={generate} disabled={busy} className="btn-text">{busy ? "주제 찾는 중 (1~2분)" : "주제 5개 제안받기"}</button>
      </HeaderActions>
      <BlogUpload onDone={load} />
      {err && <p role="alert" className={`mt-4 text-[14px] ${ERR}`}>{err}</p>}

      <div className="mt-8">
        <UnderTabs value={tab} onChange={(v) => { setTab(v); setSel(new Set()); }} items={TABS.filter((x) => x.key !== "failed" || counts.failed > 0 || tab === "failed").map((x) => ({ key: x.key, label: x.label, count: topics ? counts[x.key] : undefined }))} />
      </div>

      <div className="mt-4 flex min-h-[38px] flex-wrap items-center gap-2">
        {picked.length ? (
          <>
            <span className="mr-2 text-[14px] font-medium tabular-nums">{picked.length}개 선택</span>
            {ids((t) => t.status === "proposed").length > 0 && <button onClick={() => act(ids((t) => t.status === "proposed"), "approve")} className="btn btn-primary btn-sm">승인하고 초안 쓰기</button>}
            {ids((t) => t.status === "proposed").length > 0 && <button onClick={() => act(ids((t) => t.status === "proposed"), "reject")} className="btn btn-line btn-sm">거절</button>}
            <button onClick={() => setSel(new Set())} className="btn-text ml-auto">선택 해제</button>
          </>
        ) : (
          <>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목, 설명, 본문 검색" className="field min-w-[220px] flex-1" />
            <select value={market} onChange={(e) => setMarket(e.target.value)} className="field pr-8" aria-label="시장">
              <option value="">시장 전체</option>
              {opts(MARKET, [market, ...all.map((t) => t.spec.market)]).map((v) => <option key={v} value={v}>{MARKET[v]}</option>)}
            </select>
            <select value={stage} onChange={(e) => setStage(e.target.value)} className="field pr-8" aria-label="인지 단계">
              <option value="">단계 전체</option>
              {STAGES.filter((v) => v === stage || all.some((t) => t.spec.stage === v)).map((v) => <option key={v} value={v}>{valueLabel("stage", v)}</option>)}
            </select>
            <select value={type} onChange={(e) => setType(e.target.value)} className="field pr-8" aria-label="유형">
              <option value="">유형 전체</option>
              {opts(TYPE, all.map((t) => t.spec.type)).map((v) => <option key={v} value={v}>{TYPE[v]}</option>)}
            </select>
            <select value={channel} onChange={(e) => setChannel(e.target.value)} className="field pr-8" aria-label="매체">
              <option value="">매체 전체</option>
              {opts(CHANNEL, all.flatMap((t) => t.channels)).map((v) => <option key={v} value={v}>{CHANNEL[v]}</option>)}
            </select>
          </>
        )}
      </div>

      {topics === null ? <div className="skeleton mt-4 h-[420px] rounded-lg" /> : rows.length === 0 ? (
        <p className="mt-10 text-[14px] text-ink-2">{all.length ? "조건에 맞는 글이 없습니다." : "아직 주제가 없습니다. 위 버튼으로 제안받으세요."}</p>
      ) : (
        <table className="tbl mt-2">
          <colgroup>
            <col className="w-9" /><col /><col className="w-[96px]" /><col className="hidden w-[110px] lg:table-column" />
            <col className="hidden w-[150px] md:table-column" /><col className="w-[72px]" />
          </colgroup>
          <thead>
            <tr>
              <th><input type="checkbox" aria-label="모두 선택" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(rows.map((t) => t.id)))} /></th>
              {head("title", "제목")}
              {head("state", "상태")}
              {head("media", "매체", "hidden lg:table-cell")}
              {head("market", "시장, 유형", "hidden md:table-cell")}
              {head("touched", "수정", "num")}
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const st = stateOf(t);
              const snippet = term && hits?.q === term ? hits.m.get(t.id) : null;
              return (
                <tr key={t.id} className={sel.has(t.id) ? "bg-accent-soft/60" : fresh.has(t.id) ? "bg-accent-soft/30" : ""}>
                  <td><input type="checkbox" aria-label={`${t.spec.title} 선택`} checked={sel.has(t.id)} onChange={() => toggle(t.id)} /></td>
                  <td className="max-w-0">
                    <Link href={`/blog/${t.id}`} className="block truncate font-medium text-ink hover:text-accent dark:hover:text-link" title={t.spec.title}>{t.spec.title}</Link>
                    <p className={`mt-0.5 truncate text-[12px] ${t.error ? ERR : "text-ink-3"}`}>
                      {t.error ?? (snippet ? `…${snippet.replace(/\s+/g, " ")}…` : t.spec.gap ? `${valueLabel("topic", t.spec.gap.topic)} 질문군` : t.spec.brief ? "직접 올린 자료" : t.spec.question)}
                    </p>
                  </td>
                  <td>
                    <span className={`chip ${st === "published" ? "chip-accent" : ""} ${st === "failed" || t.latest_status === "failed" ? ERR : ""}`}>{STATE_LABEL[st] ?? st}</span>
                    {st === "drafted" && (t.flags ?? 0) > 0 && <span className="ml-2 text-[12px] tabular-nums text-amber-700 dark:text-amber-400">확인 {t.flags}</span>}
                  </td>
                  <td className="hidden lg:table-cell">
                    <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
                      {t.langs.map((l) => <span key={l}>{l === "en" ? "EN" : "KO"}</span>)}
                      {t.channels.filter((c) => c === "naver" || c === "linkedin").map((c) => <ChannelIcon key={c} channel={c} size={13} />)}
                    </span>
                  </td>
                  <td className="hidden truncate text-[13px] text-ink-2 md:table-cell">{MARKET[t.spec.market]}, {TYPE[t.spec.type]}</td>
                  <td className="num text-[13px] text-ink-3">{day(t.touched_at ?? t.created_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
