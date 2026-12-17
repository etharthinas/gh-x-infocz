import { Lexer, type Token, type Tokens } from "marked";

// 작성 가이드·팩트 시트 편집기(TipTap)와 마크다운 사이의 다리. 저장되는 것은 언제나 마크다운이다.
// 읽기는 화면 렌더링·항목 번호(guide-items)와 같은 marked 렉서로 한다. 쓰기는 두 단계:
//  1) 고치지 않은 블록은 원래 마크다운을 글자 그대로 돌려놓는다(docToMd의 original)
//  2) 고친 블록만 새로 쓰고, 다시 읽어 같은 문서가 나오는지 확인한다. 다르면 특수문자를 이스케이프한 쪽을 쓴다
export type Mark = { type: string; attrs?: Record<string, unknown> };
export type PMNode = { type: string; attrs?: Record<string, unknown>; content?: PMNode[]; text?: string; marks?: Mark[] };
export type Norm = (n: PMNode) => PMNode;

const lex = (md: string) => Lexer.lex(md, { gfm: true });

// ---------- 마크다운 → 문서 ----------

export function mdToDoc(md: string): PMNode {
  return { type: "doc", content: blocks(lex(md)) };
}

function blocks(ts: Token[]): PMNode[] {
  const out: PMNode[] = [];
  for (const t of ts) out.push(...block(t));
  return out;
}

function para(content: PMNode[]): PMNode {
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
}

function block(t: Token): PMNode[] {
  switch (t.type) {
    case "space": case "def": case "checkbox": return [];
    case "heading": return [{ type: "heading", attrs: { level: t.depth }, content: inline(t.tokens ?? []) }];
    case "paragraph": return [para(inline(t.tokens ?? []))];
    // 목록 항목 안의 짧은 줄(tight)은 text 블록으로 온다
    case "text": return [para(t.tokens ? inline(t.tokens) : txt(t.text))];
    case "hr": return [{ type: "horizontalRule" }];
    case "code": return [{ type: "codeBlock", attrs: { language: t.lang || null }, ...(t.text ? { content: [{ type: "text", text: t.text }] } : {}) }];
    case "blockquote": return [{ type: "blockquote", content: blocks(t.tokens ?? []) }];
    case "list": return [list(t as Tokens.List)];
    case "table": return [table(t as Tokens.Table)];
    // 원시 HTML은 화면에서도 글자로 보인다(md.ts). 편집기에서도 글자로 둔다
    case "html": return t.raw.trim() ? [para(txt(t.raw.replace(/\n+$/, "")))] : [];
    default: return t.raw.trim() ? [para(txt(t.raw.trim()))] : [];
  }
}

function list(t: Tokens.List): PMNode {
  const task = t.items.length > 0 && t.items.every((i) => i.task);
  const items = t.items.map((i): PMNode => {
    // 체크박스 토큰은 첫 문단 안에 있고 inline()이 건너뛴다. 항목은 문단으로 시작해야 한다(편집기 스키마)
    const body = blocks(i.tokens);
    const content = body.length && body[0].type === "paragraph" ? body : [para([]), ...body];
    if (task) return { type: "taskItem", attrs: { checked: !!i.checked }, content };
    return { type: "listItem", content };
  });
  if (task) return { type: "taskList", content: items };
  if (t.ordered) return { type: "orderedList", attrs: { start: t.start === "" ? 1 : Number(t.start) }, content: items };
  return { type: "bulletList", content: items };
}

function table(t: Tokens.Table): PMNode {
  const cell = (type: string, c: Tokens.TableCell): PMNode => ({ type, content: [para(inline(c.tokens))] });
  return {
    type: "table",
    content: [
      { type: "tableRow", content: t.header.map((c) => cell("tableHeader", c)) },
      ...t.rows.map((r) => ({ type: "tableRow", content: r.map((c) => cell("tableCell", c)) })),
    ],
  };
}

const isList = (n: PMNode) => /List$/.test(n.type);
const txt = (s: string): PMNode[] => (s ? [{ type: "text", text: s }] : []);

