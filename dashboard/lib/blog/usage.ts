// 정가(USD / 100만 토큰). 캐시 쓰기는 5분 TTL 1.25배. 웹 검색 1,000회당 $10
const PRICE: Record<string, { in: number; out: number; cacheRead: number }> = {
  "claude-opus-5-5": { in: 4, out: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1 },
};

export type Usage = { input: number; output: number; cache_write: number; cache_read: number; searches: number };
export const ZERO: Usage = { input: 0, output: 0, cache_write: 0, cache_read: 0, searches: 0 };

type ApiUsage = {
  input_tokens?: number | null; output_tokens?: number | null;
  cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
} | null | undefined;

export function addUsage(a: Usage, u: ApiUsage): Usage {
  return {
    input: a.input + (u?.input_tokens ?? 0),
    output: a.output + (u?.output_tokens ?? 0),
    cache_write: a.cache_write + (u?.cache_creation_input_tokens ?? 0),
    cache_read: a.cache_read + (u?.cache_read_input_tokens ?? 0),
    searches: a.searches + (u?.server_tool_use?.web_search_requests ?? 0),
  };
}

export function costUsd(model: string, u: Usage) {
  const p = PRICE[model];
  if (!p) return 0;
  const tok = (u.input * p.in + u.cache_write * p.in * 1.25 + u.cache_read * p.cacheRead + u.output * p.out) / 1e6;
  return Math.round((tok + u.searches * 0.01) * 10000) / 10000;
}
