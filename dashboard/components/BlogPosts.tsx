"use client";
import { ArrowSquareOut } from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSort } from "./Sort";
import { Seg } from "@/components/ui";
import { HeaderActions } from "./SectionHeader";

type Row = {
  url: string; title: string; summary: string | null; category: string | null; image: string | null; lang: string;
  source: "site" | "ours"; published_at: string | null; synced_at: string; draft_id: string | null; topic_id: string | null; linked_from: number; cited: number;
};

// 실제로 있는 글: 새 글을 쓸 때 서로 링크하는 후보. blog.infocz.ai RSS + 우리가 발행으로 기록한 초안
export function BlogPosts() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [src, setSrc] = useState<"all" | "site" | "ours">("all");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let on = true;
    fetch("/api/blog/posts")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: Row[]) => { if (on) setRows(j); })
      .catch(() => { if (on) setErr("목록을 불러오지 못했습니다"); });
    return () => { on = false; };
  }, [tick]);

  async function sync() {
    setBusy(true); setErr(null);
    const r = await fetch("/api/blog/posts", { method: "POST" }).catch(() => null);
    if (!r?.ok) setErr(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "가져오지 못했습니다");
    setBusy(false); load();
  }

  const all = rows ?? [];
  const low = q.trim().toLowerCase();
  // AI가 출처로 많이 쓴 글이 먼저: 어떤 글이 통하는지 보고 비슷한 글을 낸다
  const shown = all.filter((p) => (src === "all" || p.source === src) && (!low || (p.title + " " + (p.summary ?? "") + " " + (p.category ?? "")).toLowerCase().includes(low)));
  const t = useSort(shown, { title: (p) => p.title, category: (p) => p.category, cited: (p) => p.cited, linked: (p) => p.linked_from, date: (p) => (p.published_at ? Date.parse(p.published_at) : null) }, { key: "cited", desc: true });
  const last = all.filter((p) => p.source === "site").map((p) => p.synced_at).sort().at(-1);

  return (
    <div>
      <HeaderActions>
        {last && <span className="text-[13px] text-ink-3">{new Date(last).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 가져옴</span>}
        <button onClick={sync} disabled={busy} className="btn-text">{busy ? "가져오는 중" : "사이트에서 다시 가져오기"}</button>
      </HeaderActions>
      {err && <p role="alert" className="mb-4 text-[14px] text-red-600 dark:text-red-400">{err}</p>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목, 요약, 카테고리" className="field min-w-[220px] flex-1" />
        <Seg value={src} onChange={setSrc} label="출처" options={[["all", `전체 ${all.length}`], ["site", `blog.infocz.ai ${all.filter((p) => p.source === "site").length}`], ["ours", `여기서 쓴 글 ${all.filter((p) => p.source === "ours").length}`]]} />
      </div>
      {rows === null ? <div className="skeleton h-[420px] rounded-lg" /> : (
        <table className="tbl">
          <colgroup><col className="hidden w-[76px] md:table-column" /><col /><col className="hidden w-[110px] md:table-column" /><col className="w-[96px]" /><col className="w-[110px]" /><col className="w-[90px]" /></colgroup>
          <thead><tr><th className="hidden md:table-cell" />{t.th("title", "글")}{t.th("category", "카테고리", "hidden md:table-cell")}{t.th("cited", "AI 인용", "num")}{t.th("linked", "우리 글이 링크", "num")}{t.th("date", "발행일", "num")}</tr></thead>
          <tbody>
            {t.rows.map((p) => (
              <tr key={p.url}>
                <td className="hidden md:table-cell">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.image ? <img src={p.image} alt="" loading="lazy" className="h-10 w-16 rounded-md bg-surface-2 object-cover" /> : <span className="block h-10 w-16 rounded-md bg-surface-2" />}
                </td>
                <td className="max-w-0">
                  <a href={p.url} target="_blank" rel="noreferrer" className="group flex items-center gap-1 font-medium text-ink hover:text-accent dark:hover:text-link" title={p.url}>
                    <span className="truncate">{p.title}</span><ArrowSquareOut size={12} className="shrink-0 opacity-0 group-hover:opacity-100" />
                  </a>
                  <p className="mt-0.5 truncate text-[12px] text-ink-3">
                    {p.topic_id ? <Link href={`/blog/${p.topic_id}`} className="text-link hover:underline">여기서 쓴 글</Link> : null}
                    {p.topic_id && p.summary ? ", " : ""}{p.summary}
                  </p>
                </td>
                <td className="hidden text-[13px] text-ink-2 md:table-cell">{p.category ?? "-"}</td>
                <td className="num font-semibold">{p.cited || <span className="font-normal text-ink-3">0</span>}</td>
                <td className="num">{p.linked_from || <span className="text-ink-3">0</span>}</td>
                <td className="num text-[13px] text-ink-3">{p.published_at ? new Date(p.published_at).toLocaleDateString("ko-KR", { year: "2-digit", month: "numeric", day: "numeric" }) : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
