"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { valueLabel } from "@/lib/axes";
import type { Gap } from "@/lib/blog/types";
import type { TopicSpec } from "@/lib/blog/types";
import { num, pct } from "@/lib/scope";
import { STATUS } from "./Blog";

type Topic = { id: string; status: string; spec: TopicSpec };
const key = (g: { market: string; stage: string; topic: string }) => `${g.market}/${g.stage}/${g.topic}`;
const ERR = "text-red-600 dark:text-red-400";

// 공백(시장·단계·페이지 주제) 목록. 공백마다 이미 받은 주제를 보여 주고, 없으면 바로 주제를 받는다.
export function Opportunities({ gaps }: { gaps: Gap[] }) {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/blog/topics").then((r) => (r.ok ? r.json() : null)).then((j) => j && setTopics(j), () => {});
  }, []);
  useEffect(load, [load]);

  async function propose(gap: Gap | null) {
    setBusy(gap ? key(gap) : "all"); setErr(null);
    try {
      const r = await fetch("/api/blog/topics", gap
        ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ gap: { market: gap.market, stage: gap.stage, topic: gap.topic } }) }
        : { method: "POST" });
      if (!r.ok) setErr(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "주제 생성 실패");
    } catch { setErr("네트워크 오류"); }
    setBusy(null); load();
  }

  const live = topics.filter((t) => t.status !== "rejected");
  // 공백 표시가 없는 예전 주제는 근거 질의가 이 공백의 예시 질의와 같으면 묶는다
  const of = (g: Gap) => live.filter((t) => (t.spec.gap ? key(t.spec.gap) === key(g) : t.spec.queries?.some((q) => g.sample_queries?.includes(q))));
  const waiting = live.filter((t) => t.status === "proposed").length;

  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-[17px] font-semibold">질문군</h2>
        <div className="flex items-center gap-3">
          {waiting > 0 && <Link href="/blog" className="text-[13px] text-link hover:underline">검토 대기 {waiting}</Link>}
          <button onClick={() => propose(null)} disabled={!!busy} className="rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-white hover:bg-accent-hover disabled:opacity-50">
            {busy === "all" ? "주제 만드는 중…" : "전체에서 주제 5개"}
          </button>
        </div>
      </div>
      {err && <p role="alert" className={`mb-3 text-[13px] ${ERR}`}>{err}</p>}

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[900px] table-fixed text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-xs text-ink-3">
              <th className="w-12 py-2.5 pl-4 font-normal">#</th>
              <th className="w-[34%] py-2.5 pr-3 font-normal">질문군</th>
              <th className="w-20 py-2.5 pr-3 text-right font-normal">답변</th>
              <th className="w-16 py-2.5 pr-3 text-right font-normal">언급률</th>
              <th className="w-40 py-2.5 pr-3 font-normal">대신 인용된 곳</th>
              <th className="py-2.5 pr-4 font-normal">주제</th>
            </tr>
          </thead>
          <tbody>
            {gaps.map((g, i) => {
              const mine = of(g), k = key(g);
              return (
                <tr key={k} className="border-b border-line align-top last:border-0">
                  <td className="py-3 pl-4 tabular-nums text-ink-3">{i + 1}</td>
                  <td className="py-3 pr-3">
                    <div className="truncate font-medium">{valueLabel("topic", g.topic)} <span className="font-normal text-ink-3">{valueLabel("market", g.market)} · {valueLabel("stage", g.stage)}</span></div>
                    {g.sample_queries?.slice(0, 2).map((q) => <div key={q} className="mt-0.5 truncate text-xs text-ink-2" title={q}>{q}</div>)}
                  </td>
                  <td className="py-3 pr-3 text-right tabular-nums">{num(g.responses)}</td>
                  <td className="py-3 pr-3 text-right tabular-nums">{pct(g.mention_rate)}</td>
                  <td className="break-words py-3 pr-3 text-xs text-ink-2">{g.top_domains?.slice(0, 3).join(", ")}</td>
                  <td className="min-w-0 py-3 pr-4">
                    {mine.slice(0, 2).map((t) => (
                      <Link key={t.id} href={`/blog/${t.id}`} className="mb-1 flex items-baseline gap-1.5 hover:underline">
                        <span className="shrink-0 text-xs text-ink-3">{STATUS[t.status] ?? t.status}</span>
                        <span className="truncate">{t.spec.title}</span>
                      </Link>
                    ))}
                    {mine.length > 2 && <div className="mb-1 text-xs text-ink-3">외 {mine.length - 2}</div>}
                    <button onClick={() => propose(g)} disabled={!!busy}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${mine.length ? "text-ink ring-1 ring-line hover:bg-surface-2" : "bg-accent text-white hover:bg-accent-hover"}`}>
                      {busy === k ? "만드는 중…" : mine.length ? "더 받기" : "주제 2개 받기"}
                    </button>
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
