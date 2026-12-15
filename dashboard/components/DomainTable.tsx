"use client";
import { useState } from "react";
import { useSort } from "./Sort";
import { DomainLink, EntityLink } from "@/components/EntityLink";
import type { DomainRow } from "@/lib/entity";
import { num, pct } from "@/lib/scope";

// 많이 인용된 도메인 상위 200개 (10월 측정 기준)
export function DomainTable({ rows }: { rows: DomainRow[] }) {
  const [q, setQ] = useState("");
  const shown = rows.filter((x) => x.domain.includes(q.trim().toLowerCase()));
  const t = useSort(shown, { domain: (r) => r.domain, owner: (r) => r.owner, k: (r) => r.k, r: (r) => r.r, v: (r) => r.v });
  return (
    <div>
      <div className="mb-4 flex"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="도메인" className="field flex-1" /></div>
      <table className="tbl">
        <colgroup><col /><col className="hidden w-[200px] md:table-column" /><col className="w-[100px]" /><col className="w-[110px]" /><col className="w-[150px]" /></colgroup>
        <thead><tr>{t.th("domain", "도메인")}{t.th("owner", "업체", "hidden md:table-cell")}{t.th("k", "인용", "num")}{t.th("r", "인용 답변", "num")}{t.th("v", "인포시즈 언급률", "num")}</tr></thead>
        <tbody>
          {t.rows.map((r) => (
            <tr key={r.domain}>
              <td className="max-w-0"><DomainLink domain={r.domain} /></td>
              <td className="hidden max-w-0 md:table-cell">{r.owner ? <EntityLink name={r.owner} self={r.owner === "인포시즈"} /> : <span className="text-ink-3">-</span>}</td>
              <td className="num">{num(r.k)}</td>
              <td className="num">{num(r.r)}</td>
              <td className="num">{pct(r.v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