function inline(ts: Token[], marks: Mark[] = []): PMNode[] {
  const out: PMNode[] = [];
  const put = (s: string, m = marks) => { if (s) out.push(m.length ? { type: "text", text: s, marks: m } : { type: "text", text: s }); };
  for (const t of ts) {
    switch (t.type) {
      case "text": case "escape":
        if ("tokens" in t && t.tokens?.length) out.push(...inline(t.tokens, marks));
        else put(t.text);
        break;
      case "strong": out.push(...inline(t.tokens ?? [], [...marks, { type: "bold" }])); break;
      case "em": out.push(...inline(t.tokens ?? [], [...marks, { type: "italic" }])); break;
      case "codespan": put(t.text, [...marks, { type: "code" }]); break;
      case "del":
        // 화면(md.ts)은 ~~만 취소선으로 본다. "21~34%"의 ~는 글자다
        if (t.raw.startsWith("~~")) out.push(...inline(t.tokens ?? [], [...marks, { type: "strike" }]));
        else { put("~"); out.push(...inline(t.tokens ?? [], marks)); put("~"); }
        break;
      case "link": out.push(...inline(t.tokens ?? [], [...marks, { type: "link", attrs: { href: t.href } }])); break;
      case "image": put(t.raw); break;
      case "br": out.push({ type: "hardBreak" }); break;
      case "checkbox": break;
      default: put(t.raw);
    }
  }
  // 같은 표시의 이웃 글자는 합친다(편집기 스키마와 같은 모양)
  const merged: PMNode[] = [];
  for (const n of out) {
    const p = merged.at(-1);
    if (p && p.type === "text" && n.type === "text" && JSON.stringify(p.marks ?? []) === JSON.stringify(n.marks ?? [])) p.text += n.text!;
    else merged.push({ ...n });
  }
  return merged;
}

// ---------- 문서 → 마크다운 ----------

type Opts = { norm: Norm; original?: string };

// original을 주면 바뀌지 않은 최상위 블록은 원래 글자 그대로, 바뀌지 않은 이웃 사이 간격도 그대로 둔다
export function docToMd(doc: PMNode, { norm, original }: Opts): string {
  const nodes = (doc.content ?? []).filter((n) => !(n.type === "paragraph" && !n.content?.length));
  const orig = original != null ? origBlocks(original, norm) : [];
  const used = new Set<number>();
  let from = 0;
  const parts: { md: string; i: number }[] = nodes.map((n) => {
    const key = JSON.stringify(norm(n));
    // 순서대로 찾는다: 앞에서 쓴 블록 다음부터, 없으면 처음부터
    let i = orig.findIndex((o, k) => k >= from && !used.has(k) && o.key === key);
    if (i < 0) i = orig.findIndex((o, k) => !used.has(k) && o.key === key);
    if (i >= 0) { used.add(i); from = i + 1; return { md: orig[i].raw, i }; }
    return { md: serializeBlock(n, norm), i: -1 };
  });
  let out = "";
  parts.forEach((p, k) => {
    if (k > 0) {
      const prev = parts[k - 1];
      out += prev.i >= 0 && p.i === prev.i + 1 ? orig[prev.i].gap : "\n\n";
    }
    out += p.md;
  });
  return out ? out + "\n" : "";
}

// 원문의 최상위 블록: 원래 글자(끝 공백 제외), 다음 블록까지의 간격, 비교용 키
function origBlocks(md: string, norm: Norm) {
  const out: { raw: string; gap: string; key: string }[] = [];
  let pending = "";
  for (const t of lex(md)) {
    if (t.type === "space" || t.type === "def") { pending += t.raw; continue; }
    const prev = out.at(-1);
    if (prev) prev.gap += pending;
    pending = "";
    const raw = t.raw.replace(/\s+$/, "");
    const tail = t.raw.slice(raw.length);
    const nodes = block(t);
    out.push({ raw, gap: tail, key: nodes.length === 1 ? JSON.stringify(norm(nodes[0])) : "\u0000" + raw });
  }
  // 간격은 줄바꿈만 인정한다(없으면 빈 줄 하나)
  for (const o of out) if (!/^\n+$/.test(o.gap)) o.gap = "\n\n";
  return out;
}

export function serializeBlock(n: PMNode, norm: Norm): string {
  const plain = renderBlock(n, false);
  if (same(plain, n, norm)) return plain;
  const escaped = renderBlock(n, true);
  return same(escaped, n, norm) ? escaped : plain;
}

function same(md: string, n: PMNode, norm: Norm) {
  const back = mdToDoc(md).content ?? [];
  return back.length === 1 && JSON.stringify(norm(back[0])) === JSON.stringify(norm(n));
}

