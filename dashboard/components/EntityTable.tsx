"use client";
import { useMemo, useState } from "react";
import { EntityLink, DomainLink } from "@/components/EntityLink";
import { Seg } from "@/components/ui";
import type { EntityRow } from "@/lib/entity";
import { ROLE_LABEL } from "@/lib/roles";
import { num, pct } from "@/lib/scope";

type Role = "all" | "competitor" | "ecosystem" | "customer";

// 업체 목록: 역할별로 거르고 이름으로 찾는다. 비율은 10월 측정(5개 엔진) 기준
export function EntityTable({ rows }: { rows: EntityRow[] }) {
  // 기본은 경쟁사와 비교 (파트너·고객사가 섞이면 순위가 경쟁 구도로 읽히지 않는다). 인포시즈는 늘 같이 보인다
  const [role, setRole] = useState<Role>("competitor");
  const [q, setQ] = useState("");
  const count = (r: string) => rows.filter((x) => x.role === r).length;
  const shown = useMemo(
    () => rows.filter((x) => (role === "all" || x.role === role || x.role === "self") && x.name.toLowerCase().includes(q.trim().toLowerCase())),
    [rows, role, q],
  );
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="업체 이름" className="field min-w-[200px] flex-1" />
        <Seg value={role} onChange={setRole} label="역할" options={[["competitor", `경쟁사 ${count("competitor")}`], ["all", `전체 ${rows.length}`], ["ecosystem", `파트너 ${count("ecosystem")}`], ["customer", `고객사 ${count("customer")}`]]} />
      </div>
      <table className="tbl">
        <colgroup><col /><col className="w-[90px]" /><col className="w-[110px]" /><col className="w-[110px]" /><col className="w-[140px]" /><col className="hidden w-[220px] md:table-column" /></colgroup>
        <thead><tr><th>업체</th><th>구분</th><th className="num">언급률</th><th className="num">언급 답변</th><th className="num">언급될 때 순위</th><th className="hidden md:table-cell">도메인</th></tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.name} className={r.role === "self" ? "bg-accent-soft/70" : ""}>
              <td className="max-w-0"><EntityLink name={r.name} self={r.role === "self"} /></td>
              <td className="text-ink-2">{ROLE_LABEL[r.role] ?? r.role}</td>
              <td className="num">{r.k ? pct(r.k / r.n) : "-"}</td>
              <td className="num">{num(r.k)}</td>
              <td className="num">{r.rank == null ? "-" : `${r.rank.toFixed(1)}번째`}</td>
              <td className="hidden max-w-0 md:table-cell">{r.domains[0] ? <DomainLink domain={r.domains[0]} /> : <span className="text-ink-3">-</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
