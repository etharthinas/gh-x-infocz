import { Lexer, type Token } from "marked";

// 가이드 항목 번호. "## 1. 제목" → 1, "### 5.1 제목" → 5.1. 그 아래 최상위 목록 항목과 표 본문 행마다 <절>-<k>.
// 번호 없는 제목 아래 항목은 번호가 없다. 같은 절 번호가 다시 나오면 b, c…를 붙여 id가 겹치지 않게 한다(6.2 → 6.2b). 렌더링(md.ts)·프롬프트·추적이 모두 이 함수로 번호를 매겨 id가 어긋나지 않는다
export type Numbered = { gid?: string; gids?: string[] };

export function numberTokens(tokens: Token[]) {
  const out: { id: string; text: string }[] = [];
  let sec: string | null = null;
  let k = 0;
  const seen = new Map<string, number>();
  const add = (text: string) => {
    const id = `${sec}-${++k}`;
    out.push({ id, text: text.replace(/\s+/g, " ").trim().slice(0, 200) });
    return id;
  };
  for (const t of tokens) {
    if (t.type === "heading") {
      const num = /^(\d+(?:\.\d+)*)\.?\s/.exec(t.text)?.[1];
      const n = num ? (seen.get(num) ?? 0) + 1 : 0;
      if (num) seen.set(num, n);
      sec = num ? (n > 1 ? num + String.fromCharCode(96 + n) : num) : null;
      k = 0;
    } else if (sec && t.type === "list") {
      for (const it of t.items) (it as Numbered).gid = add(plain(it.tokens));
    } else if (sec && t.type === "table") {
      (t as Numbered).gids = t.rows.map((r: { tokens: Token[] }[]) => add(r.map((c) => plain(c.tokens)).join(" | ")));
    }
  }
  return out;
}

// 근거 링크(/?…)는 항목 문장이 아니므로 뺀다
function plain(ts: Token[]): string {
  return ts
    .map((t) =>
      t.type === "link" && t.href.startsWith("/?") ? ""
      : t.type === "list" ? " " + t.items.map((i: { tokens: Token[] }) => plain(i.tokens)).join(" ")
      : "tokens" in t && t.tokens ? plain(t.tokens)
      : "text" in t ? t.text
      : " ",
    )
    .join("");
}

export const guideItems = (md: string) => numberTokens(Lexer.lex(md, { gfm: true }));

// 모델에 보내는 가이드: 번호 항목마다 "[1-3] "을 붙이고, 사람용 [근거](/?…) 차트 링크는 뺀다
export function numberedGuide(md: string) {
  const tokens = Lexer.lex(md, { gfm: true });
  numberTokens(tokens);
  return tokens
    .map((t) => {
      if (t.type === "list" && t.items.some((i: Numbered) => i.gid)) {
        // 항목 raw를 이어 붙이면 목록 raw의 앞부분이 된다(끝 줄바꿈만 목록 쪽에 남는다)
        const body = t.items.map((i: { raw: string }) => i.raw).join("");
        return t.items.map((i: Numbered & { raw: string }) => i.raw.replace(/^(\s*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/, `$1[${i.gid}] `)).join("") + t.raw.slice(body.length);
      }
      const ids = (t as Numbered).gids;
      if (ids) return t.raw.split("\n").map((l, n) => (n >= 2 && ids[n - 2] ? l.replace(/^(\s*\|?\s*)/, `$1[${ids[n - 2]}] `) : l)).join("\n");
      return t.raw;
    })
    .join("")
    .replace(/ ?\[근거\]\(\/\?[^)\s]*\)/g, "");
}

// 초안 문단별 가이드 반영. items는 인용된 항목의 당시 문장만 저장해 가이드가 바뀌어도 보기가 유지된다
export type TraceBlock = { i: number; ids: string[]; why: string };
export type Trace = { guide_id: number | null; items: { id: string; text: string }[]; blocks: TraceBlock[] };

// 모델 출력 검증: 범위 밖 블록·없는 항목 id는 버린다
export function buildTrace(raw: TraceBlock[], items: { id: string; text: string }[], n: number, guideId: number | null): Trace {
  const known = new Set(items.map((x) => x.id));
  const seen = new Set<number>();
  const blocks: TraceBlock[] = [];
  for (const b of raw) {
    if (!Number.isInteger(b.i) || b.i < 0 || b.i >= n || seen.has(b.i)) continue;
    const ids = [...new Set(b.ids.filter((id) => known.has(id)))];
    if (!ids.length) continue;
    seen.add(b.i);
    blocks.push({ i: b.i, ids, why: String(b.why ?? "").slice(0, 300) });
  }
  const cited = new Set(blocks.flatMap((b) => b.ids));
  return { guide_id: guideId, items: items.filter((x) => cited.has(x.id)), blocks: blocks.sort((a, b) => a.i - b.i) };
}
