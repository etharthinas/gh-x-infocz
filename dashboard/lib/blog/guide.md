# 인포시즈 블로그 작성 가이드

이 문서는 주제 제안·본문 작성·수정 프롬프트에 그대로 들어간다. 사람이 읽고 고칠 수 있게 쓰되, 모델이 따를 수 있게 규칙은 구체적으로 적는다.

근거: blog.infocz.ai 글 23편(2026-11 수집) + GEO 측정 인용 데이터(`dash.citation_fact`, 2026-11-23까지 수집. 수치는 각 항목의 근거 차트와 같고, 따로 적지 않으면 국내 시장 기준). 인용 비중은 "많이 인용된 것"이지 "만들면 인용되는 것"과 같지 않다(공급량이 많은 형식이 비중도 크다). 순위·언급률처럼 비교가 되는 수치를 우선 근거로 쓴다.

## 1. 데이터에서 나온 원칙

1. **첫 문단에 답을 둔다.** 정의형 문장이 인용되면 답변 상위 3번째 안에 들 확률이 38.8%로 가장 높다(목록 35.1%). [근거](/?m=top3&x=passage_type&f={"market":["kr_ax","kr_security"],"!passage_type":["__null"]}) 질의와 내용이 잘 맞는 페이지는 60.2%, 안 맞는 페이지는 55.4%. [근거](/?m=top3&x=query_match&f={"market":["kr_ax","kr_security"],"!query_match":["__null"]}) 지금 블로그의 해설 글은 정의가 셋째 문단 이후에 나온다.
2. **수치를 넣는다.** 국내 시장에서 인용된 페이지의 21~34%가 통계를 담고 있고, Claude는 35%, 네이버는 31%다. [근거](/?m=share&x=stage&s=evidence&f={"market":["kr_ax"],"!evidence":["__null"]}) [근거](/?m=share&x=stage&s=evidence&f={"market":["kr_security"],"!evidence":["__null"]}) [근거](/?m=share&x=engine&s=evidence&f={"market":["kr_ax","kr_security"],"!evidence":["__null"]}) 블로그 해설 글에는 수치가 거의 없다.
3. **소제목은 필수다.** 소제목·구조화 마크업이 전혀 없는 페이지는 상위 3위 비율이 45.9%, 있는 페이지는 57.7%다. [근거](/?m=top3&x=markup&f={"market":["kr_ax","kr_security"],"!markup":["__null"]})
4. **길이는 짧은 쪽이 안전하다.** 국내 인용 페이지의 76~87%가 1,500어절 미만이다. [근거](/?m=share&x=stage&s=length&f={"market":["kr_ax","kr_security"],"!length":["__null"]}) 500~3,000어절 구간의 상위 3위 비율이 59.1%로 가장 높고, 500어절 미만은 55.4%다. [근거](/?m=top3&x=length&f={"market":["kr_ax","kr_security"],"!length":["__null"]}) 국문 원본은 4,000~6,000자(약 1,200~1,800어절)로 쓴다.
5. **제3자가 인포시즈를 다룬 글처럼 쓴다.** 인용 시 인포시즈 언급률이 높은 형식은 회사 소개(13.0%), 뉴스(5.4%), 비교 목록(5.7%), 고객 사례(4.5%)다. 기술 문서(0.9%), FAQ(0.3%), 포럼(0.2%)은 인용돼도 언급으로 이어지지 않는다. [근거](/?m=mention&x=format&f={"market":["kr_ax","kr_security"],"!format":["__null"]}) 그래서 일반론으로 끝내지 말고, 본문 안에서 인포시즈를 구체적 해법의 예로 이름과 함께 등장시킨다. 홍보문처럼 되면 안 된다(아래 3절).
6. **질문과 같은 언어로 쓴다.** 인용의 75%가 질문과 같은 언어의 페이지다. [근거](/?m=share&x=lang_match&f={"market":["kr_ax","kr_security"],"!lang_match":["__null"]}) 미국 보안 질문에는 영문 원본이 따로 있어야 한다.

## 2. 퍼널 단계별로 쓸 글 유형

