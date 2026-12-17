import "server-only";
import { getDoc, getGuide } from "./guide";
import { numberedGuide } from "./guide-items";
import type { Gap } from "./gaps";
import { INBLOG_TAGS } from "./inblog-config";
import type { Post } from "./links";
import { CHANNEL_LABEL, deriveLang, TOPIC_LABEL, type Channel, type TopicSpec } from "./types";


// 가이드는 DB의 최신 버전, 팩트 시트는 배포 고정. 둘 다 system에 두고 캐시한다
export async function systemPrompt() {
  return [
    "당신은 인포시즈(INFOCZ)의 콘텐츠 에디터다. 아래 작성 가이드와 팩트 시트를 지켜 글을 쓴다.",
    "인포시즈에 관한 수치·고객·성과는 팩트 시트에 있는 것만 쓴다. 없으면 문장 끝에 [확인 필요: 무엇] (영문은 [verify: what])을 붙인다. 외부 사실도 가이드 4절에 해당하면(출처 하나뿐, 출처끼리 다름, 합치거나 계산한 수치, 바뀔 수 있는 규제) 같은 표시를 붙인다.",
    "외부 사실은 웹 검색으로 확인한 것만 쓴다. 외부 출처는 본문에 링크를 걸지 않고, 글 끝 '## 참고 자료'(영문은 '## References') 목록에 '- [출처 이름·문서 제목](URL)'로 모은다. 본문 하이퍼링크는 인포시즈 글·페이지(infocz.co.kr, infocz.ai)만 건다. URL 문자열은 어디에도 드러내지 않는다.",
    "가이드 항목 앞의 [1-3] 같은 표시는 항목 번호다. 본문에 옮겨 쓰지 않는다.",
    "<guide>\n" + numberedGuide((await getGuide()).body_md) + "\n</guide>",
    "<facts>\n" + (await getDoc("facts")).body_md + "\n</facts>",
  ].join("\n\n");
}

export function topicsPrompt(gaps: Gap[], existing: string[], n = 5) {
  return [
    gaps.length === 1
      ? `GEO 매일 측정(최근 7일, Claude)에서 인포시즈가 빠진 답변이 많은 질문군 하나다. 이 질문군에 답하는 블로그 주제 ${n}개를 제안하라. 서로 다른 질문을 노리게 한다.`
      : `GEO 매일 측정(최근 7일, Claude)에서 인포시즈가 빠진 답변이 많은 질문군 목록이다. 여기서 블로그 주제 ${n}개를 제안하라.`,
    "- 입력 수치: responses는 최근 7일 실제 답변 수, missed는 그중 인포시즈가 빠진 답변 수, mention_rate는 전체 질문 기준으로 환산한 언급률이다. rationale에서 '매일 측정 최근 7일'임을 밝힌다.",
    "- 가이드 2절 표에 따라 시장·퍼널 단계에 맞는 글 유형(type)을 고른다. problem·tech_name 단계를 우선한다.",
    "- 보도자료형은 제안하지 않는다. case 유형은 팩트 시트에 해당 사례 수치가 있을 때만 제안한다.",
    "- 아래 '이미 있는 주제'와 겹치는 주제는 내지 않는다.",
    "- queries에는 입력 데이터의 질의 문장을 그대로 쓴다. rationale에는 입력 데이터의 수치를 인용한다.",
    "- keywords는 그 주제가 나온 질문군의 keywords 후보에서만 고른다(term·tier는 그대로). 가이드 9절에 따라 primary 하나와 secondary를 정하고 자리(place)를 배정한다. brand 후보는 comparison 유형일 때만 쓴다. why에는 후보 evidence의 수치를 인용한다. 후보가 없으면 빈 배열.",
    "- 제목·outline은 고른 키워드 배치(가이드 9절)를 반영한다. example은 엔진이 실제로 던진 팬아웃 검색어다.",
    "- 제목은 한 문장으로 쓰고, 형태는 가이드 3절 '제목과 소제목'에 따라 주제와 목적에 맞게 고른다. 제안하는 주제들의 제목이 모두 질문형이 되지 않게 한다. outline의 질문형 소제목은 절반 이하로 한다.",
    "<gaps>\n" + JSON.stringify(gaps, null, 1) + "\n</gaps>",
    "<existing_titles>\n" + (existing.join("\n") || "(없음)") + "\n</existing_titles>",
  ].join("\n");
}

