# 인포시즈 GEO 대시보드

크롤링·라벨링이 끝난 응답을 축별로 집계해 보는 Next.js 앱. 데이터는 Supabase의 `dash` 스키마(`db/dashboard.sql`)만 읽는다.

- 탐색(`/`): 지표 × 가로 항목 × 분할 × 필터. 막대·칸을 누르면 해당 응답 사례와 원문이 열린다. 화면 상태는 URL에 남아 그대로 공유된다.
- 콘텐츠 제안(`/insights`): 인용률을 올릴 콘텐츠 우선순위. 수치는 2026-11-23 집계 기준이며 각 항목이 탐색 화면으로 연결된다.

## 데이터 새로 고침

`dash.response_fact` · `dash.citation_fact`는 머티리얼라이즈드 뷰다.

- pg_cron이 켜져 있으면 매시 7분에 `dash.refresh()`가 돈다 (`db/dashboard.sql`이 일정을 등록).
- `scripts/run_analysis.sh` 마지막 단계에서도 새로 고친다.
- 수동: `select dash.refresh();`
- 뷰 정의를 바꾸면 `python scripts/setup_db.py`로 다시 만든다 (약 2분).

## 환경 변수

| 이름 | 값 |
|---|---|
| `DATABASE_URL` | `postgres://dash_ro.<ref>:<pw>@aws-0-ap-southeast-2.pooler.supabase.com:6543/postgres` (트랜잭션 풀러, 읽기 전용 계정) |
| `SUPABASE_URL` | `https://<ref>.supabase.co` (베이스라인 답변 본문을 Storage에서 읽는다) |
| `SUPABASE_SECRET_KEY` | Supabase secret key. 서버에서만 쓴다 |
| `DASHBOARD_PASSWORD` | Basic 인증 비밀번호 (아이디는 아무거나). 프로덕션에서 없으면 500 |
| `BLOG_DATABASE_URL` | `postgres://blog_rw.<ref>:<pw>@aws-0-ap-southeast-2.pooler.supabase.com:6543/postgres` (블로그 쓰기 계정, `blog` 스키마만) |
| `ANTHROPIC_API_KEY` | 블로그 주제·초안 생성용 |
| `BLOG_INTERNAL_SECRET` | 초안 생성 단계(조사 → 집필)를 잇는 서버 자기 호출용 비밀값. `python -c 'import secrets; print(secrets.token_urlsafe(32))'` |
| `CRON_SECRET` | 주 1회 블로그 수집 cron(`vercel.json`, 월요일 03:00 KST)의 인증값. Vercel이 `Authorization: Bearer …`로 보낸다. 만드는 법은 위와 같다 |
| `VOYAGE_API_KEY` | 링크 추천(벡터 검색) 임베딩용 Voyage AI 키. 없으면 수집 때 임베딩을 건너뛰고 추천 메뉴가 안내 문구만 보여 준다 |

## 블로그 글 수집

`syncSite()`(`lib/blog/posts.ts`)가 blog.infocz.ai 사이트맵의 글을 모두 받아 `blog.posts`에 본문(`body_md`)을 저장하고, 본문이 바뀐 글만 Sonnet으로 요점 요약(`digest`)을 다시 만든다(한 번에 15개, 남은 글은 다음 실행). 새 초안의 링크 후보에는 이 요점이 들어간다.

- 자동: 주 1회 cron → `/api/blog/internal/crawl`
- 수동: 발행된 글 화면의 "사이트에서 다시 가져오기"

같은 수집에서 본문이 바뀐 글은 소제목·문단 단위 조각으로 나눠 Voyage(`voyage-4`)로 임베딩해 `blog.chunks`(pgvector)에 저장한다. 글쓰기 화면에서 본문 글자를 선택하고 우클릭하면, 선택한 문장과 그 문단에 가장 가까운 조각을 가진 글이 링크 후보로 뜬다(같은 언어, 다른 주제만). 추천할 때 LLM은 부르지 않는다.

`dash_ro`는 `dash` 스키마 읽기 권한만 있다. 비밀번호는 루트 `.env`의 `dash_ro_password`.

`blog_rw`는 `blog` 스키마 읽기·쓰기 권한만 있다. 비밀번호는 루트 `.env`의 `blog_rw_password`. 처음 한 번 `create role blog_rw login password '...'`로 만든 뒤 `scripts/setup_db.py`를 돌리면 권한이 붙는다.

## 로컬 실행

```bash
npm install
npm run dev        # .env.local에 DATABASE_URL, BLOG_DATABASE_URL, ANTHROPIC_API_KEY
```

## 배포

```bash
vercel link
vercel env add DATABASE_URL production
vercel env add DASHBOARD_PASSWORD production
vercel env add BLOG_DATABASE_URL production
vercel env add ANTHROPIC_API_KEY production
vercel env add BLOG_INTERNAL_SECRET production
vercel env add CRON_SECRET production
vercel env add VOYAGE_API_KEY production
vercel deploy --prod
```

함수 리전은 DB와 같은 시드니(`vercel.json`의 `syd1`).