| 시장 | 문제 인지 (problem) | 기술명 인지 (tech_name) | 기술 상세 (tech_detail) | 업체 탐색 (vendor) |
|---|---|---|---|---|
| 국내 AX [근거](/?m=share&x=stage&s=format&f={"market":["kr_ax"],"!format":["__null"]}) | 해설 (뉴스 34%, 블로그 22%가 인용) | 해설 | 해설, 비교 | 사례, 비교 |
| 국내 보안 [근거](/?m=share&x=stage&s=format&f={"market":["kr_security"],"!format":["__null"]}) [근거](/?m=share&x=stage&s=publisher&f={"market":["kr_security"],"!publisher":["__null"]}) [근거](/?m=share&x=stage&s=visual&f={"market":["kr_security"],"!visual":["__null"]}) | 실무·규제 가이드 (정부 사이트 13%) | 해설 | 실무 가이드 (기술 문서 17%, 표 35%) | 비교, 사례 (제품 페이지 34%) |
| 미국 보안 [근거](/?m=share&x=stage&s=format&f={"market":["us_security"],"!format":["__null"]}) | Explainer | Explainer | Practitioner guide | Comparison (비교 목록 21%) |

인포시즈 언급률이 0~0.2%인 문제 인지·기술명 인지 단계가 가장 큰 기회다. [근거](/?m=mention&x=stage&s=market) 주제를 제안할 때 이 두 단계를 우선한다.

## 3. 공통 보이스

blog.infocz.ai 해설 글(온톨로지, 지식그래프와 RDB, 기업 AI 도입의 세 가지 벽 등)의 톤을 기준으로 한다.

- **경어체 "~습니다"**를 쓰고, 가끔 "~죠"로 리듬을 준다. 독자에게 말을 거는 질문은 소제목에서만 쓴다.
- **산업 현장의 구체적 예**로 개념을 설명한다. 예: "반도체 공장의 설비 A는 공정 B에 속한다", "이 설비 장애가 어디까지 영향을 미칠까?" 같은 문장. 예는 반도체·에너지·플랜트·제조·금융에서 고른다.
- 개념을 대비해서 정의한다: "데이터베이스가 정보를 저장하는 공간이라면, 온톨로지는 그 정보가 무엇을 의미하는지 설명하는 구조다."
- 마지막 섹션 제목은 "인포시즈는 ~합니다" 형식으로 쓰고, 인포시즈의 접근을 2~3문단으로 설명한다. 마지막 문장은 글 전체의 주장을 한 줄로 정리한다.
- 금지:
  - 과장 수식어: 혁신적인, 획기적인, 압도적인, 최고의
  - 근거 없는 최상급 표현
  - "오늘날 급변하는 ~" 식의 도입
  - 같은 말을 반복하는 요약 문단
  - 이모지
- 제품명 표기: AXIOM, DELTAflow, GOS(첫 등장 시 "GOS(Graph Optimized Security)"). 한글 병기가 필요하면 "델타플로우(DELTAflow)", "고스(GOS)". "Infosys"와 헷갈리지 않게 회사명은 항상 "인포시즈(INFOCZ)"로 처음 소개한다.

## 4. 팩트 규칙

- 인포시즈에 관한 수치·고객·성과는 **팩트 시트에 있는 것만** 쓴다. 팩트 시트에 없으면 문장을 쓰되 `[확인 필요: 무엇을]`을 붙인다. 고객사는 팩트 시트가 허용한 표기(예: "국내 반도체 대기업")만 쓴다.
- 외부 사실(규제 조문, 시장 수치, 경쟁 제품 기능, 표준 정의)은 웹 검색으로 확인하고, 본문 끝 "참고 자료"에 출처를 단다. 공공기관·표준 문서·원 논문을 우선한다.
- 경쟁사를 깎아내리지 않는다. 비교는 방식의 차이(로그 규칙 기반 vs 그래프 기반 인과 분석)로 쓰고, 특정 제품의 약점을 단정하지 않는다.

## 5. 글 유형

### 5.1 해설 (정의·개념)
- 쓰는 때: 문제 인지·기술명 인지 단계. 예: "온톨로지란", "GraphRAG와 RAG 차이", "UEBA란".
- 제목: 실제 질문 문장. "~란 무엇일까?", "A와 B의 차이는 무엇일까".
- 구조:
  1. H1 바로 아래 **2~3문장 답변**: 정의 + 왜 중요한가.
  2. 현장 문제 제기 (1~2문단).
  3. 대비로 설명하는 H2 4~7개. 각 H2는 질문형 또는 단정형.
  4. 표 1개: 비교나 구성 요소 정리.
  5. "인포시즈는 ~합니다".
  6. 참고 자료.
- 근거: 업계 통계 1~2개 이상, 산업 예 2개 이상.