export function uploadPrompt(note: string, imageCount: number) {
  return [
    `사용자가 직접 올린 자료(이미지 ${imageCount}장, 메모)로 블로그 주제 하나를 만든다. 이미지는 긴 페이지 한 장을 위에서부터 자른 조각일 수 있다.`,
    "- brief: 자료에 담긴 인포시즈·제품 관련 사실, 주장, 기능, 단계 설명을 빠짐없이 옮긴다. 이미지 속 글자는 그대로 옮긴다. 'image or video' 같은 자리표시, 메뉴, 버튼 문구는 뺀다. 자료에 없는 내용은 넣지 않는다.",
    "- question: 잠재 고객이 AI에게 물을 법한 질문으로 쓴다.",
    "- title: 그 질문에 답하는 글의 제목을 한 문장으로 쓴다. 형태는 가이드 3절 '제목과 소제목'을 따른다. 홍보 문구를 그대로 제목으로 쓰지 않는다.",
    "- queries: 측정 데이터가 없으므로, 이 글이 답할 예상 검색 질문 2~4개를 쓴다.",
    "- market·stage·type: 가이드 2절 표를 따른다. 보도자료형은 고르지 않는다.",
    "- rationale: 자료에서 무엇을 가져왔고 어떤 질문을 노리는지 2~3문장.",
    "- facts_needed: 팩트 시트나 brief에 없는 것은 '(팩트 시트에 없음)'으로 표시한다.",
    "<note>\n" + (note.trim() || "(메모 없음)") + "\n</note>",
  ].join("\n");
}

// 키워드 세트는 본문 프롬프트에 역할·자리만 따로 보여 준다(근거 수치는 주제 카드용)
const spec = ({ keywords, ...s }: TopicSpec) =>
  "<topic>\n" + JSON.stringify(s, null, 1) + "\n</topic>" +
  (keywords?.length
    ? "\n<keywords>\n" + keywords.map((k) => `- ${k.term} (${k.role}, ${k.tier}): ${k.place.join(", ") || "본문"}`).join("\n") +
      "\n</keywords>\n키워드는 가이드 9절 배치 규칙을 따른다. 표기는 위 그대로 쓰고, 문장이 어색해지면 넣지 않는다."
    : "");
// 직접 올린 자료가 있으면 그 내용도 인포시즈 사실의 출처로 인정한다
const briefRule = (s: TopicSpec) =>
  s.brief ? "주제의 brief는 인포시즈가 직접 준 자료다. 인포시즈 사실은 팩트 시트와 brief에 있는 것만 쓴다. 둘이 다르면 팩트 시트를 따른다." : "";
