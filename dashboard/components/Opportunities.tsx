"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { valueLabel } from "@/lib/axes";
import type { Gap } from "@/lib/blog/types";
import type { TopicSpec } from "@/lib/blog/types";
import { num, pct } from "@/lib/scope";
import { STATUS } from "./Blog";
import { DomainLink } from "@/components/EntityLink";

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
    <section className="mt-10">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="h-section">질문군 {gaps.length}</h2>
        <div className="flex items-center gap-3">
          {waiting > 0 && <Link href="/blog" className="text-[13px] text-link hover:underline">검토 대기 {waiting}</Link>}
          <button onClick={() => propose(null)} disabled={!!busy} className="btn btn-primary">
            {busy === "all" ? "주제 만드는 중…" : "전체에서 주제 5개"}
          </button>
        </div>
      </div>
      {err && <p role="alert" className={`mb-3 text-[13px] ${ERR}`}>{err}</p>}

      <div className="overflow-x-auto">
        <table className="tbl min-w-[900px] table-fixed">
          <thead>
            <tr>
              <th className="w-10">#</th>
              <th className="w-[34%]">질문군</th>
              <th className="num w-20">답변</th>
              <th className="num w-20">언급률</th>
              <th className="w-44">대신 인용된 곳</th>
              <th>주제</th>
            </tr>
          </thead>
          <tbody>
            {gaps.map((g, i) => {
              const mine = of(g), k = key(g);
              return (
                <tr key={k} className="align-top [&>td]:align-top [&>td]:py-3.5">
                  <td className="tabular-nums text-ink-3">{i + 1}</td>
                  <td>
                    <div className="truncate font-medium">{valueLabel("topic", g.topic)} <span className="ml-1 font-normal text-ink-3">{valueLabel("market", g.market)}, {valueLabel("stage", g.stage)}</span></div>
                    {g.sample_queries?.slice(0, 2).map((q) => <div key={q} className="mt-0.5 truncate text-xs text-ink-2" title={q}>{q}</div>)}
                  </td>
                  <td className="num">{num(g.responses)}</td>
                  <td className="num">{pct(g.mention_rate)}</td>
                  <td className="text-xs text-ink-2"><span className="flex flex-col gap-1">{g.top_domains?.slice(0, 3).map((x) => <DomainLink key={x} domain={x} />)}</span></td>
                  <td className="min-w-0">
                    {mine.slice(0, 2).map((t) => (
                      <Link key={t.id} href={`/blog/${t.id}`} className="mb-1 flex items-baseline gap-1.5 hover:underline">
                        <span className="chip shrink-0">{STATUS[t.status] ?? t.status}</span>
                        <span className="truncate">{t.spec.title}</span>
                      </Link>
                    ))}
                    {mine.length > 2 && <div className="mb-1 text-xs text-ink-3">외 {mine.length - 2}</div>}
                    <button onClick={() => propose(g)} disabled={!!busy}
                      className={`btn btn-sm ${mine.length ? "btn-line" : "btn-primary"}`}>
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
