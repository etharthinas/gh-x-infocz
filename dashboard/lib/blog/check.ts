import { keywordHits, keywordRegex, type Keyword } from "./keywords.ts";
import { inblogChecks, type Inblog } from "./inblog.ts";
import { internalLinks } from "./links.ts";
import type { Channel } from "./types";

// 글 맨 앞의 YAML frontmatter를 떼어낸다. meta는 --- 사이 원문(없으면 null).
export function splitFrontmatter(md: string): { meta: string | null; body: string } {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n\s*)?/);
  return m ? { meta: m[1], body: md.slice(m[0].length) } : { meta: null, body: md };
}

// ponytail: description 한 줄만 정규식으로 읽는다. 여러 줄 YAML 값은 지원하지 않음.
export function metaDescription(meta: string | null): string | null {
  const m = meta?.match(/^description:\s*(?:"(.*)"|'(.*)'|(.*))\s*$/m);
  return (m && (m[1] ?? m[2] ?? m[3])?.trim()) || null;
}

export type Check = { key: string; label: string; ok: boolean; detail: string };

// 가이드 6절 분량·소제목 기준. en은 단어 수, 나머지는 글자 수(참고 자료 섹션 제외).
export const RULES: Record<Channel, { min: number; max: number; unit: "chars" | "words"; h2: [number, number] }> = {
  blog_ko: { min: 4000, max: 6000, unit: "chars", h2: [5, 9] },
  blog_en: { min: 1200, max: 2000, unit: "words", h2: [4, 10] },
  naver: { min: 2500, max: 4000, unit: "chars", h2: [4, 6] },
  linkedin: { min: 900, max: 1500, unit: "chars", h2: [0, 0] },
};
const BANNED = ["혁신적", "획기적", "압도적", "최고의", "오늘날 급변", "revolutionary", "game-changing", "cutting-edge", "seamless"];

// 본문의 [확인 필요: …]/[verify: …] 표시들(문서 순서). 화면의 <mark class="verify-flag">와 같은 순서
export function verifyFlags(md: string) {
  return md.match(/\[(?:확인 필요|verify)[^\]<]*\]/g) ?? [];
}
export const verifyCount = (md: string) => verifyFlags(md).length;

// 분량: en은 단어 수, 나머지는 글자 수. 참고 자료 섹션은 뺀다
export function measure(raw: string, channel: Channel) {
  const body = splitFrontmatter(raw).body.split(/\n##\s*(참고 자료|References|Sources)\s*\n/)[0];
  // 본문 하이퍼링크의 URL은 독자에게 보이지 않으므로 분량에서 뺀다
  const text = body.replace(/\]\([^)]*\)/g, "]");
  return { body, size: RULES[channel].unit === "words" ? text.split(/\s+/).filter(Boolean).length : text.length };
}

// 키워드 남용 기준: 한 키워드가 1,000자당 이 횟수를 넘으면 실패 (가이드 9절)
export const KW_DENSITY = 3;