const langRule = (c: Channel) => (c === "blog_en" ? "영문으로 쓴다." : "한국어로 쓴다.");
// 인블로그(blog.infocz.ai) 발행 항목: 원본(국문·영문)은 본문과 같은 출력에 frontmatter로 함께 쓴다 (lib/blog/inblog.ts가 꺼내 저장)
export function inblogRule(channel: Channel, mode: "write" | "keep" = "write") {
  if (channel !== "blog_ko" && channel !== "blog_en") return "";
  const en = channel === "blog_en";
  return [
    mode === "keep"
      ? "글 맨 앞의 YAML frontmatter(--- 사이)는 인블로그 발행 항목이다. 출력에도 같은 키로 둔다. 요청이나 본문이 바뀐 만큼만 고치고, 아래 기준을 넘는 값은 기준에 맞게 고친다."
      : "문서 맨 앞에 인블로그 발행 항목을 YAML frontmatter(--- 사이)로 쓴다. 키와 기준은 아래와 같다.",
    `- title: 글 제목. H1과 같은 문장. 60자 이내.`,
    `- description: 제목 아래 부제로 보이는 한 문장, 160자 이내. 첫 문단 답변을 요약한다.`,
    `- meta_title: 검색 결과 제목, 60자 이내. 주 키워드를 앞쪽에 둔다.`,
    `- meta_description: 검색 결과 설명, 160자 이내${en ? "" : "(120자 안팎 권장)"}. 주 키워드와 보조 키워드 하나를 넣는다. description과 같은 문장을 그대로 쓰지 않는다.`,
    `- slug: 주소. 영문 소문자·숫자·하이픈만, 핵심 용어로 3~6단어(예: ontology-based-ai-vs-rag). 연도는 넣지 않는다.`,
    `- tags: 인블로그 카테고리 1~3개. ${Object.keys(INBLOG_TAGS).join(", ")} 중에서만 고른다. 기술·시장 해설 글은 보통 Insight.`,
    `- cover_alt: 대표 이미지(1200×630)에 무엇이 보이면 좋을지 한 문장. 이미지 대체 텍스트로도 쓴다. 125자 이내.`,
    `- cta_text: 글 끝 버튼 문구, 30자 이내${en ? "(e.g. Talk to INFOCZ)" : "(예: 도입 상담 받기)"}.`,
    `- 값은 큰따옴표로 감싼다. tags는 ["Insight"] 형식.${en ? " Write every value in English." : ""}`,
  ].join("\n");
}

const OUTPUT_RULE = "출력은 완성된 마크다운 문서 하나만 쓴다. 문서 앞뒤에 설명·인사·메모를 붙이지 않는다.";

// 서로 참조: 블로그에 실제로 있는 글만 후보로 준다. 후보 밖의 블로그 주소는 만들지 않는다
export function relatedBlock(posts: Post[] | undefined, channel: Channel) {
  if (!posts?.length || channel === "linkedin") return "";
  return [
    "다른 주제의 글도 읽어 보도록 본문에 블로그 글 링크를 건다.",
    "- 아래 <related_posts>에서 이 글의 흐름과 실제로 이어지는 글 1~3개를 골라, 그 내용을 언급하는 본문 문장 안에 [글 제목 또는 자연스러운 구절](URL)로 건다. 참고 자료 섹션이 아니라 본문에 건다.",
    "- URL은 목록에 있는 그대로 쓴다. 목록에 없는 blog.infocz.ai 주소나 글을 지어내지 않는다. 맞는 글이 없으면 링크를 걸지 않는다.",
    "- 링크 문장은 그 글을 읽을 이유를 한 구절로 준다(예: '도입 사례는 ~에서 자세히 다뤘다'). '관련 글:' 목록으로 몰아 붙이지 않는다.",
    "<related_posts>\n" + posts.map((p) => `- ${p.title} | ${p.url}${p.category ? ` | ${p.category}` : ""}${about(p)}`).join("\n") + "\n</related_posts>",
  ].join("\n");
}

// 요점 요약이 있으면 그것을, 없으면(아직 안 만든 글·우리 초안) RSS 요약을 준다
const about = (p: Post) =>
  p.digest ? ` | 요점: ${p.digest.points.join(" / ")} | 링크하기 좋은 때: ${p.digest.link_when}` : p.summary ? ` | ${p.summary}` : "";

