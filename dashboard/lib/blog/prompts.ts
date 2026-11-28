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

export function topicsPrompt(gaps: Gap[], existing: string[]) {
  return [
    "GEO 측정 데이터에서 인포시즈가 언급되지 않는데 인용이 많은 질문군 목록이다. 여기서 블로그 주제 5개를 제안하라.",
    "- 가이드 2절 표에 따라 시장·퍼널 단계에 맞는 글 유형(type)을 고른다. problem·tech_name 단계를 우선한다.",
    "- 보도자료형은 제안하지 않는다. case 유형은 팩트 시트에 해당 사례 수치가 있을 때만 제안한다.",
    "- 아래 '이미 있는 주제'와 겹치는 주제는 내지 않는다.",
    "- queries에는 입력 데이터의 질의 문장을 그대로 쓴다. rationale에는 입력 데이터의 수치를 인용한다.",
    "<gaps>\n" + JSON.stringify(gaps, null, 1) + "\n</gaps>",
    "<existing_titles>\n" + (existing.join("\n") || "(없음)") + "\n</existing_titles>",
  ].join("\n");
}

const spec = (s: TopicSpec) => "<topic>\n" + JSON.stringify(s, null, 1) + "\n</topic>";
const OUTPUT_RULE = "출력은 완성된 마크다운 문서 하나만 쓴다. 문서 앞뒤에 설명·인사·메모를 붙이지 않는다.";

export function writePrompt(s: TopicSpec, channel: Channel) {
  return [
    `아래 주제로 ${CHANNEL_LABEL[channel]}을 쓴다. 가이드 5절의 '${s.type}' 유형 구조와 6절의 채널 규칙을 따른다.`,
    "작성 전에 웹 검색으로 외부 사실(정의, 규제, 시장 수치, 경쟁 제품)을 확인한다.",
    "가이드 8절 점검 항목을 모두 만족시킨다.",
    OUTPUT_RULE,
    spec(s),
  ].join("\n");
}

export function revisePrompt(s: TopicSpec, channel: Channel, prev: string, feedback: string) {
  const derived = channel === "naver" || channel === "linkedin";
  return [
    `아래 ${CHANNEL_LABEL[channel]} 초안을 수정 요청에 맞게 고친다. 요청과 관계없는 부분은 유지한다.`,
    derived ? "원본에 없는 사실은 추가하지 않는다. 가이드 규칙은 계속 지킨다." : "새 사실이 필요하면 웹 검색으로 확인한다. 가이드 규칙은 계속 지킨다.",
    OUTPUT_RULE,
    spec(s),
    "<draft>\n" + prev + "\n</draft>",
    "<feedback>\n" + feedback + "\n</feedback>",
  ].join("\n");
}

export function derivePrompt(s: TopicSpec, channel: Channel, source: string) {
  return [
    `아래 승인된 원본을 ${CHANNEL_LABEL[channel]}용으로 다시 쓴다. 가이드 6절의 해당 채널 규칙을 따른다.`,
    "원본에 없는 사실은 추가하지 않는다. 원본 링크 자리에는 [원본 링크]라고 쓴다.",
    s.market === "us_security" ? "영문으로 쓴다." : "한국어로 쓴다.",
    OUTPUT_RULE,
    spec(s),
    "<source>\n" + source + "\n</source>",
  ].filter(Boolean).join("\n");
}
