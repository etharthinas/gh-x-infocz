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
  return { body, size: RULES[channel].unit === "words" ? body.split(/\s+/).filter(Boolean).length : body.length };
}

export function checkDraft(raw: string, channel: Channel): Check[] {
  const md = splitFrontmatter(raw).body;
  const r = RULES[channel];
  const { body, size } = measure(raw, channel);
  const lines = body.split("\n");
  const h2 = lines.filter((l) => /^##\s/.test(l)).length;
  const out: Check[] = [];

  if (channel !== "linkedin") {
    out.push({ key: "title", label: "H1 제목", ok: /^#\s+\S/.test(lines[0] ?? ""), detail: lines[0]?.slice(0, 80) ?? "" });
    // H1 다음 첫 비어 있지 않은 블록이 소제목·표·목록이 아닌 문단이어야 한다
    const first = body.split(/\n\s*\n/).slice(1).find((b) => b.trim()) ?? "";
    const isPara = !!first && !/^(#|\||[-*] |\d+\. )/.test(first.trim());
    out.push({ key: "answer_first", label: "첫 문단에 답", ok: isPara && (channel === "blog_en" ? first.split(/\s+/).filter(Boolean).length <= 120 : first.length <= 600), detail: first.slice(0, 120) });
  }
  out.push({ key: "headings", label: "소제목 수", ok: h2 >= r.h2[0] && h2 <= r.h2[1], detail: `${h2}개 (기준 ${r.h2[0]}~${r.h2[1]})` });
  if (channel !== "linkedin") {
    out.push({ key: "table", label: "표", ok: /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)+\|?[ \t]*$/m.test(body), detail: "" });
  }
  out.push({ key: "numbers", label: "수치 포함", ok: /\d/.test(lines.filter((l) => !/^#/.test(l)).join("\n")), detail: "" });
  out.push({ key: "length", label: "분량", ok: size >= r.min && size <= r.max, detail: `${size.toLocaleString()}${r.unit === "words" ? "단어" : "자"} (기준 ${r.min.toLocaleString()}~${r.max.toLocaleString()})` });
  const lower = md.toLowerCase();
  const hit = BANNED.filter((w) => lower.includes(w.toLowerCase()));
  out.push({ key: "banned", label: "금지 표현", ok: hit.length === 0, detail: hit.join(", ") });
  return out;
}

// 가이드 8절 점검 항목. 자동 보완(runDraft)과 "점검 항목 고치기"가 같은 문구로 고쳐 달라고 한다
const RULE_TEXT: Record<string, string> = {
  title: "H1 제목 한 줄로 시작하고, 제목은 실제 질문 문장이거나 질문에 대한 답으로 쓴다.",
  answer_first: "H1 바로 아래 첫 문단 2~3문장에 정의·결론을 먼저 쓴다. 소제목·표·목록으로 시작하지 않는다.",
  headings: "소제목(##) 수를 채널 기준 범위에 맞춘다.",
  table: "핵심 비교나 정리를 표로 1개 이상 넣는다.",
  numbers: "수치를 1개 이상 넣고, 외부 수치마다 출처를 단다.",
  length: "분량을 채널 범위 안으로 맞춘다(참고 자료 제외). 늘릴 때도 새 사실을 지어내지 않는다.",
  banned: "금지 표현을 구체적인 말로 바꾼다.",
};

export function fixFeedback(checks: Check[]): string {
  const failed = checks.filter((c) => !c.ok);
  return [
    "자동 점검에서 아래 항목이 기준에 맞지 않는다. 이 항목만 고치고 나머지 내용·사실·출처는 유지한다.",
    ...failed.map((c) => `- ${c.label}${c.detail ? ` (${c.detail})` : ""}: ${RULE_TEXT[c.key] ?? "가이드 기준에 맞춘다."}`),
  ].join("\n");
}