// 사이트 글 요점 요약 (lib/blog/posts.ts syncSite)
export function digestPrompt(title: string, body: string) {
  return {
    system: [
      "인포시즈 블로그 글 하나를 읽고, 나중에 다른 글을 쓰는 사람이 이 글로 링크할지 판단할 수 있게 요약한다.",
      "- points: 글이 실제로 말하는 내용만 쓴다. 글에 없는 사실을 보태지 않는다. 보도자료면 누가·무엇을·언제·수치를 살린다.",
      "- link_when: '~을 설명할 때', '~사례를 들 때'처럼 링크가 자연스러운 상황을 구체적으로 쓴다.",
      `- topic 코드: ${Object.entries(TOPIC_LABEL).map(([k, v]) => `${k}=${v}`).join(", ")}. 회사 소식·채용·문화 글은 brand.`,
      "- market 코드: kr_ax=국내 기업 AI 전환, kr_security=국내 보안, us_security=미국 보안.",
      "- stage 코드: problem=문제를 막 인지, tech_name=기술 이름을 알아봄, tech_detail=기술을 깊이 비교, vendor=업체를 고름.",
    ].join("\n"),
    user: `<title>${title}</title>\n<body>\n${body}\n</body>`,
  };
}

const notesBlock = (notes: string) => "<research_notes>\n" + notes + "\n</research_notes>";

// 1단계: 웹 검색으로 사실만 모은다. 본문은 2단계(writePrompt)에서 검색 없이 쓴다.
export function researchPrompt(s: TopicSpec, channel: Channel) {
  return [
    `아래 주제로 ${CHANNEL_LABEL[channel]}을 쓰기 위한 조사 메모를 만든다. 본문은 쓰지 않는다.`,
    "웹 검색으로 외부 사실을 확인한다: 용어 정의, 통계·시장 수치, 규제 조문, 업계 사례.",
    "다른 기업의 제품·사례는 개념 설명이나 사례 제시에 꼭 필요한 것만 찾는다. 업계 사례는 가능하면 기업 이름 없이 쓸 수 있는 것(산업·규모로 설명되는 것)을 고른다.",
    "글에 나올 전문 용어·표준·기관 이름은 '## 용어 풀이' 아래에 비전문가가 이해할 한두 문장 풀이로 적는다(출처가 있으면 붙인다).",
    "인포시즈 관련 사실은 팩트 시트에 있는 것만 적고 출처를 '팩트 시트'로 표시한다.",
    briefRule(s) && "brief의 내용은 출처를 'brief'로 표시해 옮겨 적고, 외부 사실 확인에 집중한다.",
    "형식: 주제별 마크다운 불릿. 사실 하나에 불릿 하나, 각 불릿 끝에 출처 URL을 붙인다. 확인하지 못한 것은 적지 않는다.",
    "출처가 하나뿐인 사실은 불릿 끝에 (단일 출처), 출처끼리 수치·날짜가 다르면 (출처 간 차이: 무엇)을 붙인다. 본문 작성 때 [확인 필요] 표시의 근거가 된다.",
    "출력은 조사 메모만 쓴다. 앞뒤 설명·인사는 붙이지 않는다. 4,000자 이내.",
    spec(s),
  ].filter(Boolean).join("\n");
}

export function writePrompt(s: TopicSpec, channel: Channel, notes: string, posts?: Post[]) {
  return [
    `아래 주제로 ${CHANNEL_LABEL[channel]}을 쓴다. 가이드 5절의 '${s.type}' 유형 구조와 6절의 채널 규칙을 따른다.`,
    "웹 검색은 하지 않는다. 외부 사실은 아래 조사 메모에 있는 것만, 인포시즈 사실은 팩트 시트에 있는 것만 쓴다.",
    "참고 자료 목록의 출처는 조사 메모의 URL로만 쓴다. 조사 메모에 (단일 출처)·(출처 간 차이)로 표시된 사실을 쓰면 [확인 필요: 무엇]을 붙인다.",
    "전문 용어는 조사 메모의 '용어 풀이'를 참고해, 처음 나올 때 쉬운 말로 풀어 쓴다(가이드 3절).",
    "가이드 8절 점검 항목을 모두 만족시킨다.",
    briefRule(s),
    langRule(channel),
    relatedBlock(posts, channel),
    inblogRule(channel),
    OUTPUT_RULE,
    spec(s),
    notesBlock(notes),
  ].filter(Boolean).join("\n");
}

