import { z } from "zod";
import { AXES } from "../axes.ts";
import type { Candidate, Keyword } from "./keywords";

export const MARKETS = ["kr_ax", "kr_security", "us_security"] as const;
export const STAGES = ["problem", "tech_name", "tech_detail", "vendor"] as const;
export const TYPES = ["explainer", "comparison", "case", "guide"] as const;
export type Channel = "blog_ko" | "blog_en" | "naver" | "linkedin";

export const TopicSpecSchema = z.object({
  title: z.string().describe("글 제목. 한 문장. 가이드 3절 '제목과 소제목'에 따라 글의 목적에 맞는 형태(정의·방법·단정·차이 등)로, 질문형만 반복하지 않는다"),
  question: z.string().describe("이 글이 답하는 대표 질문 한 문장"),
  queries: z.array(z.string()).describe("근거가 된 실제 측정 질의 2~4개 (입력 데이터에서 그대로)"),
  market: z.enum(MARKETS),
  stage: z.enum(STAGES),
  type: z.enum(TYPES).describe("가이드 5절 글 유형"),
  engines: z.array(z.string()).describe("주로 노리는 AI 엔진"),
  outline: z.array(z.string()).describe("H2 소제목 초안 5~8개. 질문형은 절반 이하"),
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
export type TopicSpec = Omit<z.infer<typeof TopicSpecSchema>, "keywords"> & {
  keywords?: Keyword[];
  brief?: string;                       // 직접 올린 자료에서 옮긴 내용 (인포시즈 사실의 출처로 쓴다)
  channels?: ("blog_ko" | "blog_en")[]; // 직접 올린 주제: 승인 시 만들 원본. 없으면 시장 기준 하나
  gap?: { market: string; stage: string; topic: string }; // 이 주제를 낳은 공백 (기회 찾기 화면과 잇는다)
};

// 직접 올린 자료(이미지·메모)에서 주제 하나를 만들 때의 출력. 측정 질문군이 없으니 키워드 후보도 없다
export const UploadTopicSchema = TopicSpecSchema.omit({ keywords: true }).extend({
  brief: z.string().describe("자료에 담긴 인포시즈·제품 관련 사실과 주장, 구성을 빠짐없이 옮긴 메모. 이미지 속 글자는 그대로 옮긴다"),
});

export function channelFor(market: TopicSpec["market"]): Channel {
  return market === "us_security" ? "blog_en" : "blog_ko";
}

export const originalsFor = (s: TopicSpec): Channel[] => (s.channels?.length ? s.channels : [channelFor(s.market)]);

export const CHANNEL_LABEL: Record<Channel, string> = {
  blog_ko: "블로그 원본", blog_en: "영문 원본", naver: "네이버 블로그", linkedin: "LinkedIn",
};

// GEO 공백: 인포시즈가 빠진 답변이 많은 질문군 (gaps.ts가 매일 측정 최근 7일에서 채운다)
export type Gap = {
  market: string; stage: string; topic: string;
  responses: number; mention_rate: number; // 실제 답변 수, 패널 가중치로 환산한 언급률
  missed?: number; queries?: number;       // 인포시즈가 빠진 실제 답변 수, 질문 수
  top_domains: string[]; sample_queries: string[];
  keywords?: Candidate[]; // 팬아웃·인용 페이지 근거로 고른 후보 (dash.gap_term_daily)
};
export type GapKey = Pick<Gap, "market" | "stage" | "topic">;
export const sameGap = (a: GapKey, b: GapKey) => a.market === b.market && a.stage === b.stage && a.topic === b.topic;

// 제안된 주제가 어느 공백에서 나왔는지: 주제의 queries는 공백의 sample_queries를 그대로 옮긴 것
export function gapOf(queries: string[], gaps: Gap[]): GapKey | undefined {
  const g = gaps.find((g) => g.sample_queries?.some((q) => queries.includes(q)));
  return g && { market: g.market, stage: g.stage, topic: g.topic };
}

// 출력 언어: 영문 원본은 영어, 국문 원본·네이버는 한국어, LinkedIn은 원본 언어를 따른다
export const deriveLang = (to: Channel, from: Channel) =>
  to === "blog_en" || (to === "linkedin" && from === "blog_en") ? "en" : "ko";

// 편집 검토: 초안을 쓴 뒤 구성·흐름을 스스로 점검한 결과 (runDraft의 review 단계)
export const REVIEW_KINDS = ["off_topic", "flow", "redundant", "message", "jargon"] as const;
export const REVIEW_LABEL: Record<(typeof REVIEW_KINDS)[number], string> = {
  off_topic: "주제·목적과 어긋남", flow: "섹션 연결", redundant: "불필요·중복", message: "핵심 메시지 전달", jargon: "설명 없는 용어",
};
export const ReviewSchema = z.object({
  summary: z.string().describe("글 전체 진단 1~2문장. 핵심 메시지가 무엇이고 독자에게 전달되는지"),
  issues: z.array(z.object({
    kind: z.enum(REVIEW_KINDS),
    where: z.string().describe("문제가 있는 소제목이나 문장 앞부분(본문 그대로)"),
    problem: z.string().describe("무엇이 문제인지 한 문장"),
    fix: z.string().describe("어떻게 고칠지 한 문장. 새 사실을 요구하지 않는다"),
  })).describe("고칠 가치가 있는 문제만. 없으면 빈 배열. 최대 8개"),
});
export type Review = z.infer<typeof ReviewSchema> & { applied: boolean; error?: string };

// 사이트 글의 요점 요약: 새 글을 쓸 때 이 글로 링크할지 판단하는 재료. topic·market·stage는 측정 쪽 코드와 같다
export const TOPIC_LABEL = AXES.find((a) => a.key === "topic")!.values!;
export const DigestSchema = z.object({
  points: z.array(z.string()).describe("이 글이 실제로 말하는 내용 3~5개. 한 문장씩, 수치·고유명사를 살려서"),
  link_when: z.string().describe("다른 글이 무엇을 다룰 때 이 글로 링크하면 좋은지 한 문장"),
  topic: z.enum(Object.keys(TOPIC_LABEL) as [string, ...string[]]),
  market: z.array(z.enum(MARKETS)).describe("이 글이 겨냥하는 시장. 해당 없으면 빈 배열"),
  stage: z.array(z.enum(STAGES)).describe("이 글이 답하는 독자의 인지 단계"),
  names: z.array(z.string()).describe("글에 나오는 회사·제품·기관·행사 이름"),
});
export type Digest = z.infer<typeof DigestSchema>;

// 기존 초안을 바뀐 작성 기준으로 다시 쓰는 버전의 feedback 값 (runDraft가 이 값으로 알아본다)
export const REFRESH_NOTE = "새 작성 기준 반영";
