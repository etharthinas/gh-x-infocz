import { z } from "zod";
import type { Keyword } from "./keywords";

export const MARKETS = ["kr_ax", "kr_security", "us_security"] as const;
export const STAGES = ["problem", "tech_name", "tech_detail", "vendor"] as const;
export const TYPES = ["explainer", "comparison", "case", "guide"] as const;
export type Channel = "blog_ko" | "blog_en" | "naver" | "linkedin";

export const TopicSpecSchema = z.object({
  title: z.string().describe("글 제목. 실제 검색 질문 문장 또는 그 답"),
  question: z.string().describe("이 글이 답하는 대표 질문 한 문장"),
  queries: z.array(z.string()).describe("근거가 된 실제 측정 질의 2~4개 (입력 데이터에서 그대로)"),
  market: z.enum(MARKETS),
  stage: z.enum(STAGES),
  type: z.enum(TYPES).describe("가이드 5절 글 유형"),
  engines: z.array(z.string()).describe("주로 노리는 AI 엔진"),
  outline: z.array(z.string()).describe("H2 소제목 초안 5~8개"),
  facts_needed: z.array(z.string()).describe("본문에 필요한 인포시즈 팩트. 팩트 시트에 없으면 '(팩트 시트에 없음)' 표시"),
  rationale: z.string().describe("왜 이 주제인가: 입력 데이터의 수치를 인용해 2~3문장"),
  keywords: z.array(z.object({
    term: z.string().describe("입력 keywords의 term을 그대로"),
    tier: z.enum(["core", "modifier", "variant"]).describe("입력 keywords의 tier를 그대로"),
    role: z.enum(["primary", "secondary"]).describe("primary는 핵심 용어 하나만"),
    place: z.array(z.enum(["title", "lead", "h2", "meta", "tags"])).describe("가이드 9절 배치 규칙에 따른 자리"),
    why: z.string().describe("이 글에 이 키워드를 쓰는 이유 한 문장(입력 evidence의 수치 인용)"),
  })).describe("가이드 9절: 해당 질문군 keywords 후보에서만 3~8개"),
});
// 키워드 이전에 만든 주제는 keywords가 없다. evidence는 서버가 데이터에서 붙인다
export type TopicSpec = Omit<z.infer<typeof TopicSpecSchema>, "keywords"> & { keywords?: Keyword[] };

export function channelFor(market: TopicSpec["market"]): Channel {
  return market === "us_security" ? "blog_en" : "blog_ko";
}

export const CHANNEL_LABEL: Record<Channel, string> = {
  blog_ko: "블로그 원본", blog_en: "영문 원본", naver: "네이버 블로그", linkedin: "LinkedIn",
};

// 출력 언어: 영문 원본은 영어, 국문 원본·네이버는 한국어, LinkedIn은 원본 언어를 따른다
export const deriveLang = (to: Channel, from: Channel) =>
  to === "blog_en" || (to === "linkedin" && from === "blog_en") ? "en" : "ko";