export function revisePrompt(s: TopicSpec, channel: Channel, prev: string, feedback: string, notes: string | null, posts?: Post[]) {
  const derived = channel === "naver" || channel === "linkedin";
  return [
    `아래 ${CHANNEL_LABEL[channel]} 초안을 수정 요청에 맞게 고친다. 요청과 관계없는 부분은 유지한다.`,
    derived || !notes
      ? "원본에 없는 사실은 추가하지 않는다. 가이드 규칙은 계속 지킨다."
      : "웹 검색은 하지 않는다. 새 사실이 필요하면 아래 조사 메모에 있는 것만 쓴다. 가이드 규칙은 계속 지킨다.",
    briefRule(s),
    posts?.length && channel !== "linkedin" ? "블로그 글 링크는 아래 <related_posts>에 있는 URL만 쓴다. 목록에 없는 blog.infocz.ai 링크는 지운다." : "",
    relatedBlock(posts, channel) && "<related_posts>\n" + posts!.map((p) => `- ${p.title} | ${p.url}`).join("\n") + "\n</related_posts>",
    inblogRule(channel, "keep"),
    OUTPUT_RULE,
    spec(s),
    "<draft>\n" + prev + "\n</draft>",
    "<feedback>\n" + feedback + "\n</feedback>",
    !derived && notes ? notesBlock(notes) : "",
  ].filter(Boolean).join("\n");
}

export function derivePrompt(s: TopicSpec, channel: Channel, source: string, from: Channel, posts?: Post[]) {
  const en = deriveLang(channel, from) === "en";
  const translate = (from === "blog_en") !== en;
  return [
    `아래 원본을 ${CHANNEL_LABEL[channel]}용으로 다시 쓴다. 가이드 6절의 해당 채널 규칙을 따른다.`,
    "원본에 없는 사실은 추가하지 않는다.",
    channel === "naver" || channel === "linkedin" ? "원본 링크 자리에는 [원본 링크]라고 쓴다." : "글 끝 참고 자료 목록은 그대로 유지한다. 본문에 외부 출처 하이퍼링크가 있으면 링크를 풀어 글자만 남기고 그 출처를 참고 자료 목록으로 옮긴다.",
    channel === "linkedin" ? "" : "원본 본문의 블로그 글 링크는 유지한다." + (posts?.length ? " 언어가 바뀌어 맞는 글이 아래 목록에 없으면 링크를 지우고 글자만 남긴다.\n<related_posts>\n" + posts.map((p) => `- ${p.title} | ${p.url}`).join("\n") + "\n</related_posts>" : ""),
    translate
      ? (en
        ? "영문으로 쓴다. 직역하지 말고 미국 보안 실무자가 읽는 글로 다시 쓴다(가이드 6.4의 어휘·톤). [확인 필요: …]는 [verify: …]로 바꾼다."
        : "한국어로 쓴다. 직역하지 말고 국내 독자가 읽는 글로 다시 쓴다(가이드 3절 보이스). [verify: …]는 [확인 필요: …]로 바꾼다.")
      : en ? "영문으로 쓴다." : "한국어로 쓴다.",
    inblogRule(channel),
    OUTPUT_RULE,
    spec(s),
    "<source>\n" + source + "\n</source>",
  ].filter(Boolean).join("\n");
}

// 가이드 반영 추적: 블록마다 실제로 따른 가이드 항목 번호를 고른다
export function tracePrompt(guide: string, blocks: string[]) {
  return {
    system: [
      "블로그 초안의 각 블록이 아래 작성 가이드의 어느 번호 항목을 따르는지 표시한다.",
      "- 블록이 그 항목을 실제로 반영한 경우만 고른다. 블록마다 0~4개, 근거가 약하면 비워 둔다.",
      "- ids에는 가이드의 [1-3] 같은 번호를 대괄호 없이 그대로 쓴다. 없는 번호는 쓰지 않는다.",
      "- why는 한국어 한 문장(80자 이내)으로 무엇을 어떻게 반영했는지 쓴다.",
      "- 따르는 항목이 없는 블록은 출력하지 않는다.",
      "<guide>\n" + guide + "\n</guide>",
    ].join("\n"),
    user: blocks.map((b, i) => `<block i="${i}">\n${b}\n</block>`).join("\n"),
  };
}

