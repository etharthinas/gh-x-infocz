import type { Filters } from "./axes";

export type View = { m: string; x: string; s: string; v: "bar" | "heat"; f: Filters };
export const DEFAULT_VIEW: View = { m: "mention", x: "engine", s: "", v: "bar", f: {} };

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
    v: (p.get("v") as View["v"]) ?? "bar",
    f,
  };
}

const KR = { market: ["kr_ax", "kr_security"] };

export const PRESETS: { label: string; view: Partial<View> }[] = [
  { label: "어느 AI가 인포시즈를 가장 많이 언급하나?", view: { m: "mention", x: "engine" } },
  { label: "엔진 × 시장 언급률 한눈에", view: { m: "mention", x: "engine", s: "market", v: "heat" } },
  { label: "업체를 찾는 단계일수록 더 언급되나?", view: { m: "mention", x: "stage", s: "market", v: "bar" } },
  { label: "AI는 어떤 형식의 페이지를 출처로 쓰나?", view: { m: "share", x: "engine", s: "format", v: "bar" } },
  { label: "인포시즈가 나온 답변은 어디를 인용했나?", view: { m: "citations", x: "domain", f: { mentioned: ["true"] } } },
  { label: "국내 시장, 단계별 출처 형식", view: { m: "share", x: "stage", s: "format", v: "bar", f: KR } },
];
