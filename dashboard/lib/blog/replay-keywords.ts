import { measure, splitFrontmatter, metaDescription, type Check } from "./check.ts";
import type { Channel } from "./types.ts";

// 재생 화면용 키워드 도우미. 파이프라인의 keywords.ts(keywordHits)와 같은 기준을 재생 쪽에서만 쓰도록 작게 따로 둔다.
// ponytail: keywords.ts가 머지되면 kwRegex/keywordHits를 그쪽 것으로 바꿔도 된다(결과 같음).
export type Tier = "core" | "modifier" | "variant";
export type Place = "title" | "lead" | "h2" | "meta" | "tags";
export type RKeyword = { term: string; tier: Tier; role: "primary" | "secondary"; place: Place[]; why: string; evidence?: string };

const TIERS = new Set(["core", "modifier", "variant"]);
const PLACES = new Set(["title", "lead", "h2", "meta", "tags"]);
// 주제 spec.keywords(선택 필드)를 믿지 않고 모양을 확인해 읽는다. 없으면 빈 배열
export function topicKeywords(spec: unknown): RKeyword[] {
  const ks = (spec as { keywords?: unknown } | null)?.keywords;
  if (!Array.isArray(ks)) return [];
  return ks.filter((k): k is RKeyword => !!k && typeof k.term === "string" && k.term.trim() !== "" && TIERS.has(k.tier))
    .map((k) => ({ ...k, role: k.role === "primary" ? "primary" : "secondary", place: Array.isArray(k.place) ? k.place.filter((p) => PLACES.has(p)) : [], why: String(k.why ?? "") }));
}

// 개발 미리보기(?kwdemo=1)용 예시 세트. 화면 어디에도 링크하지 않는다
export const DEMO_KEYWORDS: RKeyword[] = [
  { term: "생성형 AI PoC", tier: "core", role: "primary", place: ["title", "lead", "meta"], why: "이 질문군 11개 중 8개 검색에 엔진이 '생성형 AI PoC'를 추가" },
  { term: "망분리", tier: "core", role: "secondary", place: ["h2", "tags"], why: "금융권 질문 11개 중 6개 검색에 추가, 인용 페이지 4곳의 주제 키워드" },
  { term: "규제 완화", tier: "core", role: "secondary", place: ["h2"], why: "이 질문군 11개 중 4개 검색에 추가, 경쟁사만 노출되고 인포시즈 0건" },
  { term: "금융권", tier: "core", role: "secondary", place: ["lead", "tags"], why: "이 질문군 11개 중 5개 검색에 엔진이 추가" },
  { term: "2026", tier: "modifier", role: "secondary", place: ["title"], why: "질문의 67%에 엔진이 '2026'을 붙여 검색, 국내 AX는 제목 연도가 상위 3위 비율을 높임(56.5% vs 55.0%)" },
];

