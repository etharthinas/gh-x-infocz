"use client";
import { useMemo, useState } from "react";
import { useSort } from "./Sort";
import { EntityLink, DomainLink } from "@/components/EntityLink";
import { Seg } from "@/components/ui";
import type { EntityRow } from "@/lib/entity";
import { MARKETS, type Mk } from "@/lib/brands";
import { valueLabel } from "@/lib/axes";
import { ROLE_LABEL } from "@/lib/roles";
import { num, pct } from "@/lib/scope";

type Role = "all" | "competitor" | "ecosystem" | "customer";

const isSelf = (r: EntityRow) => r.role === "self";

// 업체 목록: 역할별로 거르고 이름으로 찾는다. 매일 측정 질문 150개, 비율은 가중
export function EntityTable({ rows }: { rows: EntityRow[] }) {
  // 기본은 경쟁사와 비교 (파트너·고객사가 섞이면 순위가 경쟁 구도로 읽히지 않는다). 인포시즈는 늘 같이 보인다
  const [role, setRole] = useState<Role>("competitor");
  const [q, setQ] = useState("");
  const [market, setMarket] = useState<Mk>("all");
  const count = (r: string) => rows.filter((x) => x.role === r).length;
  const shown = useMemo(
    // 시장을 고르면 숫자는 그 시장 답변 안에서 (언급률은 가중, 답변 수는 실제)
    () => rows.filter((x) => (role === "all" || x.role === role || x.role === "self") && x.name.toLowerCase().includes(q.trim().toLowerCase()))
      .map((x) => ({ ...x, ...(x.by[market] ?? { k: 0, n: 0, rank: null, v: 0 }) }))
      .sort((a, b) => Number(isSelf(b)) - Number(isSelf(a)) || b.v - a.v),
    [rows, role, q, market],
  );
  const t = useSort(shown, {
    name: (r) => r.name, role: (r) => ROLE_LABEL[r.role] ?? r.role, v: (r) => (r.k ? r.v : null), k: (r) => r.k, rank: (r) => r.rank, domain: (r) => r.domains[0],
  }, null, isSelf);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="업체 이름" className="field min-w-[200px] flex-1" />
        <Seg value={market} onChange={setMarket} label="시장" options={[["all", "전체 시장"], ...MARKETS.map((m) => [m, valueLabel("market", m)] as const)]} />
        <Seg value={role} onChange={setRole} label="역할" options={[["competitor", `경쟁사 ${count("competitor")}`], ["all", `전체 ${rows.length}`], ["ecosystem", `파트너 ${count("ecosystem")}`], ["customer", `고객사 ${count("customer")}`]]} />
      </div>
      <table className="tbl">
        <colgroup><col /><col className="w-[90px]" /><col className="w-[110px]" /><col className="w-[110px]" /><col className="w-[140px]" /><col className="hidden w-[220px] md:table-column" /></colgroup>
        <thead><tr>{t.th("name", "업체")}{t.th("role", "구분")}{t.th("v", "언급률", "num")}{t.th("k", "언급 답변", "num")}{t.th("rank", "언급될 때 순위", "num")}{t.th("domain", "도메인", "hidden md:table-cell")}</tr></thead>
        <tbody>
          {t.rows.map((r) => (
            <tr key={r.name} className={r.role === "self" ? "bg-accent-soft/70" : ""}>
              <td className="max-w-0"><EntityLink name={r.name} self={r.role === "self"} /></td>
              <td className="text-ink-2">{ROLE_LABEL[r.role] ?? r.role}</td>
              <td className="num">{r.k ? pct(r.v) : "-"}</td>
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
