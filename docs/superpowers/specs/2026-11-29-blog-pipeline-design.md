# 블로그 자동 작성 파이프라인 설계

GEO 공백 주제를 찾아 제안하고, 사람이 승인한 주제의 글을 Claude가 쓰고, 피드백으로 고친다. 게시는 사람이 한다.

## 결정 사항

- 실행: 전부 Vercel (`dashboard/` Next.js). 백그라운드 작업은 API route + `after()`. 주기 실행 없음, 버튼으로만 시작.
- 채널: 원본 1편(국문 blog.infocz.ai 또는 영문 GOS) → 승인 후 네이버 블로그·LinkedIn 변형 파생.
- 사실 근거: 팩트 시트(CONTEXT.md + 자사 사이트 크롤) + Claude 웹 검색. 팩트 시트에 없는 인포시즈 주장은 `[확인 필요]`.
- 가이드: `dashboard/lib/blog/guide.md`. 프롬프트에 그대로 들어가고 `/blog/guide`에서 보여준다. 수정은 커밋으로.
- 모델: 주제 제안·원본 작성 `claude-opus-5-5`, 파생 `claude-sonnet-5-5`.

## 데이터 (`blog` 스키마, `db/blog.sql`)

- `blog.topics(id, status, spec jsonb, error, created_at, updated_at)`
  - status: `proposed | approved | rejected | writing | drafted | failed`
  - spec: `title, queries[], market, stage, type, engines[], outline[], facts_needed[], rationale`
- `blog.drafts(id, topic_id, channel, version, parent_id, body_md, sources jsonb, feedback, status, error, created_at)`
  - channel: `blog_ko | blog_en | naver | linkedin`
  - status: `writing | ready | approved | failed`
- 역할 `blog_rw`: `blog` 읽기·쓰기, `dash` 읽기. 기존 `dash_ro` 변경 없음.

## 흐름

1. 주제 생성: dash 뷰에서 공백 질문군(언급률 낮음 + 인용 많음, problem·tech_name 우선) + 대표 질의 + 인용된 경쟁 URL → 가이드 + 기존 주제 제목과 함께 Claude → 주제 5개 `proposed`.
2. 승인 → `writing` → Claude(웹 검색 도구) 원본 작성 → `drafts` v1 `ready`, 주제 `drafted`.
3. 수정 요청: 피드백 + 이전 본문 → 새 버전.
4. 원본 승인 → 네이버·LinkedIn 버튼 → 파생 초안.
5. 실패: `failed` + error 저장, 재시도 버튼.

## 화면

- `/blog`: 주제 카드, 승인/거절, 상태, 주제 생성 버튼.
- `/blog/[id]`: 초안 렌더, 버전 전환, 피드백, 파생 버튼, 마크다운 복사, `[확인 필요]` 개수.
- `/blog/guide`: 가이드 렌더.

## 검증

스크립트 하나: 주제 1개 → 원본 1편 실제 생성 → 가이드 8절 기계 점검 항목(질문형 제목, 첫 문단 답, 소제목 수, 표, sources 비어 있지 않음, 분량).

## 제외

자동 게시, 주기 실행, 가이드 UI 편집, 사용자별 계정, 보도자료형 자동 제안.
