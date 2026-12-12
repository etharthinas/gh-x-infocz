import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Gap } from "./gaps";
import { CHANNEL_LABEL, type Channel, type TopicSpec } from "./types";

const read = (f: string) => readFileSync(path.join(process.cwd(), "lib/blog", f), "utf8");

// 가이드·팩트 시트는 배포마다 고정이라 system에 두고 캐시한다
export function systemPrompt() {
  return [
    "당신은 인포시즈(INFOCZ)의 콘텐츠 에디터다. 아래 작성 가이드와 팩트 시트를 지켜 글을 쓴다.",
    "인포시즈에 관한 수치·고객·성과는 팩트 시트에 있는 것만 쓴다. 없으면 문장 끝에 [확인 필요: 무엇] (영문은 [verify: what])을 붙인다.",
    "외부 사실은 웹 검색으로 확인한 것만 쓰고, 본문 끝 '## 참고 자료'(영문은 '## References')에 URL을 단다.",
    "<guide>\n" + read("guide.md") + "\n</guide>",
    "<facts>\n" + read("facts.md") + "\n</facts>",
  ].join("\n\n");
}

export function topicsPrompt(gaps: Gap[], existing: string[], n = 5) {
  return [
    gaps.length === 1
      ? `GEO 측정 데이터에서 인포시즈가 언급되지 않는데 인용이 많은 질문군 하나다. 이 질문군에 답하는 블로그 주제 ${n}개를 제안하라. 서로 다른 질문을 노리게 한다.`
      : `GEO 측정 데이터에서 인포시즈가 언급되지 않는데 인용이 많은 질문군 목록이다. 여기서 블로그 주제 ${n}개를 제안하라.`,
    "- 가이드 2절 표에 따라 시장·퍼널 단계에 맞는 글 유형(type)을 고른다. problem·tech_name 단계를 우선한다.",
    "- 보도자료형은 제안하지 않는다. case 유형은 팩트 시트에 해당 사례 수치가 있을 때만 제안한다.",
    "- 아래 '이미 있는 주제'와 겹치는 주제는 내지 않는다.",
    "- queries에는 입력 데이터의 질의 문장을 그대로 쓴다. rationale에는 입력 데이터의 수치를 인용한다.",
    "<gaps>\n" + JSON.stringify(gaps, null, 1) + "\n</gaps>",
    "<existing_titles>\n" + (existing.join("\n") || "(없음)") + "\n</existing_titles>",
  ].join("\n");
}

export function uploadPrompt(note: string, imageCount: number) {
  return [
    `사용자가 직접 올린 자료(이미지 ${imageCount}장, 메모)로 블로그 주제 하나를 만든다. 이미지는 긴 페이지 한 장을 위에서부터 자른 조각일 수 있다.`,
    "- brief: 자료에 담긴 인포시즈·제품 관련 사실, 주장, 기능, 단계 설명을 빠짐없이 옮긴다. 이미지 속 글자는 그대로 옮긴다. 'image or video' 같은 자리표시, 메뉴, 버튼 문구는 뺀다. 자료에 없는 내용은 넣지 않는다.",
    "- title·question: 잠재 고객이 AI에게 물을 법한 질문이나 그 답으로 쓴다. 홍보 문구를 그대로 제목으로 쓰지 않는다.",
    "- queries: 측정 데이터가 없으므로, 이 글이 답할 예상 검색 질문 2~4개를 쓴다.",
    "- market·stage·type: 가이드 2절 표를 따른다. 보도자료형은 고르지 않는다.",
    "- rationale: 자료에서 무엇을 가져왔고 어떤 질문을 노리는지 2~3문장.",
    "- facts_needed: 팩트 시트나 brief에 없는 것은 '(팩트 시트에 없음)'으로 표시한다.",
    "<note>\n" + (note.trim() || "(메모 없음)") + "\n</note>",
  ].join("\n");
}

const spec = (s: TopicSpec) => "<topic>\n" + JSON.stringify(s, null, 1) + "\n</topic>";
// 직접 올린 자료가 있으면 그 내용도 인포시즈 사실의 출처로 인정한다
const briefRule = (s: TopicSpec) =>
  s.brief ? "주제의 brief는 인포시즈가 직접 준 자료다. 인포시즈 사실은 팩트 시트와 brief에 있는 것만 쓴다. 둘이 다르면 팩트 시트를 따른다." : "";
