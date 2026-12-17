// 현황 > 브랜드별 언급률: 시장별 표와 보일 업체 고르기 (서버가 표를 만들고 화면이 시장마다 고른다)
export const MARKETS = ["kr_ax", "kr_security", "us_security"] as const;
export type Mk = "all" | (typeof MARKETS)[number];
const MKS: Mk[] = ["all", ...MARKETS];

// k: 시장별(all 포함) 날짜마다 그 업체가 나온 답변의 가중 합 (days와 같은 순서)
export type BrandRow = { name: string; self: boolean; tracked: boolean; markets: string[]; k: Record<Mk, number[]> };
// n: 시장별 날짜마다 답변 가중 합. 언급률 = k / n
export type BrandData = { days: string[]; n: Record<Mk, number[]>; rows: BrandRow[] };

const TOP = 9;
const total = (r: BrandRow, mk: Mk) => r.k[mk].reduce((a, b) => a + b, 0);

// 시장 하나에서 보일 업체: 인포시즈 + 전 기간 가중 언급이 많은 경쟁사 8곳 + 추적하는 경쟁사(그 시장 업체일 때, 전체면 다)
export function pick(rows: BrandRow[], mk: Mk): BrandRow[] {
  const self = rows.filter((r) => r.self);
  const top = rows.filter((r) => !r.self && total(r, mk) > 0).sort((a, b) => total(b, mk) - total(a, mk)).slice(0, TOP - self.length);
  const pinned = rows.filter((r) => r.tracked && !r.self && !top.includes(r) && (mk === "all" || r.markets.includes(mk)));
  return [...self, ...top, ...pinned];
}

export function brandTable(
  days: string[],
  hits: { d: string; mk: string; name: string; k: number }[],
  totals: { d: string; mk: string; n: number }[],
  ents: { name: string; role: string; tracked: boolean; markets: string[] }[],
): BrandData {
  const at = new Map(days.map((d, i) => [d, i]));
  const zeros = () => Object.fromEntries(MKS.map((m) => [m, days.map(() => 0)])) as Record<Mk, number[]>;
  const n = zeros();
  for (const t of totals) if (at.has(t.d) && t.mk in n) n[t.mk as Mk][at.get(t.d)!] = Number(t.n);
  const rows = new Map<string, BrandRow>(ents.map((e) => [e.name, { name: e.name, self: e.role === "self", tracked: e.tracked, markets: e.markets, k: zeros() }]));
  for (const h of hits) {
    const r = rows.get(h.name);
    if (r && at.has(h.d) && h.mk in r.k) r.k[h.mk as Mk][at.get(h.d)!] = Number(h.k);
  }
  // 어느 시장에서든 보일 업체만 보낸다
  const keep = new Set(MKS.flatMap((m) => pick([...rows.values()], m)));
  return { days, n, rows: [...rows.values()].filter((r) => keep.has(r)) };
}
