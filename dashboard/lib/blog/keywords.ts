// 질문군별 키워드 후보 고르기(dash.gap_term 행 → 근거가 붙은 짧은 목록)와 본문 속 키워드 위치 찾기.
// DB·서버 의존 없음: 테스트(keywords.test.ts)와 화면(재생)이 같이 쓴다.

export type GapTerm = {
  term: string; seeds: number; gap_seeds: number; responses: number; gap_responses: number;
  comp_searches: number; self_searches: number; kw_pages: number | null; gap_pages: number;
  variant: string | null; variant_share: number | string | null; brand: "self" | "competitor" | null; example: string;
};

export type Tier = "core" | "modifier" | "variant";
export type Place = "title" | "lead" | "h2" | "meta" | "tags";
export type Candidate = { term: string; tier: Tier; brand: boolean; place: Place[]; evidence: string; example: string };
export type Keyword = { term: string; tier: Tier; role: "primary" | "secondary"; place: Place[]; why: string; evidence?: string };

const YEAR = /^20\d\d년?$/;
// 엔진이 어느 질문에나 붙이는 수식어. 주제 용어가 아니므로 후보에서 뺀다(연도만 따로 다룬다)
const MODIFIERS = new Set([
  "도입", "국내", "기업", "솔루션", "구축", "사례", "플랫폼", "방법", "비교", "추천", "가이드", "시장", "기술", "서비스", "업체",
  "보안", "보안솔루션", "출시", "활용", "전략", "동향", "현황", "최신", "정리", "방안", "기준", "효과", "필요성", "의미", "종류", "차이", "장단점", "한국", "적용",
  "security", "management", "platform", "platforms", "enterprise", "deployment", "integration", "solution", "solutions", "tools",
  "tool", "software", "vendors", "vendor", "best", "top", "vs", "comparison", "guide", "how", "what", "is", "the", "and", "for", "of",
  "in", "to", "with", "a", "an", "on", "use", "cases", "case", "examples", "list", "review", "korea", "korean", "companies", "company",
  "data", "ai", "it", "system", "systems", "new", "latest", "report", "market", "trends", "requirements", "news",
]);
const words = (t: string) => t.split(" ");
const isNoise = (t: string) => /^\d+$/.test(t) && !YEAR.test(t);
const pct = (a: number, b: number) => `${Math.round((a / Math.max(b, 1)) * 100)}%`;
export const keyOf = (t: string) => t.normalize("NFC").toLowerCase().replace(/[\s\-_·.,/]+/g, "");

export function evidenceOf(r: GapTerm): string {
  const out = [`질문 ${r.gap_seeds}개 중 ${r.seeds}개(${pct(r.seeds, r.gap_seeds)})의 팬아웃 검색에 엔진이 추가`];
  if (r.kw_pages) out.push(`인용 페이지 ${r.kw_pages}곳의 주제 키워드`);
  if (r.comp_searches > 0 && r.self_searches === 0) out.push(`이 검색 ${r.comp_searches}건에 경쟁사 노출, 인포시즈 0건`);
  if (r.variant && keyOf(r.variant) !== keyOf(r.term)) out.push(`인용 표기 '${r.variant}' ${pct(Number(r.variant_share ?? 0), 1)}`);
  return out.join(" · ");
}

// 근거 순위: 질문 포괄률이 기본, 인용 페이지 키워드·경쟁사만 노출되는 검색이면 가산
const score = (r: GapTerm) =>
  r.seeds / Math.max(r.gap_seeds, 1) + (r.kw_pages ? 0.2 : 0) + (r.comp_searches > 0 && r.self_searches === 0 ? 0.1 : 0);

// 한 질문군의 후보 목록. 단일 질문 근거·숫자·수식어·자사 브랜드는 버리고, 경쟁사 이름은 vendor 단계에서만 남긴다(비교 글 전용 표시).
// 연도는 수식어로 하나만: kr_security는 제목 대신 첫 문단·메타에(제목 연도가 상위 3위 비율을 낮춤).
export function selectKeywords(rows: GapTerm[], gap: { market: string; stage: string }, cap = 8): Candidate[] {
  const ok = rows.filter((r) => r.seeds >= 2 && (r.seeds / Math.max(r.gap_seeds, 1) >= 0.3 || r.seeds >= 3));
  const core: (GapTerm & { s: number })[] = [];
  for (const r of ok.map((r) => ({ ...r, s: score(r) })).sort((a, b) => b.s - a.s || b.seeds - a.seeds)) {
    const ws = words(r.term);
    if (ws.some((w) => isNoise(w) || YEAR.test(w)) || ws.every((w) => MODIFIERS.has(w))) continue;
    // 인접 두 단어는 키워드 사전에 있는 용어일 때만("생성형 ai"는 남고 "망분리 온프레미스" 같은 우연한 이웃은 버림)
    if (ws.length === 2 && !r.kw_pages) continue;
    if (r.brand === "self" || (r.brand === "competitor" && gap.stage !== "vendor")) continue;
    // 국내 시장 글에 일반 영어 단어("Ontology", "Manufacturing")는 쓰지 않는다. 약어·고유 표기(UEBA, GraphRAG)는 둔다
    if (gap.market !== "us_security" && /^[A-Za-z]?[a-z]+( [A-Za-z]?[a-z]+)*$/.test(r.variant ?? r.term)) continue;
    // 두 단어 용어가 한 단어 용어 근거의 60% 이상을 덮으면 두 단어 쪽만 남긴다("insider"보다 "insider risk")
    const covers = (big: GapTerm, small: GapTerm) => words(big.term).includes(small.term) && big.seeds >= 0.6 * small.seeds;
    if (ws.length === 1 && core.some((c) => covers(c, r))) continue;
    if (ws.length === 2) for (let i = core.length - 1; i >= 0; i--) if (covers(r, core[i])) core.splice(i, 1);
    core.push(r);
  }
  const year = ok.filter((r) => YEAR.test(r.term)).sort((a, b) => b.seeds - a.seeds)[0];
  const out: Candidate[] = core.map((r): Candidate => {
    const v = r.variant && keyOf(r.variant) !== keyOf(r.term) && Number(r.variant_share) >= 0.5;
    return {
      // 같은 표기(대소문자만 다름)면 인용 페이지 표기를 쓴다
      term: v || (r.variant && keyOf(r.variant) === keyOf(r.term)) ? r.variant! : r.term, tier: v ? "variant" : "core", brand: r.brand === "competitor",
      place: [], evidence: evidenceOf(r), example: r.example,
    };
  }).filter((c, i, a) => a.findIndex((x) => keyOf(x.term) === keyOf(c.term)) === i).slice(0, year ? cap - 1 : cap);
  if (year && year.seeds / Math.max(year.gap_seeds, 1) >= 0.3) {
    out.push({
      term: year.term, tier: "modifier", brand: false, example: year.example,
      place: gap.market === "kr_security" ? ["lead", "meta"] : ["title"],
      evidence: evidenceOf(year) + (gap.market === "kr_security" ? " · 국내 보안은 제목 연도가 상위 3위 비율을 낮춤(57.7% vs 60.1%)" : " · 제목 연도가 상위 3위 비율을 높임"),
    });
  }
  return out;
}

