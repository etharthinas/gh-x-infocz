"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useSort } from "./Sort";
import { valueLabel } from "@/lib/axes";
import type { Gap } from "@/lib/blog/types";
import type { TopicSpec } from "@/lib/blog/types";
import { blogHref } from "@/lib/links";
import { num, pct } from "@/lib/scope";
import { DomainLink } from "@/components/EntityLink";

type Topic = { id: string; status: string; spec: TopicSpec; published: string[] };
const key = (g: { market: string; stage: string; topic: string }) => `${g.market}/${g.stage}/${g.topic}`;
const ERR = "text-red-600 dark:text-red-400";
const dateLabel = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

// 매일 측정 최근 7일의 질문군(시장, 단계, 인용 페이지 주제) 목록. 놓친 답변이 많은 순.
// 할 일은 현황의 구간과 같다: 초안이 있으면 검토, 고를 주제가 있으면 고르기, 둘 다 없으면 주제 받기
export function Opportunities({ gaps, days }: { gaps: Gap[]; days: string[] }) {
  const router = useRouter();
  const [topics, setTopics] = useState<Topic[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/blog/topics").then((r) => (r.ok ? r.json() : null)).then((j) => j && setTopics(j), () => {});
  }, []);
  useEffect(load, [load]);

  // 주제를 받으면 글 작업의 고를 주제로 간다 (그 구간만, 방금 받은 주제 표시)
  async function propose(gap: Gap | null) {
    setBusy(gap ? key(gap) : "all"); setErr(null);
    try {
      const r = await fetch("/api/blog/topics", gap
        ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ gap: { market: gap.market, stage: gap.stage, topic: gap.topic } }) }
        : { method: "POST" });
      const j = (await r.json().catch(() => null)) as { error?: string; ids?: number[] } | null;
      if (!r.ok) { setErr(j?.error ?? "주제를 받지 못했어요"); setBusy(null); return; }
      router.push(blogHref({ market: gap?.market, stage: gap?.stage, tab: "proposed" }) + (j?.ids?.length ? `&new=${j.ids.join(",")}` : ""));
    } catch { setErr("네트워크 오류"); setBusy(null); }
  }

  const live = topics.filter((t) => t.status !== "rejected" && t.status !== "archived");
  // 질문군 표시가 없는 예전 주제는 근거 질의가 이 질문군의 예시 질의와 같으면 묶는다
  const of = (g: Gap) => live.filter((t) => (t.spec.gap ? key(t.spec.gap) === key(g) : t.spec.queries?.some((q) => g.sample_queries?.includes(q))));

  const t = useSort(gaps.map((g, i) => ({ g, i })), {
    i: (r) => r.i, name: (r) => `${valueLabel("topic", r.g.topic)} ${valueLabel("market", r.g.market)} ${valueLabel("stage", r.g.stage)}`,
    miss: (r) => r.g.missed, n: (r) => r.g.responses, v: (r) => r.g.mention_rate, dom: (r) => r.g.top_domains?.[0],
  });
  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="h-section">질문군 {gaps.length}</h2>
          {days.length > 0 && (
            <p className="mt-1.5 text-[13px] text-ink-2">
              최근 7일 매일 측정({dateLabel(days[0])}–{dateLabel(days[days.length - 1])})에서 인포시즈가 빠진 답변이 많은 순서예요.
            </p>
          )}
        </div>
        <button onClick={() => propose(null)} disabled={!!busy} className="btn-text">
          {busy === "all" ? "주제 만드는 중" : "전체에서 주제 5개"}
        </button>
      </div>
      {err && <p role="alert" className={`mb-3 text-[13px] ${ERR}`}>{err}</p>}

      <div className="overflow-x-auto">
        <table className="tbl min-w-[960px] table-fixed">
          <thead>
            <tr>
              {t.th("i", "#", "w-10")}
              {t.th("name", "질문군", "w-[34%]")}
              {t.th("miss", "놓친 답변", "num w-24")}
              {t.th("n", "답변", "num w-20")}
              {t.th("v", "언급률", "num w-20")}
              {t.th("dom", "대신 인용된 곳", "w-44")}
              <th className="num w-56">할 일</th>
            </tr>
          </thead>
          <tbody>
            {t.rows.map(({ g, i }) => {
              const mine = of(g), k = key(g);
              const drafts = mine.filter((x) => !x.published?.length && ["drafted", "approved", "writing"].includes(x.status));
              const proposed = mine.filter((x) => x.status === "proposed");
              return (
                <tr key={k} className="align-top [&>td]:align-top [&>td]:py-3.5">
                  <td className="tabular-nums text-ink-3">{i + 1}</td>
                  <td>
                    <div className="truncate font-medium">{valueLabel("topic", g.topic)} <span className="ml-1 font-normal text-ink-3">{valueLabel("market", g.market)}, {valueLabel("stage", g.stage)}</span></div>
                    {g.sample_queries?.slice(0, 2).map((q) => <div key={q} className="mt-0.5 truncate text-xs text-ink-2" title={q}>{q}</div>)}
                  </td>
                  <td className="num font-medium">{num(g.missed ?? 0)}</td>
                  <td className="num text-ink-2">{num(g.responses)}</td>
                  <td className="num">{pct(g.mention_rate)}</td>
                  <td className="text-xs text-ink-2"><span className="flex flex-col gap-1">{g.top_domains?.slice(0, 3).map((x) => <DomainLink key={x} domain={x} />)}</span></td>
                  <td className="num">
                    <span className="flex flex-wrap items-center justify-end gap-2">
                      {drafts.length > 0 && <Link href={`/blog/${drafts[0].id}`} className="btn btn-primary btn-sm">초안 {drafts.length} 검토</Link>}
                      {proposed.length > 0 && <Link href={blogHref({ market: g.market, stage: g.stage, tab: "proposed" })} className="btn btn-line btn-sm">주제 {proposed.length} 고르기</Link>}
                      {!drafts.length && !proposed.length && (
                        <button onClick={() => propose(g)} disabled={!!busy} className="btn btn-line btn-sm">{busy === k ? "받는 중" : "주제 받기"}</button>
                      )}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