// 가이드 9절 키워드 점검. 키워드 없는 옛 주제는 빈 배열(점검 안 함).
// 자리: title = H1(LinkedIn은 첫 두 줄), lead = 첫 문단, h2 = 소제목, meta = frontmatter description(원본만), tags = 해시태그·태그 줄(네이버·LinkedIn만)
export function keywordChecks(raw: string, channel: Channel, keywords: Keyword[] | undefined, inblog?: Inblog | null): Check[] {
  if (!keywords?.length) return [];
  const { meta, body: md } = splitFrontmatter(raw);
  const { body } = measure(raw, channel);
  const lines = body.split("\n");
  const has = (text: string, term: string) => keywordRegex(term).test(text);
  const derived = channel === "naver" || channel === "linkedin";
  const title = channel === "linkedin" ? lines.slice(0, 2).join("\n") : (lines[0] ?? "");
  const lead = channel === "linkedin" ? title : (body.split(/\n\s*\n/).slice(1).find((b) => b.trim()) ?? "");
  const tagText = md.split("\n").filter((l) => /(^|\s)#[^\s#]/.test(l) || /^\s*(태그|tags?)\s*[:：]/i.test(l)).join(" ").replace(/\s+/g, "");
  const zone: Partial<Record<Keyword["place"][number], string>> = {
    title, lead,
    ...(channel !== "linkedin" && { h2: lines.filter((l) => /^##\s/.test(l)).join("\n") }),
    // 메타 설명: 인블로그 항목이 있으면 그 메타 설명(없으면 부제), 옛 초안은 frontmatter description
    ...(!derived && inblog ? { meta: inblog.meta_description || inblog.description } : !derived && meta ? { meta: metaDescription(meta) ?? "" } : {}),
    ...(derived && { tags: tagText }),
  };
  const zoneName: Record<string, string> = { title: "제목", lead: "첫 문단", h2: "소제목", meta: "메타 설명", tags: "태그" };
  const out: Check[] = [];

  const primary = keywords.find((k) => k.role === "primary");
  if (primary) {
    const miss = (["title", "lead"] as const).filter((z) => !has(zone[z]!, primary.term)).map((z) => zoneName[z]);
    out.push({ key: "kw_primary", label: "주 키워드 배치", ok: !miss.length, detail: miss.length ? `${primary.term}: ${miss.join("·")}에 없음` : primary.term });
  }
  const sec = keywords.filter((k) => k.role === "secondary" && k.tier !== "modifier");
  if (sec.length) {
    const found = sec.filter((k) => has(body, k.term));
    const missing = sec.filter((k) => !found.includes(k)).map((k) => k.term);
    out.push({ key: "kw_cover", label: "보조 키워드 포함", ok: found.length / sec.length >= 0.6,
      detail: `${found.length}/${sec.length}${missing.length ? ` (빠짐: ${missing.join(", ")})` : ""}` });
  }
  // 주제 카드에서 배정한 자리 중 이 채널에 있는 자리만 본다
  const targets = keywords.flatMap((k) => k.place.filter((p) => p in zone && !(k.role === "primary" && (p === "title" || p === "lead"))).map((p) => ({ k, p })));
  if (targets.length) {
    const miss = targets.filter(({ k, p }) => !(p === "tags" ? zone.tags!.toLowerCase().includes(k.term.replace(/\s+/g, "").toLowerCase()) : has(zone[p]!, k.term)));
    out.push({ key: "kw_place", label: "키워드 자리", ok: miss.length <= Math.floor(targets.length / 2),
      detail: `${targets.length - miss.length}/${targets.length}${miss.length ? ` (빠짐: ${miss.map(({ k, p }) => `${k.term}→${zoneName[p]}`).join(", ")})` : ""}` });
  }
  // 짧은 글(LinkedIn)도 제목·첫 문단·태그에는 들어가야 하므로 최소 4회는 허용
  const limit = Math.max(4, (KW_DENSITY * body.length) / 1000);
  const over = keywordHits(body, keywords).filter((h) => h.count > limit);
  out.push({ key: "kw_stuffing", label: "키워드 남용", ok: !over.length,
    detail: over.length ? over.map((h) => `${h.term} ${h.count}회`).join(", ") + ` (1,000자당 ${KW_DENSITY}회 이하)` : "" });
  return out;
}

// 블로그 글끼리 참조: 우리 블로그로 가는 링크는 실제 있는 글(library)이어야 하고, 원본·네이버는 1개 이상 건다.
// library가 없으면(화면 다시보기 등) 점검하지 않는다. 후보가 3개 미만이면 개수는 보지 않는다
export function linkChecks(raw: string, channel: Channel, library?: string[]): Check[] {
  if (!library) return [];
  const { ok, broken } = internalLinks(splitFrontmatter(raw).body, library);
  const need = channel !== "linkedin" && library.length >= 3 ? 1 : 0;
  return [{
    key: "internal_links", label: "블로그 글 링크", ok: !broken.length && ok.length >= need,
    detail: broken.length ? `없는 글: ${broken.map((l) => l.url).join(", ")}` : `${ok.length}개${ok.length < need ? " (관련 글 1개 이상)" : ""}`,
  }];
}

// 제목이 두 문장 이상이거나 콜론으로 이어 붙였는지 (가이드 3절 '제목과 소제목')
export function titleParts(h1: string) {
  return h1.replace(/^#\s+/, "").trim().split(/(?<=[.?!])\s+(?=\S)|\s*:\s+/).filter((x) => x.trim()).length;
}

// 질문형 소제목: 물음표로 끝나거나 의문형 어미로 끝난다
export function isQuestion(h: string) {
  const t = h.replace(/^#+\s*/, "").trim();
  return /(\?|까|나요|는가|인가|은가|[되하지]나)$/.test(t) || (/^(what|why|how|which|when|is|are|can|does|do|should)\b/i.test(t) && !/^how to\b/i.test(t));
}

// 인포시즈 자사 주소: 본문 하이퍼링크는 이것만 건다 (가이드 4절)
export const isInfocz = (url: string) => /^https?:\/\/([a-z0-9-]+\.)*infocz\.(co\.kr|ai)(\/|$|[?#])/i.test(url);

// 참고 자료 섹션 앞 본문에서 인포시즈가 아닌 곳으로 가는 하이퍼링크 (이미지는 뺀다)
export function externalInline(raw: string) {
  const body = splitFrontmatter(raw).body.split(/\n##\s*(참고 자료|References|Sources)\s*\n/)[0];
  return [...body.matchAll(/(?<!!)\[[^\]]*\]\((https?:\/\/[^)\s]+)[^)]*\)/g)].map((m) => m[1]).filter((u) => !isInfocz(u));
}

// 마크다운 링크 밖에 드러난 URL (가이드 4절: 출처는 하이퍼링크로)
export function bareUrls(md: string) {
  return md.replace(/\[[^\]]*\]\([^)]*\)/g, "").match(/https?:\/\/[^\s)>\]]+/g) ?? [];
}

// 팩트 시트 '- 쓰지 않는 표기: A, B' 줄. 대소문자를 구분한다(AXIOM은 막고 Axiom은 둔다)
export function forbiddenNames(facts: string): string[] {
  const m = facts.match(/^-\s*쓰지 않는 표기\s*[:：]\s*(.+)$/m);
  return m ? m[1].split(/[,，]/).map((x) => x.trim()).filter(Boolean) : [];
}
const nameRegex = (n: string) => new RegExp(`(?<![A-Za-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9])`, "g");

export function checkDraft(raw: string, channel: Channel, keywords?: Keyword[], library?: string[], forbidden?: string[], inblog?: Inblog | null): Check[] {
  const md = splitFrontmatter(raw).body;
  const r = RULES[channel];
  const { body, size } = measure(raw, channel);
  const lines = body.split("\n");
  const h2 = lines.filter((l) => /^##\s/.test(l)).length;
  const out: Check[] = [];

  if (channel !== "linkedin") {
    out.push({ key: "title", label: "H1 제목", ok: /^#\s+\S/.test(lines[0] ?? ""), detail: lines[0]?.slice(0, 80) ?? "" });
    if (/^#\s+\S/.test(lines[0] ?? "")) {
      const parts = titleParts(lines[0]);
      out.push({ key: "title_one", label: "제목 한 문장", ok: parts === 1, detail: parts > 1 ? `${parts}개 문장·구절로 나뉨` : "" });
    }
    // H1 다음 첫 비어 있지 않은 블록이 소제목·표·목록이 아닌 문단이어야 한다
    const first = body.split(/\n\s*\n/).slice(1).find((b) => b.trim()) ?? "";
    const isPara = !!first && !/^(#|\||[-*] |\d+\. )/.test(first.trim());
    out.push({ key: "answer_first", label: "첫 문단에 답", ok: isPara && (channel === "blog_en" ? first.split(/\s+/).filter(Boolean).length <= 120 : first.length <= 600), detail: first.slice(0, 120) });
  }
  out.push({ key: "headings", label: "소제목 수", ok: h2 >= r.h2[0] && h2 <= r.h2[1], detail: `${h2}개 (기준 ${r.h2[0]}~${r.h2[1]})` });
  if (h2 >= 2) {
    const q = lines.filter((l) => /^##\s/.test(l) && isQuestion(l)).length;
    out.push({ key: "question_headings", label: "질문형 소제목", ok: q <= h2 / 2, detail: `${q}/${h2}개 (절반 이하)` });
  }
  if (channel !== "linkedin") {
    out.push({ key: "table", label: "표", ok: /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)+\|?[ \t]*$/m.test(body), detail: "" });
  }
  out.push({ key: "numbers", label: "수치 포함", ok: /\d/.test(lines.filter((l) => !/^#/.test(l)).join("\n")), detail: "" });
  out.push({ key: "length", label: "분량", ok: size >= r.min && size <= r.max, detail: `${size.toLocaleString()}${r.unit === "words" ? "단어" : "자"} (기준 ${r.min.toLocaleString()}~${r.max.toLocaleString()})` });
  const lower = md.toLowerCase();
  const hit = BANNED.filter((w) => lower.includes(w.toLowerCase()));
  out.push({ key: "banned", label: "금지 표현", ok: hit.length === 0, detail: hit.join(", ") });
  const urls = bareUrls(md);
  out.push({ key: "bare_url", label: "URL 노출", ok: urls.length === 0, detail: urls.length ? `URL 그대로 ${urls.length}곳` : "" });
  const ext = externalInline(raw);
  out.push({ key: "external_inline", label: "외부 출처는 참고 자료로", ok: ext.length === 0, detail: ext.length ? `본문 외부 링크 ${ext.length}곳` : "" });
  if (forbidden?.length) {
    const bad = forbidden.filter((n) => nameRegex(n).test(md));
    out.push({ key: "product_names", label: "제품명 표기", ok: !bad.length, detail: bad.length ? `쓰지 않는 표기: ${bad.join(", ")}` : "" });
  }
  const ib = channel === "blog_ko" || channel === "blog_en" ? inblogChecks(inblog) : [];
  return [...out, ...ib, ...keywordChecks(raw, channel, keywords, inblog), ...linkChecks(raw, channel, library)];
}

// 가이드 8절 점검 항목. 자동 보완(runDraft)과 "점검 항목 고치기"가 같은 문구로 고쳐 달라고 한다
const RULE_TEXT: Record<string, string> = {
  title: "H1 제목 한 줄로 시작한다. 제목 형태는 가이드 3절 '제목과 소제목'에 따라 글의 목적에 맞게 고른다.",
  title_one: "제목을 한 문장으로 합친다. 두 문장·콜론으로 나뉜 부분 중 뜻이 겹치는 것은 빼고, 남길 내용은 한 문장 안에 넣는다.",
  question_headings: "질문형 소제목을 절반 이하로 줄인다. 나머지는 그 섹션의 결론을 담은 단정형이나 명사형으로 바꾼다. 키워드는 유지한다.",
  bare_url: "드러난 URL을 지우고, 그 출처를 글 끝 '## 참고 자료' 목록에 '- [출처 이름·문서 제목](URL)'로 옮긴다.",
  external_inline: "본문의 외부 출처 하이퍼링크는 링크를 풀어 글자만 남기고, 그 출처를 글 끝 '## 참고 자료' 목록에 '- [출처 이름·문서 제목](URL)'로 옮긴다. 인포시즈 글·페이지(infocz.co.kr, infocz.ai) 링크는 본문에 둔다.",
  product_names: "쓰지 않는 제품명·표기를 팩트 시트 '제품 현황과 표기'의 표기로 바꾸고, 운영하지 않는 제품은 문장에서 뺀다.",
  answer_first: "H1 바로 아래 첫 문단 2~3문장에 정의·결론을 먼저 쓴다. 소제목·표·목록으로 시작하지 않는다.",
  headings: "소제목(##) 수를 채널 기준 범위에 맞춘다.",
  table: "핵심 비교나 정리를 표로 1개 이상 넣는다.",
  numbers: "수치를 1개 이상 넣고, 외부 수치마다 출처를 단다.",
  length: "분량을 채널 범위 안으로 맞춘다(참고 자료 제외). 늘릴 때도 새 사실을 지어내지 않는다.",
  banned: "금지 표현을 구체적인 말로 바꾼다.",
  kw_primary: "주 키워드를 제목과 첫 문단 답변에 자연스럽게 넣는다(가이드 9절).",
  kw_cover: "빠진 보조 키워드를 본문에 자연스럽게 넣는다. 억지로 넣을 자리가 없으면 소제목 하나를 그 질문으로 쓴다.",
  kw_place: "빠진 키워드를 배정된 자리(소제목·메타 설명·태그 등)에 넣는다. 문장이 어색해지면 다른 표현을 유지한다.",
  internal_links: "블로그 글 링크는 <related_posts> 목록의 URL로만 건다. 목록에 없는 블로그 주소는 링크를 지우고 글자만 남긴다. 링크가 없으면 맥락이 맞는 글 1~2개를 본문 문장 안에 [글 제목](URL)로 건다.",
  inblog_fields: "글 맨 앞 frontmatter의 인블로그 항목을 기준에 맞춘다: title 60자, description(부제) 160자, meta_title 60자, meta_description 160자, cta_text 30자 이내, tags는 정해진 카테고리 1~3개. 빈 항목은 채운다.",
  inblog_slug: "frontmatter의 slug를 영문 소문자·숫자·하이픈만 쓴 3~6단어로 고친다(예: ontology-based-ai-vs-rag).",
  kw_stuffing: "많이 반복된 키워드 일부를 대명사나 다른 표현으로 바꾼다. 제목·첫 문단·소제목의 키워드는 유지한다.",
};

export function fixFeedback(checks: Check[]): string {
  const failed = checks.filter((c) => !c.ok);
  return [
    "자동 점검에서 아래 항목이 기준에 맞지 않는다. 이 항목만 고치고 나머지 내용·사실·출처는 유지한다.",
    ...failed.map((c) => `- ${c.label}${c.detail ? ` (${c.detail})` : ""}: ${RULE_TEXT[c.key] ?? "가이드 기준에 맞춘다."}`),
  ].join("\n");
}