### 5.2 비교·대안
- 쓰는 때: 기술 상세·업체 탐색 단계. 예: "팔란티어 대안", "UEBA와 그래프 기반 탐지 비교", "RAG vs 온톨로지 기반 AI".
- 제목: "A vs B: ~에 맞는 선택은", "~ 도입 전 비교해야 할 N가지".
- 구조:
  1. 결론 요약: 어떤 조건에서 무엇이 맞는지 2~3문장.
  2. **비교 표**: 기준 5~8행.
  3. 기준별 H2 설명.
  4. 선택 가이드: 조건별 추천.
  5. 인포시즈가 맞는 경우와 맞지 않는 경우를 모두 쓴다.
- 비교 대상 제품의 사실은 웹 검색으로 확인하고 출처를 단다.

### 5.3 고객·도입 사례
- 쓰는 때: 업체 탐색 단계. 팩트 시트에 해당 사례의 수치가 있을 때만 제안한다.
- 제목: "[산업] [업무]를 [결과]로: [제품] 도입 사례". 예: "P&ID 도면 분석 4일 → 10분".
- 구조: 요약 박스(고객 유형·문제·도입 범위·결과 수치) → 문제 → 도입 방식 → 결과(수치) → 다음 단계.
- 고객명은 팩트 시트 표기를 따른다.

### 5.4 실무·규제 가이드
- 쓰는 때: 국내 보안의 문제 인지·기술 상세 단계. 예: "산업기술보호법 증적 대응", "내부자 위협 탐지 체계 구축 순서", "SIEM/SOAR 연동 가이드".
- 제목: "~ 대응 방법", "~ 체크리스트", "~ 구축 단계".
- 구조:
  1. 핵심 요건 요약.
  2. 법령·고시 근거: 조문 번호와 출처(법제처, KISA, 국정원 등).
  3. 단계별 절차. 번호 목록을 쓴다.
  4. 체크리스트 표.
  5. 자주 묻는 질문 2~4개.
  6. 인포시즈 GOS가 돕는 부분.
- 담당자(practitioner) 대상으로 쓴다. 국내 보안 기술 상세 단계에서 인용되는 페이지의 73%가 실무자 대상이다.

### 5.5 보도자료형 뉴스 (자동 제안 대상 아님)
실제 사건(출시·수주·논문·협약)이 있어야 하므로 주제 자동 제안에서 제외한다. 사람이 사건을 입력하면 기존 블로그 형식을 따른다.
- 평어체 "~했다".
- 요약 불릿 3개.
- 첫 문장: "온톨로지 기반 엔터프라이즈 AI 기업 '인포시즈'(대표 탁정수)는 ~했다고 N일 밝혔다."
- 배경, 내용, 수치 순으로 쓰고 대표 인용으로 맺는다.
- 길이 1,500~2,500자.

## 6. 채널

원본을 먼저 쓰고, 승인된 원본에서 채널 변형을 파생한다. 변형은 원본에 없는 사실을 추가하지 않는다.

### 6.1 blog.infocz.ai (국문 원본)
- 4,000~6,000자.
- H2 5~9개.
- 표 1개 이상.
- 참고 자료 섹션.
- 메타 설명(120자 이내): 첫 문단 답변을 요약한다.

### 6.2 네이버 블로그 (국문 변형)
네이버 AI 브리핑이 가장 많이 인용하는 출처가 네이버 블로그다(blog.naver.com 4,598건, 2위 Microsoft Learn 489건). [근거](/?m=citations&x=domain&f={"market":["kr_ax","kr_security"],"engine":["naver_ai_briefing"]}) 네이버 인용 페이지는 500~1,500어절이 45%, 표 포함이 30%다. [근거](/?m=share&x=length&f={"market":["kr_ax","kr_security"],"engine":["naver_ai_briefing"],"!length":["__null"]}) [근거](/?m=share&x=visual&f={"market":["kr_ax","kr_security"],"engine":["naver_ai_briefing"],"!visual":["__null"]})
- 2,500~4,000자. 원본에서 한 가지 질문에 집중해 줄인다.
- 제목에 검색 질문을 그대로 넣는다.
- 첫 2~3문장에 답을 둔다.
- 문단은 2~3문장으로 짧게 쓴다.
- 소제목 4~6개.
- 표 1개.
- 경어체를 유지하되 "~해요"는 쓰지 않는다.
- 끝에 원본 링크와 태그 5~10개(검색 질문의 핵심 명사).

