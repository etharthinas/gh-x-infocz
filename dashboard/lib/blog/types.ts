import { z } from "zod";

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
});
export type TopicSpec = z.infer<typeof TopicSpecSchema> & {
  brief?: string;                       // 직접 올린 자료에서 옮긴 내용 (인포시즈 사실의 출처로 쓴다)
  channels?: ("blog_ko" | "blog_en")[]; // 직접 올린 주제: 승인 시 만들 원본. 없으면 시장 기준 하나
};

// 직접 올린 자료(이미지·메모)에서 주제 하나를 만들 때의 출력
export const UploadTopicSchema = TopicSpecSchema.extend({
  brief: z.string().describe("자료에 담긴 인포시즈·제품 관련 사실과 주장, 구성을 빠짐없이 옮긴 메모. 이미지 속 글자는 그대로 옮긴다"),
});

export function channelFor(market: TopicSpec["market"]): Channel {
  return market === "us_security" ? "blog_en" : "blog_ko";
}

export const originalsFor = (s: TopicSpec): Channel[] => (s.channels?.length ? s.channels : [channelFor(s.market)]);

export const CHANNEL_LABEL: Record<Channel, string> = {
  blog_ko: "블로그 원본", blog_en: "영문 원본", naver: "네이버 블로그", linkedin: "LinkedIn",
};
