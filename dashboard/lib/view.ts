import type { Filters } from "./axes";

export type View = { m: string; x: string; s: string; v: "bar" | "heat"; f: Filters };
// 항목별 분석은 매일 측정(Claude 하나)을 본다: 엔진이 아니라 단계 × 시장으로 시작한다
export const DEFAULT_VIEW: View = { m: "mention", x: "stage", s: "market", v: "bar", f: {} };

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
  { label: "업체를 찾는 단계일수록 더 언급되나?", view: { m: "mention", x: "stage", s: "market", v: "bar" } },
  { label: "어떤 산업 질문에서 인포시즈가 나오나?", view: { m: "mention", x: "industry" } },
  { label: "날짜별 언급률", view: { m: "mention", x: "batch" } },
  { label: "AI는 어떤 형식의 페이지를 출처로 쓰나?", view: { m: "share", x: "market", s: "format", v: "bar" } },
  { label: "인포시즈가 나온 답변은 어디를 인용했나?", view: { m: "citations", x: "domain", f: { mentioned: ["true"] } } },
  { label: "국내 시장, 단계별 출처 형식", view: { m: "share", x: "stage", s: "format", v: "bar", f: KR } },
];