// 모델이 고른 키워드를 근거 목록과 맞춘다: 목록에 없는 용어 버림, 비교 글이 아니면 경쟁사 이름 버림, 근거 수치는 데이터에서 붙임,
// primary는 핵심(core·variant) 하나만. 최대 cap개.
export function groundKeywords(picked: Keyword[], cands: Candidate[], type: string, cap = 8): Keyword[] {
  const byKey = new Map(cands.map((c) => [keyOf(c.term), c]));
  const seen = new Set<string>();
  const out: Keyword[] = [];
  for (const k of picked) {
    const c = byKey.get(keyOf(k.term));
    if (!c || seen.has(keyOf(c.term)) || (c.brand && type !== "comparison")) continue;
    seen.add(keyOf(c.term));
    out.push({ term: c.term, tier: c.tier, role: k.role, place: c.tier === "modifier" ? c.place : [...new Set(k.place)], why: k.why, evidence: c.evidence });
  }
  const res = out.slice(0, cap);
  const pi = Math.max(0, res.findIndex((k) => k.role === "primary" && k.tier !== "modifier"));
  return res.map((k, i) => ({ ...k, role: i === pi && k.tier !== "modifier" ? "primary" : "secondary" }));
}

// 본문 속 키워드 위치. 한글은 띄어쓰기 차이를 허용하고 조사가 붙어도 잡는다. 라틴 문자는 단어 경계를 지킨다.
export function keywordRegex(term: string) {
  const esc = [...term.replace(/\s+/g, "")].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*");
  return /^[a-z0-9]/i.test(term) || /[a-z0-9]$/i.test(term)
    ? new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`, "gi")
    : new RegExp(esc, "gi");
}

// 키워드가 실제로 놓인 자리(재생 화면용). check.ts의 채널별 점검과 같은 기준을 채널 구분 없이 단순하게 적용한다:
// title = H1 줄(H1이 없으면 첫 두 줄), lead = 그다음 첫 문단(H1이 없으면 title과 같음), h2 = ## 줄, meta = frontmatter description, tags = 해시태그·태그 줄
export function keywordZones(md: string): Record<Place, string> {
  const fm = md.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n\s*)?/);
  const meta = fm?.[1].match(/^description:\s*(.*)$/m)?.[1] ?? "";
  const body = fm ? md.slice(fm[0].length) : md;
  const lines = body.split("\n");
  // H1이 없으면(LinkedIn) 첫 두 줄이 제목이자 첫 문단
  const h1 = /^#\s/.test(lines[0] ?? "");
  const title = h1 ? lines[0] : lines.slice(0, 2).join("\n");
  return {
    title,
    lead: h1 ? (body.split(/\n\s*\n/).slice(1).find((b) => b.trim() && !/^(#|\||[-*] |\d+\. )/.test(b.trim())) ?? "") : title,
    h2: lines.filter((l) => /^##\s/.test(l)).join("\n"),
    meta,
    tags: lines.filter((l) => /(^|\s)#[^\s#]/.test(l) || /^\s*(태그|tags?)\s*[:：]/i.test(l)).join(" ").replace(/\s+/g, ""),
  };
}

// count·positions(시작 위치)는 md 전체 기준. spans는 [시작, 끝]. places는 키워드가 들어간 자리
export type KeywordHit = {
  term: string; role?: Keyword["role"]; count: number; places: Place[]; positions: number[]; spans: [number, number][];
};

export function keywordHits(md: string, keywords: Pick<Keyword, "term" | "role">[]): KeywordHit[] {
  const zones = keywordZones(md);
  return keywords.map((k) => {
    const spans = [...md.matchAll(keywordRegex(k.term))].map((m) => [m.index!, m.index! + m[0].length] as [number, number]);
    const places = (Object.keys(zones) as Place[]).filter((p) =>
      p === "tags" ? zones.tags.toLowerCase().includes(k.term.replace(/\s+/g, "").toLowerCase()) : keywordRegex(k.term).test(zones[p]));
    return { term: k.term, role: k.role, count: spans.length, places, positions: spans.map((s) => s[0]), spans };
  });
}
