import type { Filters } from "./axes";

export type View = { m: string; x: string; s: string; v: "bar" | "heat"; f: Filters };
export const DEFAULT_VIEW: View = { m: "mention", x: "engine", s: "market", v: "heat", f: {} };

export function viewToQuery(v: Partial<View>) {
  const p = new URLSearchParams();
  if (v.m) p.set("m", v.m);
  if (v.x) p.set("x", v.x);
  if (v.s) p.set("s", v.s);
  if (v.v) p.set("v", v.v);
  if (v.f && Object.keys(v.f).length) p.set("f", JSON.stringify(v.f));
  return p.toString();
}

export function queryToView(p: URLSearchParams): View {
  let f: Filters = {};
  try { f = JSON.parse(p.get("f") ?? "{}"); } catch {}
  const has = p.has("m") || p.has("x");
  return {
    m: p.get("m") ?? DEFAULT_VIEW.m,
    x: p.get("x") ?? DEFAULT_VIEW.x,
    s: has ? p.get("s") ?? "" : DEFAULT_VIEW.s,
    v: (p.get("v") as View["v"]) ?? (has ? "bar" : DEFAULT_VIEW.v),
    f,
  };
}

const KR = { market: ["kr_ax", "kr_security"] };

export const PRESETS: { label: string; view: Partial<View> }[] = [
  { label: "엔진 × 시장 언급률", view: { m: "mention", x: "engine", s: "market", v: "heat" } },
  { label: "인지 단계 × 시장 언급률", view: { m: "mention", x: "stage", s: "market", v: "heat" } },
  { label: "단계별 인용 페이지 형식", view: { m: "share", x: "stage", s: "format", v: "bar", f: KR } },
  { label: "페이지 주제별 언급률", view: { m: "mention", x: "topic", v: "bar" } },
  { label: "엔진별 발행처 비중", view: { m: "share", x: "engine", s: "publisher", v: "bar" } },
  { label: "언급된 답변의 인용 도메인", view: { m: "citations", x: "domain", v: "bar", f: { mentioned: ["true"] } } },
];