const langRule = (c: Channel) => (c === "blog_en" ? "영문으로 쓴다." : "한국어로 쓴다.");
const OUTPUT_RULE = "출력은 완성된 마크다운 문서 하나만 쓴다. 문서 앞뒤에 설명·인사·메모를 붙이지 않는다.";

const notesBlock = (notes: string) => "<research_notes>\n" + notes + "\n</research_notes>";

// 1단계: 웹 검색으로 사실만 모은다. 본문은 2단계(writePrompt)에서 검색 없이 쓴다.
export function researchPrompt(s: TopicSpec, channel: Channel) {
  return [
    `아래 주제로 ${CHANNEL_LABEL[channel]}을 쓰기 위한 조사 메모를 만든다. 본문은 쓰지 않는다.`,
    "웹 검색으로 외부 사실을 확인한다: 용어 정의, 통계·시장 수치, 규제 조문, 경쟁 제품 사실, 업계 사례.",
    "인포시즈 관련 사실은 팩트 시트에 있는 것만 적고 출처를 '팩트 시트'로 표시한다.",
    briefRule(s) && "brief의 내용은 출처를 'brief'로 표시해 옮겨 적고, 외부 사실 확인에 집중한다.",
    "형식: 주제별 마크다운 불릿. 사실 하나에 불릿 하나, 각 불릿 끝에 출처 URL을 붙인다. 확인하지 못한 것은 적지 않는다.",
    "출력은 조사 메모만 쓴다. 앞뒤 설명·인사는 붙이지 않는다. 4,000자 이내.",
    spec(s),
  ].filter(Boolean).join("\n");
}

export function writePrompt(s: TopicSpec, channel: Channel, notes: string) {
  return [
    `아래 주제로 ${CHANNEL_LABEL[channel]}을 쓴다. 가이드 5절의 '${s.type}' 유형 구조와 6절의 채널 규칙을 따른다.`,
    "웹 검색은 하지 않는다. 외부 사실은 아래 조사 메모에 있는 것만, 인포시즈 사실은 팩트 시트에 있는 것만 쓴다.",
    "참고 자료에는 조사 메모의 URL을 쓴다.",
    "가이드 8절 점검 항목을 모두 만족시킨다.",
    briefRule(s),
    langRule(channel),
    OUTPUT_RULE,
    spec(s),
    notesBlock(notes),
  ].filter(Boolean).join("\n");
}

export function revisePrompt(s: TopicSpec, channel: Channel, prev: string, feedback: string, notes: string | null) {
  const derived = channel === "naver" || channel === "linkedin";
  return [
    `아래 ${CHANNEL_LABEL[channel]} 초안을 수정 요청에 맞게 고친다. 요청과 관계없는 부분은 유지한다.`,
    derived || !notes
      ? "원본에 없는 사실은 추가하지 않는다. 가이드 규칙은 계속 지킨다."
      : "웹 검색은 하지 않는다. 새 사실이 필요하면 아래 조사 메모에 있는 것만 쓴다. 가이드 규칙은 계속 지킨다.",
    briefRule(s),
    OUTPUT_RULE,
    spec(s),
    "<draft>\n" + prev + "\n</draft>",
    "<feedback>\n" + feedback + "\n</feedback>",
    !derived && notes ? notesBlock(notes) : "",
  ].filter(Boolean).join("\n");
}

// 언어는 원본 채널을 따른다 (영문 원본 → 영문 LinkedIn)
export function derivePrompt(s: TopicSpec, channel: Channel, source: string, sourceChannel: Channel) {
  return [
    `아래 승인된 원본을 ${CHANNEL_LABEL[channel]}용으로 다시 쓴다. 가이드 6절의 해당 채널 규칙을 따른다.`,
    "원본에 없는 사실은 추가하지 않는다. 원본 링크 자리에는 [원본 링크]라고 쓴다.",
    langRule(sourceChannel),
    OUTPUT_RULE,
    spec(s),
    "<source>\n" + source + "\n</source>",
  ].filter(Boolean).join("\n");
}
