"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSort } from "./Sort";
import { valueLabel } from "@/lib/axes";
import type { Gap } from "@/lib/blog/types";
import type { TopicSpec } from "@/lib/blog/types";
import { num, pct } from "@/lib/scope";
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

  const t = useSort(gaps.map((g, i) => ({ g, i })), {
    i: (r) => r.i, name: (r) => `${valueLabel("topic", r.g.topic)} ${valueLabel("market", r.g.market)} ${valueLabel("stage", r.g.stage)}`,
    n: (r) => r.g.responses, v: (r) => r.g.mention_rate, dom: (r) => r.g.top_domains?.[0],
  });
  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="h-section">질문군 {gaps.length}</h2>
        <div className="flex items-center gap-3">
          <button onClick={() => propose(null)} disabled={!!busy} className="btn-text">
            {busy === "all" ? "주제 만드는 중" : "전체에서 주제 5개"}
          </button>
        </div>
      </div>
      {err && <p role="alert" className={`mb-3 text-[13px] ${ERR}`}>{err}</p>}

      <div className="overflow-x-auto">
        <table className="tbl min-w-[900px] table-fixed">
          <thead>
            <tr>
              {t.th("i", "#", "w-10")}
              {t.th("name", "질문군", "w-[34%]")}
              {t.th("n", "답변", "num w-20")}
              {t.th("v", "언급률", "num w-20")}
              {t.th("dom", "대신 인용된 곳", "w-44")}
              <th className="num w-56">할 일</th>
            </tr>
          </thead>
          <tbody>
            {t.rows.map(({ g, i }) => {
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
                  <td className="num">
                    {(() => {
                      // 현황의 구간별 할 일과 같은 규칙: 초안이 있으면 검토, 제안된 주제가 있으면 고르기, 없으면 주제 받기
                      const drafts = mine.filter((t) => ["drafted", "approved", "writing"].includes(t.status));
                      const proposed = mine.filter((t) => t.status === "proposed");
                      return (
                        <span className="flex flex-wrap items-center justify-end gap-2">
                          {drafts.length > 0 && <Link href={`/blog/${drafts[0].id}`} className="btn btn-primary btn-sm">초안 {drafts.length} 검토</Link>}
                          {proposed.length > 0 && <Link href="/blog" className="btn btn-line btn-sm">주제 {proposed.length} 고르기</Link>}
                          <button onClick={() => propose(g)} disabled={!!busy} className={mine.length ? "btn-text" : "btn btn-line btn-sm"}>
                            {busy === k ? "만드는 중" : mine.length ? "더 받기" : "주제 2개 받기"}
                          </button>
                        </span>
                      );
                    })()}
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
