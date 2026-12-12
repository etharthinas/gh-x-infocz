# Growth Hackers GEO 측정 — 쿼리 세트 v0.1

브랜드명을 쓰지 않은 질문을 받았을 때 AI(ChatGPT·Gemini·Claude·Google AI Overviews·네이버 AI 브리핑)가 Growth Hackers(GH)를 언급하거나 ghsnu.com을 인용하는지 측정한다. 방법은 인포시즈 GEO(이 저장소)와 같고, 크롤러와 DB 스키마도 그대로 재사용한다. 분석은 `analysis/ghsnu.py`, 적재는 `scripts/load_ghsnu.py`, 스키마는 `db/ghsnu.sql`. 측정 결과는 admin DB의 `geo` 스키마로 옮겼다(admin `scripts/geo/import_ghsnu.py`).

## 파일

- `build_queries.py` — 쿼리의 원본. 고치면 다시 실행한다.
- `queries.csv` — 생성 결과. seed 160개(core 128 + 마케팅 진단 32), control 9개.
- `entities.json` — 언급·인용 매칭용 엔티티: 자기, 경쟁, 생태계, 증거(파트너사·알럼나이 회사).

## 축

| 축 | 값 | 판별 규칙 |
|---|---|---|
| audience (시장) | `applicant` 지원 희망 대학(원)생 · `company` 데이터 프로젝트를 맡길 곳을 찾는 기업 | 질문자 관점. 회사가 맡기는 질문이면 company |
| stage (인지) | `problem` · `category` · `criteria` · `vendor` | 이름을 요구하면 vendor. 고르는 기준·비용·기간·비교를 물으면 criteria. 해법 범주(학회·산학 프로젝트)를 명시하면 category. 나머지는 problem |
| anchor (고유명사) | `general` · `competitor` · `ecosystem` · `proof` | 경쟁 학회나 대안(투빅스·크몽 등)이 나오면 competitor. 서울대·경영대가 나오면 ecosystem. 파트너사나 알럼나이 회사(코인원·네이버 등)가 나오면 proof. 아무것도 없으면 general |
| focus (분야) | `da` 데이터 분석 · `ds` 데이터 사이언스·모델링 · `ax` LLM·AI 도입·AI 제품 · `any` (두 시장 공통) | 질문의 분야. GH의 실제 활동만 쓴다. seed에는 "그로스해킹·마케팅"을 넣지 않는다(assert) |
| constraint (조건) | applicant: `none` `non_major` `time` `career` · company: `none` `budget` `timeline` `data_security` | 문장에 담긴 제약 |

- audience × stage × anchor × focus는 전부 교차한다 (2×4×4×4 = 128).
- constraint는 `(stage + anchor + focus) mod 4` 규칙으로 배정한다(라틴 방진). 그래서 모든 축의 각 값이 시장마다 정확히 16개씩 나온다.
- 이 방식으로 주효과와 2요인 교호작용(constraint 제외)을 볼 수 있다. 인포시즈처럼 1,200개를 전부 교차할 때보다 비용은 1/10이다.
- **seed 쿼리에는 브랜드명이 없다.** `build_queries.py`의 assert가 이를 확인한다. control 9개는 "서울대 그로스해커스는 어떤 학회야?"류로, 엔티티 정확도와 GrowthHackers.com 이름 충돌을 확인하는 용도다. 노출률 분모에서는 뺀다.

## 측정 계획 (안)

- 엔진 5개 × 160 쿼리 × 5회 = 4,000응답 (인포시즈 기준 ChatGPT 로그인 계정으로 약 2일)
- **서술(framing) 라벨**: GH가 언급되면 답변이 GH를 무엇으로 소개하는지 `marketing` / `data_analysis` / `data_science` / `ai_ax` / `other`로 라벨링한다. 이름 때문에 마케팅 학회로 오인되는 비율을 재고, control 3개로 직접 확인한다.
- **마케팅 진단 블록** (`block=marketing_probe`, 32개, core와 별도 집계):
  - 구성: 시장 2 × 인지 4 × 앵커 4. constraint는 core와 같은 방식으로 회전한다.
  - `term`: `growth_hacking`("그로스해킹" 포함)과 `marketing`(일반 마케팅어)을 반씩 둔다. 둘 다 인지·앵커·조건과 고르게 교차한다.
  - 봐야 할 것:
    1. 마케팅 질문에서의 GH 언급률을 core(데이터·AI 질문)와 비교한다. 마케팅 쪽이 높으면 AI가 GH를 마케팅 쪽으로 분류하고 있다는 뜻이다.
    2. `growth_hacking`과 `marketing`을 비교한다. "그로스해킹" 단어에만 잡히면 이름 효과이고, 일반 마케팅어에도 잡히면 출처 서술이 문제다.
    3. 마케팅 질문에서 GH가 나온 답변의 **인용 URL**을 본다. 오인의 출처(링커리어 2018 글, 나무위키, 인스타 소개 등)가 여기서 나오고, 이것이 고쳐야 할 페이지 목록이 된다.
    4. 같은 출처가 core 답변에서는 어떻게 인용되는지 본다. 서술 라벨과 교차하면 페이지별로 "마케팅으로 소개한 비율"을 낼 수 있다.
- 지표: GH 언급률·순위, ghsnu.com 인용률, 경쟁 학회 SOV, 인용 출처 도메인(링커리어·나무위키·캠퍼스픽 등)
- 사전 가설 (웹 조사, 2026-12-02):
  - 일반 질의("대학생 데이터 분석 학회 추천")는 투빅스·보아즈·비타민·YBIGTA·KUBIG가 차지하고 GH는 빠진다.
  - "서울대" 앵커가 있으면 노출된다.
  - 기업 질의는 대학 캡스톤·데이터스테이션·크몽으로 간다.
  - 제3자 페이지에는 2018년 정보("30여 개 기업")가 남아 있다.

## 열린 결정

- 인포시즈 Supabase에 batch/프로젝트 컬럼을 추가해 같이 쓸지, 아니면 별도 DB를 둘지
- 쿼리 문장 검수: 학회원이 실제로 쓰는 표현인지