### 6.3 LinkedIn
Google AI 개요의 상위 인용 출처에 LinkedIn이 있다. [근거](/?m=citations&x=domain&f={"market":["kr_ax","kr_security"],"engine":["google_aio"]})
- 900~1,500자.
- 마크다운 소제목은 쓰지 않는다.
- 첫 두 줄: 결론이나 수치로 시작한다(피드에서 잘리는 지점).
- 본문: 짧은 문단 4~6개. 필요하면 "→" 대신 번호 목록을 쓴다.
- 마지막 줄: 원본 링크.
- 해시태그 3~5개.
- 1인칭 회사 시점("인포시즈는")으로 쓴다.
- GOS 영문 원본에서 파생할 때는 영문으로 쓴다.

### 6.4 영문 GOS (미국 보안 원본)
미국 보안 질문에서는 브랜드 자사 페이지 인용이 66~72%다. [근거](/?m=share&x=stage&s=publisher&f={"market":["us_security"],"!publisher":["__null"]}) 제품 페이지·블로그·비교 목록이 주로 인용되고, 실무자 대상이 52~65%다. [근거](/?m=share&x=stage&s=page_persona&f={"market":["us_security"],"!page_persona":["__null"]}) 인용 페이지의 31~40%가 1,500단어 이상으로 국문보다 길고, 구조화 마크업이 풍부한 비중도 44~54%로 높다. [근거](/?m=share&x=stage&s=length&f={"market":["us_security"],"!length":["__null"]}) [근거](/?m=share&x=stage&s=markup&f={"market":["us_security"],"!markup":["__null"]})
- 1,200~2,000 words.
- Answer-first opening paragraph.
- H2 per question.
- 비교 표 1개 이상.
- Vocabulary: "insider risk management (IRM)", "UEBA", "insider threat detection", "provenance graph", "SIEM/SOAR integration". Gartner가 UEBA를 IRM으로 재분류한 흐름을 반영한다.
- Tone: neutral, practitioner-facing. No hype adjectives.
- Name INFOCZ GOS as one approach with its trade-offs.
- 같은 팩트 규칙을 적용한다. `[verify: ...]` 표시를 쓴다.

## 7. 엔진별 메모

| 엔진 | 많이 인용하는 것 | 글에 반영할 점 |
|---|---|---|
| ChatGPT | 제품 페이지 34%, 기술 문서 17% [근거](/?m=share&x=format&f={"market":["kr_ax","kr_security"],"engine":["chatgpt"],"!format":["__null"]}) | 정의·스펙을 표와 목록으로 구조화 |
| Claude | 뉴스 54%, 통계 35%, 인용문 16% [근거](/?m=share&x=format&f={"market":["kr_ax","kr_security"],"engine":["claude"],"!format":["__null"]}) [근거](/?m=share&x=evidence&f={"market":["kr_ax","kr_security"],"engine":["claude"],"!evidence":["__null"]}) | 수치와 출처, 전문가 발언 |
| Gemini | 제품 페이지·뉴스 각 26%, 블로그 17% [근거](/?m=share&x=format&f={"market":["kr_ax","kr_security"],"engine":["gemini"],"!format":["__null"]}) | 해설 글 자체가 인용 대상 |
| Google AI 개요 | 뉴스 32%, YouTube·LinkedIn [근거](/?m=share&x=format&f={"market":["kr_ax","kr_security"],"engine":["google_aio"],"!format":["__null"]}) [근거](/?m=citations&x=domain&f={"market":["kr_ax","kr_security"],"engine":["google_aio"]}) | LinkedIn 변형 필수 |
| 네이버 AI 브리핑 | 블로그 30%, 500~1,500어절 45% [근거](/?m=share&x=format&f={"market":["kr_ax","kr_security"],"engine":["naver_ai_briefing"],"!format":["__null"]}) [근거](/?m=share&x=length&f={"market":["kr_ax","kr_security"],"engine":["naver_ai_briefing"],"!length":["__null"]}) | 네이버 변형 필수 |

## 8. 제출 전 점검 (자동 검증과 같은 항목)

- [ ] 제목이 실제 질문 문장이거나 질문에 대한 답인가
- [ ] H1 바로 아래 2~3문장 안에 답(정의·결론)이 있는가
- [ ] 소제목이 채널 기준 개수 안에 있는가
- [ ] 표가 1개 이상 있는가 (LinkedIn 제외)
- [ ] 수치가 1개 이상 있고, 외부 수치마다 출처가 있는가
- [ ] 인포시즈 관련 주장이 팩트 시트에 있거나 `[확인 필요]`로 표시됐는가
- [ ] 금지 표현이 없는가
- [ ] 분량이 채널 범위 안인가
