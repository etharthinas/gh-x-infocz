import type { Filters } from "./axes";

// 개요·프롬프트 화면이 같이 쓰는 범위: 축 필터 + 수집일 범위 + 시계열 단위. URL에 담는다.
export type Scope = { f: Filters; from: string; to: string; g: "week" | "day" };

export function readScope(p: URLSearchParams): Scope {
  let f: Filters = {};
  try { f = JSON.parse(p.get("f") ?? "{}"); } catch {}
  return { f, from: p.get("from") ?? "", to: p.get("to") ?? "", g: p.get("g") === "day" ? "day" : "week" };
}

export function scopeQuery(s: Partial<Scope>) {
  const p = new URLSearchParams();
  if (s.f && Object.keys(s.f).length) p.set("f", JSON.stringify(s.f));
  if (s.from) p.set("from", s.from);
  if (s.to) p.set("to", s.to);
  if (s.g && s.g !== "week") p.set("g", s.g);
  return p.toString();
}

// 엔진 색은 엔진에 고정 (필터로 엔진 수가 바뀌어도 색이 바뀌지 않게)
export const ENGINES = ["chatgpt", "gemini", "claude", "google_aio", "naver_ai_briefing"] as const;
export const ENGINE_COLOR: Record<string, string> = {
  chatgpt: "var(--s1)", gemini: "var(--s2)", claude: "var(--s3)", google_aio: "var(--s4)", naver_ai_briefing: "var(--s6)",
};

export const pct = (v: number | null | undefined, d = 1) => (v == null || Number.isNaN(v) ? "-" : `${(v * 100).toFixed(v > 0 && v < 0.01 ? 2 : d)}%`);
export const num = (v: number | null | undefined) => (v == null ? "-" : Math.round(v).toLocaleString("ko-KR"));
