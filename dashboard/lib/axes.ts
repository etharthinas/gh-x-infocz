// 축 정의: 키는 dash.*_fact 열 이름과 같다. grain 'r' = 응답 축(두 테이블 모두에 있음), 'c' = 인용·페이지 축(citation_fact에만 있음).
// ordered = 값 순서가 의미 있는 축(정의 순서대로 그린다). 나머지는 값 크기순.

export type Grain = "r" | "c";
export type Axis = {
  key: string;
  label: string;
  grain: Grain;
  group: string;
  values?: Record<string, string>;
  ordered?: boolean;
  top?: number; // 값이 많은 축은 상위 N개만
  hidden?: boolean; // 고르는 목록에는 안 보이고 필터로만 쓴다 (프롬프트 상세)
};

const yn = { true: "예", false: "아니오" };

export const AXES: Axis[] = [
  // 질문
  { key: "market", label: "시장", grain: "r", group: "질문", values: { kr_ax: "국내 AX", kr_security: "국내 보안", us_security: "미국 보안" } },
  { key: "stage", label: "인지 단계", grain: "r", group: "질문", ordered: true,
    values: { problem: "문제 인지", tech_name: "기술명 인지", tech_detail: "기술 상세", vendor: "업체 탐색" } },
  { key: "industry", label: "질문 산업", grain: "r", group: "질문",
    values: { semiconductor: "반도체", energy_plant: "에너지/플랜트", finance: "금융", manufacturing: "제조", defense: "방산", general: "범용" } },
  { key: "anchor", label: "고유명사", grain: "r", group: "질문",
    values: { general: "없음", competitor: "경쟁사", ecosystem: "생태계", customer: "고객사" } },
  { key: "cons", label: "운영 조건", grain: "r", group: "질문",
    values: { none: "없음", deployment: "배포", scale: "규모", regulation: "규제", integration: "연동" } },
  { key: "persona", label: "질문자", grain: "r", group: "질문", values: { practitioner: "실무자", executive: "경영진", public: "일반" } },
  { key: "lang", label: "질문 언어", grain: "r", group: "질문", values: { ko: "한국어", en: "영어" } },
  // 응답
  { key: "engine", label: "엔진", grain: "r", group: "응답",
    values: { chatgpt: "ChatGPT", gemini: "Gemini", claude: "Claude", google_aio: "Google AI 개요", naver_ai_briefing: "네이버 AI 브리핑" } },
  { key: "mentioned", label: "인포시즈 언급", grain: "r", group: "응답", values: { true: "언급", false: "미언급" } },
  { key: "own_cited", label: "자사 페이지 인용", grain: "r", group: "응답", values: yn },
  { key: "answer_form", label: "답변 형식", grain: "r", group: "응답",
    values: { explanation: "설명", list: "목록", how_to: "방법 안내", recommendation: "추천", comparison: "비교", other: "기타" } },
  { key: "overall_sentiment", label: "답변 어조", grain: "r", group: "응답", values: { positive: "긍정", neutral: "중립", negative: "부정" } },
  { key: "dominance", label: "경쟁 구도", grain: "r", group: "응답",
    values: { dominant: "인포시즈 우위", neutral: "대등", recessive: "경쟁사 우위", no_competitor: "경쟁사 없음" } },
  { key: "self_stance", label: "인포시즈 입장", grain: "r", group: "응답",
    values: { recommended: "추천", neutral: "중립", mentioned_only: "언급만", not_recommended: "비추천" } },
  { key: "self_sentiment", label: "인포시즈 어조", grain: "r", group: "응답", values: { positive: "긍정", neutral: "중립", negative: "부정" } },
  { key: "accuracy", label: "인포시즈 서술 정확도", grain: "r", group: "응답",
    values: { correct: "정확", partial: "부분 정확", wrong: "틀림", confused_infosys: "Infosys 혼동" } },
  { key: "run_no", label: "반복 회차", grain: "r", group: "응답", ordered: true },
  { key: "batch", label: "측정 회차", grain: "r", group: "응답" },
  // 인용 페이지
  { key: "format", label: "페이지 형식", grain: "c", group: "인용 페이지",
    values: { news: "뉴스", product_page: "제품 페이지", blog_opinion: "블로그/칼럼", press_release: "보도자료", tech_doc: "기술 문서",
      comparison_list: "비교/추천 목록", reference: "레퍼런스/백과", case_study: "고객 사례", how_to: "가이드", interview: "인터뷰",
      buyer_info: "구매 가이드", company_intro: "회사 소개", report_whitepaper: "리포트/백서", academic: "논문", forum_qa: "포럼/Q&A",
      careers: "채용", faq: "FAQ", partner: "파트너", other: "기타" } },
  { key: "genre", label: "글 장르", grain: "c", group: "인용 페이지",
    values: { narrative: "서사형", persuasive: "설득형", opinion: "의견형", descriptive: "설명형", instructional: "지시형",
      spoken: "구어형", discussion: "토론형", other: "기타" } },
  { key: "topic", label: "페이지 주제", grain: "c", group: "인용 페이지",
    values: { ontology: "온톨로지", graphrag: "GraphRAG", hallucination: "환각", ai_security: "AI 보안", data_security: "데이터 보안",
      insider_threat: "내부자 위협", ot_security: "OT 보안", digital_twin: "디지털 트윈", on_prem_ai: "온프레미스 AI", ai_agent: "AI 에이전트",
      regulation: "규제", ax_consulting: "AX 컨설팅", cost_roi: "비용/ROI", gov_support: "정부 지원", palantir_alt: "팔란티어 대안",
      doc_ai: "문서 AI", brand: "회사/브랜드", other: "기타" } },
  { key: "publisher", label: "발행처", grain: "c", group: "인용 페이지",
    values: { brand: "기업", media: "언론", community: "커뮤니티", government: "정부/공공", academic: "학계", other: "기타" } },
  { key: "brand_role", label: "도메인 소유", grain: "c", group: "인용 페이지",
    values: { self: "인포시즈", competitor: "경쟁사", ecosystem: "생태계", customer: "고객사", none: "제3자" } },
  { key: "entity_focus", label: "페이지 주인공", grain: "c", group: "인용 페이지",
    values: { self: "인포시즈", competitor: "경쟁사", ecosystem: "생태계", customer: "고객사", none: "없음" } },
  { key: "page_industry", label: "페이지 산업", grain: "c", group: "인용 페이지",
    values: { general: "범용", finance: "금융", manufacturing: "제조", defense: "방산", semiconductor: "반도체", energy_plant: "에너지/플랜트",
      public_sector: "공공", construction_shipbuilding: "건설/조선", telecom: "통신", automotive: "자동차", healthcare: "의료",
      retail_logistics: "유통/물류" } },
  { key: "page_persona", label: "페이지 독자", grain: "c", group: "인용 페이지", values: { practitioner: "실무자", executive: "경영진", public: "일반" } },
  { key: "tone", label: "페이지 어조", grain: "c", group: "인용 페이지",
    values: { neutral_info: "중립 정보", promotional: "홍보", expert_analysis: "전문 분석", opinion: "의견" } },
  { key: "evidence", label: "근거 유형", grain: "c", group: "인용 페이지",
    values: { stats: "통계", quote: "인용", case: "사례", authority: "권위", source: "출처", none: "없음" } },
  { key: "visual", label: "시각 요소", grain: "c", group: "인용 페이지",
    values: { text_only: "텍스트만", image: "이미지", table: "표", diagram: "도식", infographic: "인포그래픽", video: "영상", screenshot: "스크린샷" } },
  { key: "markup", label: "구조화 마크업", grain: "c", group: "인용 페이지", ordered: true, values: { none: "없음", basic: "기본", rich: "풍부" } },
  { key: "freshness", label: "최신성", grain: "c", group: "인용 페이지", ordered: true,
    values: { under_3mo: "3개월 이내", "3_6mo": "3~6개월", "6_12mo": "6~12개월", over_12mo: "1년 이상", unknown: "날짜 없음" } },
  { key: "length", label: "분량", grain: "c", group: "인용 페이지", ordered: true,
    values: { lt500: "500단어 미만", "500_1500": "500~1,500단어", "1500_3000": "1,500~3,000단어", ge3000: "3,000단어 이상" } },
  { key: "page_language", label: "페이지 언어", grain: "c", group: "인용 페이지", values: { ko: "한국어", en: "영어", other: "기타" } },
  { key: "authority", label: "도메인 권위", grain: "c", group: "인용 페이지", ordered: true, values: { high: "높음", mid: "중간", low: "낮음" } },
  { key: "self_authored", label: "자사 작성", grain: "c", group: "인용 페이지", values: yn },
  { key: "passage_type", label: "인용 구절 유형", grain: "c", group: "인용 페이지",
    values: { definition: "정의", stats: "통계", list: "목록", table: "표", quote: "인용문", other: "기타" } },
  { key: "lang_match", label: "질문-페이지 언어", grain: "c", group: "인용 페이지", values: { match: "일치", mismatch: "불일치" } },
  { key: "query_match", label: "질문-페이지 일치도", grain: "c", group: "인용 페이지", ordered: true, values: { high: "높음", mid: "중간", low: "낮음" } },
  { key: "domain", label: "도메인", grain: "c", group: "인용 페이지", top: 30 },
  { key: "query_id", label: "프롬프트", grain: "r", group: "숨김", hidden: true },
];