// 편집 검토: 초안을 쓴 뒤 구성·흐름을 진단한다(고쳐 쓰기는 다음 단계에서 revisePrompt로)
export function reviewPrompt(s: TopicSpec, channel: Channel, body: string) {
  return [
    `아래 ${CHANNEL_LABEL[channel]} 초안을 편집자로서 검토한다. 본문은 고치지 않고 진단만 한다.`,
    "다음 네 가지와 용어 설명을 본다.",
    "1. off_topic: 각 섹션이 글의 핵심 주제(topic의 question)와 작성 목적에 맞는가. 주제에서 벗어난 섹션이 있는가.",
    "2. flow: 섹션 사이 연결이 자연스러운가. 앞 섹션이 다음 섹션의 질문을 낳는 순서인가. 순서를 바꾸거나 연결 문장이 필요한 곳이 있는가.",
    "3. redundant: 불필요하거나 다른 섹션과 겹치는 내용이 있는가. 같은 말을 반복하는 요약 문단이 있는가.",
    "4. message: 독자가 처음부터 끝까지 따라가며 핵심 메시지를 자연스럽게 이해할 수 있는가. 마지막 섹션이 글의 주장으로 맺는가.",
    "5. jargon: 기술 배경지식이 없는 독자에게 설명 없이 나오는 전문 용어·표준·기관 이름이 있는가(가이드 3절).",
    "- 실제로 고칠 가치가 있는 문제만 쓴다. 문제가 없으면 issues를 비운다. 사소한 문체 취향은 쓰지 않는다.",
    "- fix는 새 사실을 추가하지 않고 구성·연결·삭제·풀어 쓰기로 해결하는 방법을 쓴다.",
    "- 한국어로 쓴다.",
    spec(s),
    "<draft>\n" + body + "\n</draft>",
  ].join("\n");
}

// 기존 초안을 바뀐 가이드에 맞출 때 덧붙이는 지시
export const REFRESH_RULES = [
  "이 초안은 작성 가이드가 바뀌기 전에 썼다. 지금 가이드에 맞게 다음도 고친다.",
  "- 출처: 본문의 외부 출처 하이퍼링크와 드러난 URL은 링크를 풀어 글자만 남기고, 그 출처를 글 끝 '## 참고 자료' 목록에 '- [출처 이름·문서 제목](URL)'로 모은다. 인포시즈 글·페이지 링크는 본문에 둔다(가이드 4절).",
  "- 제목은 한 문장으로, 형태는 글 목적에 맞게. 질문형 소제목은 절반 이하(가이드 3절 '제목과 소제목').",
  "- 전문 용어·표준·기관 이름은 처음 나올 때 쉬운 말로 풀어 쓴다(가이드 3절).",
  "- 다른 기업 이름은 개념 설명·사례·출처에 꼭 필요한 곳만 남기고, 나머지는 방식·범주로 바꾼다.",
  "- 제품명은 팩트 시트 '제품 현황과 표기'를 따른다. 운영하지 않는 제품은 문장에서 뺀다.",
  "- 외부 사실 중 가이드 4절 기준에 해당하는 것에 [확인 필요: 무엇]을 붙인다.",
].join("\n");

export function reviewFeedback(issues: { kind: string; where: string; problem: string; fix: string }[], refresh = false) {
  return [
    refresh ? REFRESH_RULES : "",
    issues.length ? "편집 검토에서 아래 문제가 나왔다. 이 문제들을 고친다. 섹션 순서를 바꾸거나 합치거나 빼도 된다." : "",
    "사실·수치·출처 링크·[확인 필요] 표시·키워드 배치는 유지한다. 새 사실은 추가하지 않는다. 분량은 채널 범위 안에 둔다.",
    ...issues.map((x) => `- [${x.kind}] ${x.where}: ${x.problem} → ${x.fix}`),
  ].filter(Boolean).join("\n");
}