// 대소문자 무시, 한글은 띄어쓰기 차이 허용(조사가 붙어도 잡힘), 라틴 문자 끝은 단어 경계. 용어의 특수문자는 이스케이프
export function kwRegex(term: string) {
  const esc = [...term.replace(/\s+/g, "")].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*");
  const pre = /^[a-z0-9]/i.test(term) ? "(?<![A-Za-z0-9])" : "", post = /[a-z0-9]$/i.test(term) ? "(?![A-Za-z0-9])" : "";
  return new RegExp(pre + esc + post, "gi");
}
const has = (text: string, term: string) => kwRegex(term).test(text);
export const tagOf = (term: string) => "#" + term.replace(/\s+/g, "");
const norm = (t: string) => t.replace(/^#/, "").replace(/\s+/g, "").toLowerCase();

// 자리별 원문. title = H1(없으면 첫 줄), lead = H1 다음 첫 문단, h2 = ## 줄, meta = frontmatter description, tags = 해시태그·태그 줄
export function kwZones(md: string): Record<Place, string> {
  const { meta, body } = splitFrontmatter(md);
  const lines = body.split("\n");
  const paras = body.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const hasH1 = /^#\s/.test(paras[0] ?? "");
  return {
    title: hasH1 ? paras[0] : (lines[0] ?? ""),
    lead: paras.slice(1).find((b) => !/^(#|\||[-*] |\d+\. |>|---)/.test(b)) ?? "",
    h2: lines.filter((l) => /^##\s/.test(l)).join("\n"),
    meta: metaDescription(meta) ?? "",
    tags: hashtags(body).join(" "),
  };
}
export const hashtags = (body: string) => body.split("\n").filter((l) => !/^#{1,6}\s/.test(l)).flatMap((l) => l.match(/(?<=^|\s)#[^\s#[\]()]+/g) ?? []);

export type KwPlace = Place | "body";
export type KwHit = { term: string; role: RKeyword["role"]; count: number; places: KwPlace[] };

// 용어마다 등장 횟수(참고 자료 제외 본문)와 놓인 자리
export function keywordHits(md: string, kws: Pick<RKeyword, "term" | "role">[]): KwHit[] {
  const z = kwZones(md), body = measure(md, "blog_ko").body;
  const rest = body.split(/\n\s*\n/).filter((b) => ![z.title, z.lead].includes(b.trim()) && !/^##?\s/.test(b.trim())).join("\n");
  return kws.map((k) => {
    const places: KwPlace[] = (["title", "lead", "h2", "meta"] as const).filter((p) => has(z[p], k.term));
    if (hashtags(body).some((t) => norm(t) === norm(k.term))) places.push("tags");
    if (has(rest, k.term)) places.push("body");
    return { term: k.term, role: k.role, count: body.match(kwRegex(k.term))?.length ?? 0, places };
  });
}

// 반복 기준: 1,000자당 3회(가이드 9절). 짧은 글도 제목·첫 문단·태그 몫으로 최소 4회는 허용
export const KW_DENSITY = 3;
const limit = (len: number) => Math.max(4, (KW_DENSITY * len) / 1000);
export const PLACE_LABEL: Record<KwPlace, string> = { title: "제목", lead: "첫 문단", h2: "소제목", meta: "메타 설명", tags: "태그", body: "본문" };

// 지금까지 쓴 글의 키워드 상태(집필 중 체크리스트와 점검이 같이 쓴다)
export function kwStatus(md: string, kws: RKeyword[]) {
  const hits = keywordHits(md, kws);
  const len = measure(md, "blog_ko").body.length;
  const p = hits.find((h) => h.role === "primary");
  const sec = hits.filter((h, i) => h.role === "secondary" && kws[i].tier !== "modifier");
  return {
    hits, primary: p ?? null,
    found: sec.filter((h) => h.count > 0).length, total: sec.length, missing: sec.filter((h) => !h.count).map((h) => h.term),
    over: hits.filter((h) => h.count > limit(len)),
  };
}

// 점검 단계 키워드 항목. 키워드가 없으면 빈 배열
export function kwChecks(md: string, channel: Channel, kws: RKeyword[]): Check[] {
  if (!kws.length) return [];
  const s = kwStatus(md, kws), out: Check[] = [];
  if (s.primary) {
    const miss = (["title", "lead"] as const).filter((z) => !s.primary!.places.includes(z)).map((z) => PLACE_LABEL[z]);
    out.push({ key: "kw_primary", label: "주 키워드 배치", ok: !miss.length, detail: miss.length ? `${s.primary.term}: ${miss.join("·")}에 없음` : `${s.primary.term} · 제목·첫 문단` });
  }
  if (s.total) out.push({ key: "kw_cover", label: "보조 키워드 포함", ok: s.found / s.total >= 0.6, detail: `${s.found}/${s.total}${s.missing.length ? ` (빠짐: ${s.missing.join(", ")})` : ""}` });
  const zones = channel === "naver" || channel === "linkedin" ? ["title", "lead", "h2", "tags"] : ["title", "lead", "h2", "meta"];
  const targets = kws.flatMap((k, i) => k.place.filter((p) => zones.includes(p) && !(k.role === "primary" && (p === "title" || p === "lead"))).map((p) => ({ k, p, ok: s.hits[i].places.includes(p) })));
  if (targets.length) {
    const miss = targets.filter((t) => !t.ok);
    out.push({ key: "kw_place", label: "키워드 자리", ok: miss.length <= Math.floor(targets.length / 2),
      detail: `${targets.length - miss.length}/${targets.length}${miss.length ? ` (빠짐: ${miss.map((t) => `${t.k.term}→${PLACE_LABEL[t.p]}`).join(", ")})` : ""}` });
  }
  out.push({ key: "kw_stuffing", label: "키워드 남용", ok: !s.over.length,
    detail: s.over.length ? s.over.map((h) => `${h.term} ${h.count}회`).join(", ") + ` (1,000자당 ${KW_DENSITY}회 이하)` : `가장 많은 키워드 ${Math.max(...s.hits.map((h) => h.count))}회 · 1,000자당 ${KW_DENSITY}회 이하` });
  return out;
}

// 렌더된 HTML(renderMd 결과)의 텍스트 부분에서만 키워드를 <mark>로 감싼다. 태그·속성은 건드리지 않는다
export function markKeywords(html: string, kws: Pick<RKeyword, "term" | "role">[]) {
  if (!kws.length) return html;
  const order = kws.map((k, i) => ({ k, i })).sort((a, b) => b.k.term.length - a.k.term.length); // 긴 용어 먼저
  const re = new RegExp(order.map(({ k }) => `(${kwRegex(k.term).source})`).join("|"), "gi");
  return html.split(/(<[^>]*>)/).map((part) => part.startsWith("<") ? part : part.replace(re, (m, ...g) => {
    const j = g.slice(0, order.length).findIndex((x) => x !== undefined), { k, i } = order[j];
    return `<mark class="kw kw-${k.role}" data-kw="${i}">${m}</mark>`;
  })).join("");
}

// 파생 초안(네이버·LinkedIn)에서 키워드가 태그로 남았는지. 수식어는 태그로 만들지 않는다(가이드 9절)
export type TagFate = { term: string; tag: string; fate: "kept" | "split" | "dropped" | "modifier"; parts: string[] };
export function tagFates(md: string, kws: RKeyword[]) {
  const tags = hashtags(splitFrontmatter(md).body);
  const used = new Set<string>();
  const fates: TagFate[] = kws.map((k) => {
    const n = norm(k.term);
    if (k.tier === "modifier") return { term: k.term, tag: tagOf(k.term), fate: "modifier", parts: [] };
    const exact = tags.find((t) => norm(t) === n);
    if (exact) { used.add(exact); return { term: k.term, tag: exact, fate: "kept", parts: [] }; }
    const parts = tags.filter((t) => norm(t).length >= 2 && n.includes(norm(t)));
    parts.forEach((t) => used.add(t));
    return { term: k.term, tag: tagOf(k.term), fate: parts.length ? "split" : "dropped", parts };
  });
  return { fates, tags, other: tags.filter((t) => !used.has(t)) };
}

// 재생 본문 블록의 자리: 0번 블록은 제목, 그다음 첫 문단 블록은 첫 문단, ## 블록은 소제목
export function blockPlaces(blocks: string[]): KwPlace[] {
  const lead = blocks.findIndex((b, i) => i > 0 && !/^(#|\||[-*] |\d+\. |>|---)/.test(b));
  return blocks.map((b, i) => (i === 0 && /^#\s/.test(b) ? "title" : i === lead ? "lead" : /^##\s/.test(b) ? "h2" : "body"));
}

// evidence 문자열에서 시각화할 수치를 뽑는다: 질문 비중(%), 인용 페이지 수, 경쟁사만 노출된 검색 수, 인용 표기 비중
export type KwStat = { share: number | null; asked: string | null; pages: number | null; compOnly: number | null; variant: number | null };
export function kwStat(evidence: string | undefined): KwStat {
  const s = evidence ?? "";
  const q = s.match(/질문\s*(\d+)개\s*중\s*(\d+)개(?:\s*\((\d+)%\))?/);
  const share = q ? (q[3] ? Number(q[3]) : Math.round((Number(q[2]) / Number(q[1])) * 100)) : null;
  const pages = s.match(/인용 페이지\s*([\d,]+)곳/);
  const comp = s.match(/검색\s*([\d,]+)건에 경쟁사/);
  const variant = s.match(/인용 표기[^·]*?(\d+)%/);
  const n = (m: RegExpMatchArray | null) => (m ? Number(m[1].replace(/,/g, "")) : null);
  return { share, asked: q ? `${q[2]}/${q[1]}` : null, pages: n(pages), compOnly: n(comp), variant: variant ? Number(variant[1]) : null };
}