export const VISIBLE_AXES = AXES.filter((a) => !a.hidden);
export const AXIS = Object.fromEntries(AXES.map((a) => [a.key, a])) as Record<string, Axis>;

// short = 차트 제목·KPI용 이름, hint = 고를 때 보여주는 한 줄 설명, example = 읽는 법
export type Metric = { key: string; label: string; group: string; unit: "%" | "건"; grain?: Grain; hint: string; example: string };
export const METRICS: Metric[] = [
  { key: "mention", label: "언급률", group: "인포시즈 성과", unit: "%",
    hint: "AI 답변 가운데 인포시즈 이름이 나온 답변의 비율", example: "10%면 답변 10개 중 1개에 인포시즈가 나왔다는 뜻" },
  { key: "own", label: "자사 페이지 인용률", group: "인포시즈 성과", unit: "%",
    hint: "답변 출처 목록에 인포시즈 사이트(홈페이지·블로그·LinkedIn)가 걸린 답변의 비율", example: "이름 언급과 별개로, AI가 우리 페이지를 근거로 썼는지" },
  { key: "responses", label: "답변 수", group: "데이터 규모", unit: "건",
    hint: "수집한 AI 답변 개수", example: "질문 1개를 엔진별로 10번씩 물어 모았다" },
  { key: "citations", label: "출처 링크 수", group: "데이터 규모", unit: "건", grain: "c",
    hint: "답변에 달린 출처 링크의 총개수. 답변 1개에 링크가 여러 개 달린다", example: "어떤 사이트·페이지가 많이 인용되는지 볼 때" },
  { key: "share", label: "출처 구성비", group: "데이터 규모", unit: "%", grain: "c",
    hint: "출처 링크를 항목별로 나눈 비율. 막대 하나의 합이 100%", example: "예: ChatGPT 출처의 40%가 뉴스" },
  { key: "top3", label: "상위 3위 인용 비율", group: "출처 분석", unit: "%", grain: "c",
    hint: "출처 링크 가운데 답변의 1~3번째 출처로 걸린 비율", example: "어떤 페이지가 답변 앞쪽 출처로 쓰이는지 볼 때" },
];
export const METRIC = Object.fromEntries(METRICS.map((m) => [m.key, m])) as Record<string, Metric>;

export const NULL = "__null";
export const OTHER = "__other";

export function valueLabel(axis: string, v: string) {
  if (v === NULL) return "미분류";
  if (v === OTHER) return "기타 (합산)";
  return AXIS[axis]?.values?.[v] ?? v;
}

export type Filters = Record<string, string[]>;