function renderBlock(n: PMNode, esc: boolean): string {
  const kids = n.content ?? [];
  switch (n.type) {
    case "heading": return "#".repeat(Number(n.attrs?.level ?? 2)) + " " + renderInline(kids, esc);
    case "paragraph": return renderInline(kids, esc);
    case "horizontalRule": return "---";
    case "codeBlock": {
      const body = kids.map((k) => k.text ?? "").join("");
      const fence = "`".repeat(Math.max(3, ...[...body.matchAll(/`+/g)].map((m) => m[0].length + 1)));
      return `${fence}${(n.attrs?.language as string) ?? ""}\n${body}\n${fence}`;
    }
    case "blockquote": return kids.map((k) => renderBlock(k, esc)).join("\n\n").split("\n").map((l) => (l ? "> " + l : ">")).join("\n");
    case "bulletList": case "orderedList": case "taskList": {
      const start = Number(n.attrs?.start ?? 1);
      return kids.map((item, k) => {
        const marker = n.type === "orderedList" ? `${start + k}. ` : "- ";
        const box = n.type === "taskList" ? (item.attrs?.checked ? "[x] " : "[ ] ") : "";
        const pad = " ".repeat(marker.length);
        // 항목 안 문단끼리는 빈 줄, 하위 목록은 바로 다음 줄
        const parts = item.content ?? [];
        const body = parts.map((b, j) => (j === 0 ? "" : isList(b) ? "\n" : "\n\n") + renderBlock(b, esc)).join("").split("\n");
        return marker + box + body.map((l, j) => (j === 0 ? l : l ? pad + l : l)).join("\n");
      }).join("\n");
    }
    case "table": {
      const rows = kids.map((r) => "| " + (r.content ?? []).map((c) => cellText(c, esc)).join(" | ") + " |");
      const cols = kids[0]?.content?.length ?? 0;
      return [rows[0], "|" + "---|".repeat(cols), ...rows.slice(1)].join("\n");
    }
    default: return renderInline(kids, esc);
  }
}

// 표 칸은 한 줄이다. 칸 안 문단이 여럿이면 <br>이 아니라 공백으로 잇는다
const cellText = (c: PMNode, esc: boolean) =>
  (c.content ?? []).map((p) => renderInline(p.content ?? [], esc)).join(" ").replace(/\n/g, " ").replace(/\|/g, "\\|");

const ORDER = ["link", "bold", "italic", "strike", "code"];
const open = (m: Mark) => (m.type === "bold" ? "**" : m.type === "italic" ? "*" : m.type === "strike" ? "~~" : m.type === "link" ? "[" : "");
const close = (m: Mark) => {
  if (m.type !== "link") return open(m);
  const href = String(m.attrs?.href ?? "");
  return `](${/[\s()<>]/.test(href) ? `<${href}>` : href})`;
};

function renderInline(nodes: PMNode[], esc: boolean): string {
  let out = "";
  let stack: Mark[] = [];
  const key = (m: Mark) => m.type + JSON.stringify(m.attrs?.href ?? "");
  const sorted = (ms: Mark[] = []) => [...ms].filter((m) => ORDER.includes(m.type)).sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  nodes.forEach((n, idx) => {
    const marks = sorted(n.marks);
    // 링크 글자가 주소 그대로면(자동 링크) 주소만 쓴다
    const link = marks.find((m) => m.type === "link");
    const auto = link && marks.length === 1 && n.type === "text" && isAuto(n.text!, String(link.attrs?.href ?? ""))
      && nodes[idx - 1]?.marks?.every((m) => key(m) !== key(link)) !== false
      && nodes[idx + 1]?.marks?.every((m) => key(m) !== key(link)) !== false;
    const want = auto ? [] : marks.filter((m) => m.type !== "code");
    // 지금 열린 표시 중 다음 글자에 없는 것부터 닫는다
    let keep = 0;
    while (keep < stack.length && keep < want.length && key(stack[keep]) === key(want[keep])) keep++;
    for (let k = stack.length - 1; k >= keep; k--) out += close(stack[k]);
    stack = stack.slice(0, keep);
    for (const m of want.slice(keep)) { out += open(m); stack.push(m); }
    if (n.type === "hardBreak") out += "\\\n";
    else if (n.type === "text") {
      const s = n.text ?? "";
      if (marks.some((m) => m.type === "code")) {
        const ticks = "`".repeat(Math.max(1, ...[...s.matchAll(/`+/g)].map((m) => m[0].length + 1)));
        const pad = s.startsWith("`") || s.endsWith("`") ? " " : "";
        out += ticks + pad + s + pad + ticks;
      } else out += auto ? s : esc ? s.replace(/([\\`*_[\]~<>&|])/g, "\\$1") : s;
    }
  });
  for (let k = stack.length - 1; k >= 0; k--) out += close(stack[k]);
  return out;
}

const isAuto = (text: string, href: string) => (href === text && /^https?:\/\//.test(text)) || href === "mailto:" + text;
