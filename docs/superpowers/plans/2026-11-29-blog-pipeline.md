# 블로그 자동 작성 파이프라인 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 대시보드(infocz-geo.vercel.app)에서 GEO 공백 주제를 제안받고, 승인한 주제의 블로그 원본·수정본·채널 변형을 Claude가 작성하게 한다.

**Architecture:** Next.js 16 API route가 Supabase `blog` 스키마(쓰기 역할 `blog_rw`)에 상태를 쓰고, 긴 생성 작업은 `after()`로 응답 뒤에 돌린다. 프롬프트는 `lib/blog/guide.md`(작성 가이드) + `lib/blog/facts.md`(팩트 시트)를 system으로 쓰고, 원본 작성에는 Claude 웹 검색 도구를 붙인다. 초안 하나를 돌리는 함수 `runDraft(id)` 하나가 작성·수정·파생을 모두 처리한다(부모 초안 유무와 채널로 모드 결정).

**Tech Stack:** Next.js 16.4 (App Router, `cacheComponents`), `postgres` 4, `@anthropic-ai/sdk`, `zod`, `marked`, Tailwind 4, Supabase Postgres, Vercel (syd1).

**Spec:** `docs/superpowers/specs/2026-11-29-blog-pipeline-design.md`

## Global Constraints

- 모델: 주제 제안·원본 작성·수정 `claude-opus-5-5`, 채널 파생 `claude-sonnet-5-5`. 날짜 접미사 금지.
- Opus 5.5: `thinking` 파라미터 생략(항상 adaptive), `output_config.effort: "high"`, 웹 검색 도구 `web_search_20260209`. 강제 `tool_choice` 금지. 프리필 금지.
- 거절 대비: `client.beta.messages.stream`에 `betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`.
- `dash_ro`(읽기 전용)는 변경하지 않는다. 블로그 쓰기는 `blog_rw` 역할과 `BLOG_DATABASE_URL`로만 한다.
- Supabase 트랜잭션 풀러(6543)라 `postgres(..., { prepare: false })`.
- LLM이 만든 마크다운을 HTML로 렌더할 때 원시 HTML은 이스케이프한다(웹 검색 결과 경유 주입 방지).
- 화면 문구는 한국어. `dashboard/AGENTS.md`: 이 Next.js는 학습 데이터와 다르다. API를 쓰기 전 `dashboard/node_modules/next/dist/docs/`에서 확인한다.
- 커밋할 때는 이 계획이 만든 파일만 `git add`한다. 작업 트리에 관련 없는 미커밋 변경이 많다.
- 비밀값(`.env`, API 키, DB 비밀번호)은 커밋·출력하지 않는다.

## File Structure

```
db/blog.sql                              blog 스키마 · 테이블 · blog_rw 권한 (멱등)
scripts/setup_db.py                      (수정) blog.sql도 적용
dashboard/package.json                   (수정) @anthropic-ai/sdk, zod, marked
dashboard/next.config.ts                 (수정) md 파일을 함수 번들에 포함
dashboard/tsconfig.json                  (수정) *.test.ts 제외
dashboard/README.md                      (수정) blog_rw · 새 환경변수
dashboard/lib/blog/guide.md              (있음) 작성 가이드
dashboard/lib/blog/facts.md              팩트 시트 (자사 사이트 크롤 + CONTEXT.md)
dashboard/lib/blog/types.ts              TopicSpec zod 스키마, Channel, 상태 타입
dashboard/lib/blog/check.ts              초안 기계 점검 (순수 함수)
dashboard/lib/blog/check.test.ts         check.ts 테스트 (node --test)
dashboard/lib/blog/md.ts                 marked 렌더러 (HTML 이스케이프)
dashboard/lib/blog/db.ts                 blog_rw 연결
dashboard/lib/blog/claude.ts             Anthropic 호출: generate(), proposeTopics()
dashboard/lib/blog/prompts.ts            system/user 프롬프트 조립
dashboard/lib/blog/gaps.ts               dash 뷰에서 공백 질문군 집계
dashboard/lib/blog/run.ts                runDraft(id), startDraft()
dashboard/app/api/blog/topics/route.ts            GET 목록, POST 주제 생성
dashboard/app/api/blog/topics/[id]/route.ts       GET 상세, PATCH 승인·거절
dashboard/app/api/blog/drafts/[id]/route.ts       POST revise|approve|derive|retry
dashboard/app/blog/page.tsx              주제 목록
dashboard/app/blog/[id]/page.tsx         주제 상세 · 초안
dashboard/app/blog/guide/page.tsx        가이드 렌더
dashboard/components/Blog.tsx            목록 클라이언트 컴포넌트
dashboard/components/BlogTopic.tsx       상세 클라이언트 컴포넌트
dashboard/components/Nav.tsx             (수정) 블로그 링크
```

---

### Task 1: `blog` 스키마와 `blog_rw` 역할

**Files:**
- Create: `db/blog.sql`
- Modify: `scripts/setup_db.py:31` (적용 목록에 `blog` 추가)
- Modify: `dashboard/README.md` (blog_rw 생성법, `BLOG_DATABASE_URL`)

**Interfaces:**
- Produces: 테이블 `blog.topics(id, status, spec jsonb, error, created_at, updated_at)`, `blog.drafts(id, topic_id, channel, version, parent_id, body_md, sources jsonb, feedback, checks jsonb, status, error, created_at, updated_at)`. 역할 `blog_rw`. 환경변수 `BLOG_DATABASE_URL`.

- [ ] **Step 1: `db/blog.sql` 작성**

```sql
-- 블로그 작성 파이프라인 상태. 대시보드(Vercel)가 blog_rw 계정으로 읽고 쓴다. 멱등.
create schema if not exists blog;

create table if not exists blog.topics (
    id         bigserial primary key,
    status     text not null default 'proposed'
               check (status in ('proposed', 'approved', 'rejected', 'writing', 'drafted', 'failed')),
    spec       jsonb not null,            -- lib/blog/types.ts TopicSpec
    error      text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists blog.drafts (
    id         bigserial primary key,
    topic_id   bigint not null references blog.topics (id) on delete cascade,
    channel    text not null check (channel in ('blog_ko', 'blog_en', 'naver', 'linkedin')),
    version    int not null,
    parent_id  bigint references blog.drafts (id),   -- 같은 채널이면 수정본, 다른 채널이면 파생본
    body_md    text,
    sources    jsonb not null default '[]',          -- [{url, title}]
    feedback   text,                                  -- 이 버전을 만들 때 준 수정 요청
    checks     jsonb not null default '[]',          -- lib/blog/check.ts 결과
    status     text not null default 'writing' check (status in ('writing', 'ready', 'approved', 'failed')),
    error      text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (topic_id, channel, version)
);
create index if not exists drafts_topic on blog.drafts (topic_id);

-- PostgREST(anon/authenticated)로는 닿지 않게 한다
revoke all on schema blog from public;

-- blog_rw는 이 파일 밖에서 한 번 만든다 (dashboard/README.md)
do $$ begin
    if exists (select 1 from pg_roles where rolname = 'blog_rw') then
        grant usage on schema blog to blog_rw;
        grant select, insert, update on all tables in schema blog to blog_rw;
        grant usage on all sequences in schema blog to blog_rw;
    end if;
end $$;
```

- [ ] **Step 2: `scripts/setup_db.py` 적용 목록에 추가**

```python
        for name in ("crawl_ext", "analysis", "dashboard", "blog"):  # 멱등: 기존 DB에도 매번 적용. 뒤 파일이 앞 파일을 참조하므로 순서 고정
```

- [ ] **Step 3: `blog_rw` 역할을 만들고 비밀번호를 `.env`에 저장**

비밀번호는 출력하지 않는다.

```bash
cd /Users/Jay/Desktop/GH/인포시즈/gh-x-infocz
PW=$(python3 -c "import secrets; print(secrets.token_urlsafe(24))")
grep -q '^blog_rw_password=' .env || echo "blog_rw_password=$PW" >> .env
uv run -q --with "psycopg[binary]" --with python-dotenv python -c "
import sys; sys.path.insert(0, 'scripts')
from db import connect; from dotenv import dotenv_values
pw = dotenv_values('.env')['blog_rw_password']
with connect() as c:
    if not c.execute(\"select 1 from pg_roles where rolname='blog_rw'\").fetchone():
        c.execute(f\"create role blog_rw login password '{pw}'\")
print('ok')"
```

Expected: `ok`

- [ ] **Step 4: 스키마 적용**

Run: `uv run -q --with "psycopg[binary]" --with python-dotenv python scripts/setup_db.py`
Expected: 마지막 줄 `db/blog.sql applied`. `dashboard.sql`이 dash 뷰를 다시 만들기 때문에 약 2분이 걸릴 수 있다.

- [ ] **Step 5: blog_rw로 쓰기와 권한 경계 확인**

```bash
uv run -q --with "psycopg[binary]" --with python-dotenv python -c "
import psycopg; from dotenv import dotenv_values; from urllib.parse import urlparse
e = dotenv_values('.env'); ref = urlparse(e['connection_string']).hostname.split('.')[1]
c = psycopg.connect(host='aws-0-ap-southeast-2.pooler.supabase.com', port=6543, dbname='postgres',
    user=f'blog_rw.{ref}', password=e['blog_rw_password'], prepare_threshold=None, autocommit=True)
i = c.execute(\"insert into blog.topics (spec) values ('{}') returning id\").fetchone()[0]
print('insert ok', i)
c.execute('update blog.topics set status=%s where id=%s', ('rejected', i))
try: c.execute('select 1 from public.queries limit 1'); print('UNEXPECTED: public readable')
except Exception as x: print('public blocked:', type(x).__name__)
"
```

Expected: `insert ok <n>` 다음 `public blocked: InsufficientPrivilege`. 테스트로 넣은 행은 `rejected`로 남는다. 지우지 않는다(blog_rw에는 delete 권한이 없다).

- [ ] **Step 6: `dashboard/README.md` 환경변수 표와 배포 명령에 추가**

환경변수 표에 행 두 개를 추가한다.

```markdown
| `BLOG_DATABASE_URL` | `postgres://blog_rw.<ref>:<pw>@aws-0-ap-southeast-2.pooler.supabase.com:6543/postgres` (블로그 쓰기 계정, `blog` 스키마만) |
| `ANTHROPIC_API_KEY` | 블로그 주제·초안 생성용 |
```

`dash_ro` 설명 아래에 다음 문단을 추가한다.

```markdown
`blog_rw`는 `blog` 스키마 읽기·쓰기 권한만 있다. 비밀번호는 루트 `.env`의 `blog_rw_password`. 처음 한 번 `create role blog_rw login password '...'`로 만든 뒤 `scripts/setup_db.py`를 돌리면 권한이 붙는다.
```

배포 명령에도 두 줄을 추가한다.

```bash
vercel env add BLOG_DATABASE_URL production
vercel env add ANTHROPIC_API_KEY production
```

- [ ] **Step 7: 커밋**

```bash
git add db/blog.sql scripts/setup_db.py dashboard/README.md
git commit -m "Add blog schema and blog_rw role for the writing pipeline"
```

---

### Task 2: 의존성, 팩트 시트, 가이드 페이지

**Files:**
- Modify: `dashboard/package.json` (npm install로)
- Modify: `dashboard/next.config.ts`
- Modify: `dashboard/tsconfig.json`
- Create: `dashboard/lib/blog/facts.md`
- Create: `dashboard/lib/blog/md.ts`
- Create: `dashboard/app/blog/guide/page.tsx`
- Modify: `dashboard/components/Nav.tsx`

**Interfaces:**
- Produces: `renderMd(md: string): string` (`lib/blog/md.ts`). 파일 `lib/blog/facts.md`. 라우트 `/blog/guide`. Nav 링크 `/blog`.

- [ ] **Step 1: 의존성 설치**

```bash
cd /Users/Jay/Desktop/GH/인포시즈/gh-x-infocz/dashboard
npm ci && npm install @anthropic-ai/sdk zod marked
```

Expected: 에러 없이 끝나고 `package.json` dependencies에 세 패키지가 추가된다.

- [ ] **Step 2: Next 16 문서에서 쓸 API를 확인**

```bash
ls node_modules/next/dist/docs/
grep -rl "after(" node_modules/next/dist/docs | head
grep -rl "outputFileTracingIncludes" node_modules/next/dist/docs | head
grep -rl "maxDuration" node_modules/next/dist/docs | head
```

찾은 문서를 읽고 세 가지를 확인한다. 아래 단계와 Task 6의 코드가 문서와 다르면 문서를 따른다.
- `after`의 import 경로(`next/server`)
- `outputFileTracingIncludes`의 키 형식
- route segment `maxDuration` 사용법

- [ ] **Step 3: `next.config.ts`에 md 파일 포함 설정 추가**

```ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // 블로그 프롬프트가 런타임에 읽는 가이드·팩트 시트를 함수 번들에 넣는다
  outputFileTracingIncludes: { "/api/blog/**": ["./lib/blog/*.md"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};
```

- [ ] **Step 4: `tsconfig.json`의 `exclude`에 테스트 파일 추가**

`check.test.ts`는 `node --test`가 `.ts` 확장자 import로 직접 돌리므로 Next 타입 검사에서 뺀다.

```json
  "exclude": ["node_modules", "**/*.test.ts"]
```

기존 `exclude` 배열이 있으면 `"**/*.test.ts"`만 추가한다.

- [ ] **Step 5: 팩트 시트 작성 (`lib/blog/facts.md`)**

1. 자사 페이지를 수집한다. 받은 파일은 scratchpad의 빈 디렉터리에 둔다.
   - `https://infocz.co.kr/`
   - `https://infocz.co.kr/axiom`
   - `https://infocz.co.kr/deltaflow`
   - GOS 페이지(홈에서 링크 확인)
   - blog.infocz.ai 보도자료 글 15편 (Task 이전에 `scratchpad/blog/posts/`에 수집해 둔 것)
2. 아래 형식으로 정리한다. 모든 수치에는 출처 URL을 단다. 고객 표기는 공개 자료에 쓰인 그대로 적는다.
3. 이 파일은 사람이 검토하는 문서다. 다 쓰면 사용자에게 검토를 요청한다.

```markdown
# 인포시즈 팩트 시트

본문에 쓰는 인포시즈 관련 수치·고객·성과는 이 파일에 있는 것만 쓴다. 갱신: 2026-11-29.

## 회사
- 온톨로지 기반 엔터프라이즈 AI 기업. 대표 탁정수. 2018년부터 그래프 기술 독자 개발. (출처: ...)

## AXIOM
- ...

## DELTAflow
- 약 2만 장 규모의 실제 산업 도면 데이터로 학습 중 (출처: https://blog.infocz.ai/industrial-drawing-recognition-ai)

## GOS
- 2026-10 정식 출시, 국내 반도체 대기업 전사 공급 (출처: https://blog.infocz.ai/graph-ai-security-gos)
- EDR 환경 검증: 미탐률 0%, 정상 로그 99.998% 분석 제외. LLM 분석 대상은 전체 행위 그래프의 0.068% (출처: 같은 글)
- SIEM·SOAR를 교체하지 않고 연동 (출처: 같은 글)

## 고객·실적 표기 규칙
- 공개 표기: "국내 반도체 대기업", ... 실명은 공개 자료에 실명이 나온 경우만(예: 한국전력 'AI 버추얼 그리드' 실증).

## 연구·대외 활동
- ...
```

- [ ] **Step 6: `lib/blog/md.ts` 작성**

```ts
import { Marked } from "marked";

// LLM 출력은 웹 검색 결과를 거치므로 원시 HTML을 그대로 렌더하지 않는다
const marked = new Marked({
  gfm: true,
  renderer: {
    html({ text }) {
      return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    },
  },
});

export function renderMd(md: string): string {
  return marked.parse(md, { async: false }) as string;
}
```

- [ ] **Step 7: 가이드 페이지 `app/blog/guide/page.tsx` 작성**

```tsx
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderMd } from "@/lib/blog/md";

export const metadata = { title: "작성 가이드 | 인포시즈 GEO" };

export default function Page() {
  const md = readFileSync(path.join(process.cwd(), "lib/blog/guide.md"), "utf8");
  return (
    <main className="mx-auto max-w-[860px] px-4 pb-32 pt-10 md:px-8">
      <article className="prose-blog" dangerouslySetInnerHTML={{ __html: renderMd(md) }} />
    </main>
  );
}
```

- [ ] **Step 8: `globals.css` 끝에 `.prose-blog` 스타일 추가**

토큰은 기존 `globals.css`에 있는 색 변수 이름(`--color-ink`, `--color-ink-2`, `--color-line`, `--color-accent` 등)을 확인해서 맞춘다.

```css
.prose-blog { font-size: 15px; line-height: 1.75; color: var(--color-ink-2); }
.prose-blog h1 { font-size: 28px; font-weight: 600; color: var(--color-ink); margin: 0 0 16px; letter-spacing: -0.01em; }
.prose-blog h2 { font-size: 20px; font-weight: 600; color: var(--color-ink); margin: 40px 0 12px; }
.prose-blog h3 { font-size: 16px; font-weight: 600; color: var(--color-ink); margin: 24px 0 8px; }
.prose-blog p, .prose-blog ul, .prose-blog ol { margin: 0 0 14px; }
.prose-blog ul { list-style: disc; padding-left: 20px; }
.prose-blog ol { list-style: decimal; padding-left: 20px; }
.prose-blog strong { color: var(--color-ink); font-weight: 600; }
.prose-blog code { font-size: 13px; background: var(--color-surface); padding: 1px 5px; border-radius: 4px; }
.prose-blog table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px; display: block; overflow-x: auto; }
.prose-blog th, .prose-blog td { border: 1px solid var(--color-line); padding: 6px 10px; text-align: left; vertical-align: top; }
.prose-blog th { color: var(--color-ink); font-weight: 600; }
.prose-blog a { color: var(--color-accent); text-decoration: underline; text-underline-offset: 2px; }
```

- [ ] **Step 9: `components/Nav.tsx`에 링크 추가**

```tsx
import { ChartLineUp, Compass, Lightbulb, ListMagnifyingGlass, PencilLine } from "@phosphor-icons/react";
// ...
  { href: "/insights", label: "콘텐츠 제안", icon: Lightbulb },
  { href: "/blog", label: "블로그", icon: PencilLine },
```

- [ ] **Step 10: 빌드하고 화면 확인**

1. `npm run build`를 돌린다. Expected: 성공.
2. `.env.local`에 `DATABASE_URL`이 있는 상태로 `npm run dev`를 띄운다.
3. `http://localhost:3000/blog/guide`를 연다. 확인할 것:
   - 가이드의 표가 렌더된다.
   - 사이드바에 "블로그" 링크가 보인다.
   - 폭 375px에서 가로 스크롤이 생기지 않는다(표는 자체 스크롤).

- [ ] **Step 11: 커밋**

```bash
git add dashboard/package.json dashboard/package-lock.json dashboard/next.config.ts dashboard/tsconfig.json \
  dashboard/lib/blog/guide.md dashboard/lib/blog/facts.md dashboard/lib/blog/md.ts \
  dashboard/app/blog/guide/page.tsx dashboard/app/globals.css dashboard/components/Nav.tsx
git commit -m "Add blog writing guide page and fact sheet"
```

`globals.css`·`Nav.tsx`에는 이 계획과 무관한 미커밋 변경이 이미 있다. 커밋 전에 `git diff --cached`로 확인하고, 무관한 변경이 섞이면 사용자에게 묻는다.

---

### Task 3: 타입과 초안 기계 점검

**Files:**
- Create: `dashboard/lib/blog/types.ts`
- Create: `dashboard/lib/blog/check.ts`
- Test: `dashboard/lib/blog/check.test.ts`

**Interfaces:**
- Produces:
  - `TopicSpec`(zod 스키마 `TopicSpecSchema`, 타입 `TopicSpec`)
  - `Channel = "blog_ko" | "blog_en" | "naver" | "linkedin"`
  - `channelFor(market): Channel`
  - `Check = { key: string; label: string; ok: boolean; detail: string }`
  - `checkDraft(md: string, channel: Channel): Check[]`
  - `verifyCount(md: string): number`

- [ ] **Step 1: `types.ts` 작성**

```ts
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
export type TopicSpec = z.infer<typeof TopicSpecSchema>;

export function channelFor(market: TopicSpec["market"]): Channel {
  return market === "us_security" ? "blog_en" : "blog_ko";
}

export const CHANNEL_LABEL: Record<Channel, string> = {
  blog_ko: "블로그 원본", blog_en: "영문 원본", naver: "네이버 블로그", linkedin: "LinkedIn",
};
```

- [ ] **Step 2: 실패하는 테스트 작성 (`check.test.ts`)**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDraft, verifyCount } from "./check.ts";

const para = "온톨로지는 데이터의 의미와 관계를 정의한 지식 구조입니다. 2025년 기준 기업의 30%가 도입을 검토합니다.";
const good =
  `# 온톨로지란 무엇일까?\n\n${para}\n\n` +
  Array.from({ length: 6 }, (_, i) => `## 소제목 ${i + 1}\n\n${"본문 문장입니다. ".repeat(45)}`).join("\n\n") +
  `\n\n| 구분 | 설명 |\n|---|---|\n| A | B |\n\n## 참고 자료\n\n- https://example.com`;

const byKey = (md: string, ch: Parameters<typeof checkDraft>[1]) =>
  Object.fromEntries(checkDraft(md, ch).map((c) => [c.key, c.ok]));

test("good blog_ko passes all checks", () => {
  const r = byKey(good, "blog_ko");
  assert.deepEqual(r, { title: true, answer_first: true, headings: true, table: true, numbers: true, length: true, banned: true });
});

test("missing table and banned word fail", () => {
  const md = good.replace(/\| 구분[\s\S]*?\| A \| B \|\n/, "").replace("본문 문장입니다.", "혁신적인 문장입니다.");
  const r = byKey(md, "blog_ko");
  assert.equal(r.table, false);
  assert.equal(r.banned, false);
});

test("answer_first fails when first paragraph is a heading", () => {
  const md = good.replace(`${para}\n\n`, "");
  assert.equal(byKey(md, "blog_ko").answer_first, false);
});

test("linkedin skips title/table, enforces no headings", () => {
  const md = `${"인포시즈는 2018년부터 그래프 기술을 개발했습니다. ".repeat(40)}\n\n#온톨로지 #AI`;
  const r = byKey(md, "linkedin");
  assert.equal(r.headings, true);
  assert.equal(r.title, undefined);
  assert.equal(r.table, undefined);
  assert.equal(byKey(md + "\n\n## 소제목", "linkedin").headings, false);
});

test("blog_en length counts words", () => {
  const md = `# What is UEBA?\n\nUEBA detects anomalies in 2025 logs.\n\n` +
    Array.from({ length: 5 }, (_, i) => `## H${i}\n\n${"word ".repeat(300)}`).join("\n\n") + `\n\n| a | b |\n|---|---|\n| 1 | 2 |`;
  assert.equal(byKey(md, "blog_en").length, true);
});

test("verifyCount counts both markers", () => {
  assert.equal(verifyCount("a [확인 필요: 고객명] b [verify: number] c"), 2);
});
```

- [ ] **Step 3: 테스트가 실패하는지 확인**

Run: `cd dashboard && node --test lib/blog/check.test.ts`
Expected: FAIL. `Cannot find module './check.ts'`

- [ ] **Step 4: `check.ts` 작성**

```ts
import type { Channel } from "./types";

export type Check = { key: string; label: string; ok: boolean; detail: string };

// 가이드 6절 분량·소제목 기준. en은 단어 수, 나머지는 글자 수(참고 자료 섹션 제외).
const RULES: Record<Channel, { min: number; max: number; unit: "chars" | "words"; h2: [number, number] }> = {
  blog_ko: { min: 4000, max: 6000, unit: "chars", h2: [5, 9] },
  blog_en: { min: 1200, max: 2000, unit: "words", h2: [4, 10] },
  naver: { min: 2500, max: 4000, unit: "chars", h2: [4, 6] },
  linkedin: { min: 900, max: 1500, unit: "chars", h2: [0, 0] },
};
const BANNED = ["혁신적", "획기적", "압도적", "최고의", "오늘날 급변", "revolutionary", "game-changing", "cutting-edge", "seamless"];

export function verifyCount(md: string) {
  return (md.match(/\[(확인 필요|verify)[^\]]*\]/g) ?? []).length;
}

export function checkDraft(md: string, channel: Channel): Check[] {
  const r = RULES[channel];
  const body = md.split(/\n##\s*(참고 자료|References|Sources)\s*\n/)[0];
  const lines = body.split("\n");
  const h2 = lines.filter((l) => /^##\s/.test(l)).length;
  const size = r.unit === "words" ? body.split(/\s+/).filter(Boolean).length : body.length;
  const out: Check[] = [];

  if (channel !== "linkedin") {
    out.push({ key: "title", label: "H1 제목", ok: /^#\s+\S/.test(lines[0] ?? ""), detail: lines[0]?.slice(0, 80) ?? "" });
    // H1 다음 첫 비어 있지 않은 블록이 소제목·표·목록이 아닌 문단이어야 한다
    const first = body.split(/\n\s*\n/).slice(1).find((b) => b.trim()) ?? "";
    const isPara = !!first && !/^(#|\||[-*] |\d+\. )/.test(first.trim());
    out.push({ key: "answer_first", label: "첫 문단에 답", ok: isPara && first.length <= 600, detail: first.slice(0, 120) });
  }
  out.push({ key: "headings", label: "소제목 수", ok: h2 >= r.h2[0] && h2 <= r.h2[1], detail: `${h2}개 (기준 ${r.h2[0]}~${r.h2[1]})` });
  if (channel !== "linkedin") {
    out.push({ key: "table", label: "표", ok: /^\s*\|?\s*:?-{3,}/m.test(body), detail: "" });
  }
  out.push({ key: "numbers", label: "수치 포함", ok: /\d/.test(lines.filter((l) => !/^#/.test(l)).join("\n")), detail: "" });
  out.push({ key: "length", label: "분량", ok: size >= r.min && size <= r.max, detail: `${size.toLocaleString()}${r.unit === "words" ? "단어" : "자"} (기준 ${r.min.toLocaleString()}~${r.max.toLocaleString()})` });
  const hit = BANNED.filter((w) => md.includes(w));
  out.push({ key: "banned", label: "금지 표현", ok: hit.length === 0, detail: hit.join(", ") });
  return out;
}
```

`check.ts`가 `./types`를 import하면 `types.ts`가 `zod`를 불러오지만 `import type`이라 런타임에는 지워진다. 그래서 `node --test`에서도 zod 없이 돈다.

- [ ] **Step 5: 테스트 통과 확인**

Run: `cd dashboard && node --test lib/blog/check.test.ts`
Expected: `pass 6`, `fail 0`.

통과하지 않으면 다음 기준으로 판단한다.
- `good` 픽스처가 분량 기준(4,000~6,000자)을 못 맞추면 픽스처의 `repeat` 횟수를 고친다.
- 그 외 실패는 로직 버그로 보고 로직을 고친다.

- [ ] **Step 6: 커밋**

```bash
git add dashboard/lib/blog/types.ts dashboard/lib/blog/check.ts dashboard/lib/blog/check.test.ts
git commit -m "Add blog topic spec types and draft checks"
```

---

### Task 4: Claude 호출과 프롬프트

**Files:**
- Create: `dashboard/lib/blog/claude.ts`
- Create: `dashboard/lib/blog/prompts.ts`

**Interfaces:**
- Consumes: `TopicSpecSchema`, `TopicSpec`, `Channel`, `CHANNEL_LABEL` (Task 3)
- Produces:
  - `generate(opts: { model: string; system: string; user: string; webSearch: boolean }): Promise<{ text: string; sources: { url: string; title: string }[] }>`
  - `proposeTopics(system: string, user: string): Promise<TopicSpec[]>`
  - `systemPrompt(): string`
  - `topicsPrompt(gaps: Gap[], existing: string[]): string`
  - `writePrompt(spec: TopicSpec, channel: Channel): string`
  - `revisePrompt(spec, channel, prevMd, feedback): string`
  - `derivePrompt(spec, channel, sourceMd, sourceUrl?): string`
  - `type Gap` (Task 5에서 정의. 여기서는 `import type { Gap } from "./gaps"`)

- [ ] **Step 1: `claude.ts` 작성**

```ts
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { TopicSpecSchema, type TopicSpec } from "./types";

const client = new Anthropic(); // ANTHROPIC_API_KEY

export const OPUS = "claude-opus-5-5";
export const SONNET = "claude-sonnet-5-5";

type Source = { url: string; title: string };

// 웹 검색이 길어지면 pause_turn으로 멈춘다. 같은 대화를 다시 보내면 서버가 이어서 한다.
export async function generate(opts: { model: string; system: string; user: string; webSearch: boolean }) {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.user }];
  for (let i = 0; i < 6; i++) {
    const msg = await client.beta.messages
      .stream({
        model: opts.model,
        max_tokens: 64000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "high" },
        system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
        messages,
        ...(opts.webSearch ? { tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 8 }] } : {}),
      })
      .finalMessage();

    if (msg.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content });
      continue;
    }
    if (msg.stop_reason === "refusal") throw new Error(`refused: ${msg.stop_details?.category ?? "unknown"}`);
    if (msg.stop_reason === "max_tokens") throw new Error("max_tokens reached");

    const sources = new Map<string, Source>();
    let text = "";
    for (const b of msg.content) {
      if (b.type !== "text") continue;
      text += b.text;
      for (const c of b.citations ?? []) {
        if (c.type === "web_search_result_location") sources.set(c.url, { url: c.url, title: c.title ?? c.url });
      }
    }
    if (!text.trim()) throw new Error("empty response");
    return { text: text.trim(), sources: [...sources.values()] };
  }
  throw new Error("too many pause_turn continuations");
}

export async function proposeTopics(system: string, user: string): Promise<TopicSpec[]> {
  const res = await client.messages.parse({
    model: OPUS,
    max_tokens: 16000,
    output_config: { effort: "high", format: zodOutputFormat(z.object({ topics: z.array(TopicSpecSchema) })) },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: user }],
  });
  if (!res.parsed_output) throw new Error(`no parsed output (stop_reason: ${res.stop_reason})`);
  return res.parsed_output.topics;
}
```

설치된 SDK 타입이 위 코드와 다를 수 있다(`fallbacks`, `citations`의 유니언 타입, `parsed_output` 이름 등). 이름을 조사하지 말고 먼저 Step 4의 `npx tsc --noEmit`을 돌리고, 에러 메시지가 가리키는 대로 고친다.

- [ ] **Step 2: `prompts.ts` 작성**

```ts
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
  return [
    `아래 ${CHANNEL_LABEL[channel]} 초안을 수정 요청에 맞게 고친다. 요청과 관계없는 부분은 유지한다.`,
    "새 사실이 필요하면 웹 검색으로 확인한다. 가이드 규칙은 계속 지킨다.",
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
    channel === "linkedin" && s.market === "us_security" ? "영문으로 쓴다." : "",
    OUTPUT_RULE,
    spec(s),
    "<source>\n" + source + "\n</source>",
  ].filter(Boolean).join("\n");
}
```

- [ ] **Step 3: `gaps.ts`의 `Gap` 타입을 먼저 만든다**

`gaps.ts`는 Task 5에서 완성한다. 지금은 `prompts.ts`가 컴파일되도록 타입만 둔다.

```ts
export type Gap = {
  market: string; stage: string; topic: string;
  responses: number; mention_rate: number;
  top_domains: string[]; sample_queries: string[];
};
```

- [ ] **Step 4: 타입 검사**

Run: `cd dashboard && npx tsc --noEmit`
Expected: 에러 0. SDK 타입 에러가 나면 메시지가 가리키는 이름으로 고친다(Step 1 메모).

- [ ] **Step 5: 실제 호출 스모크 테스트 (약 $0.5)**

API 비용이 들므로 1회만 돌린다. `.env.local`에 `ANTHROPIC_API_KEY`를 둔다.

`scratchpad/smoke.ts`:
```ts
import { generate, OPUS } from "/Users/Jay/Desktop/GH/인포시즈/gh-x-infocz/dashboard/lib/blog/claude.ts";
const r = await generate({ model: OPUS, system: "간결하게 답한다.", user: "산업기술보호법의 국가핵심기술 정의를 웹 검색으로 확인해 3문장으로 요약하고 출처를 달아라.", webSearch: true });
console.log(r.text.slice(0, 400)); console.log(r.sources);
```

`server-only` import 때문에 바로 돌지 않는다. 다음 명령으로 돌린다.

```bash
cd dashboard && node --env-file=.env.local --conditions=react-server <scratchpad>/smoke.ts
```

그래도 막히면 `claude.ts`의 `import "server-only"`를 잠시 주석 처리하고 돌린 뒤 원복한다.

Expected:
- 한국어 요약이 출력된다.
- `sources` 배열에 law.go.kr 같은 URL이 1개 이상 있다.

- [ ] **Step 6: 커밋**

```bash
git add dashboard/lib/blog/claude.ts dashboard/lib/blog/prompts.ts dashboard/lib/blog/gaps.ts
git commit -m "Add Claude generation and prompt builders for blog pipeline"
```

---

### Task 5: 공백 질문군 집계와 DB 접근

**Files:**
- Modify: `dashboard/lib/blog/gaps.ts`
- Create: `dashboard/lib/blog/db.ts`

**Interfaces:**
- Consumes: `run` (`@/lib/db`, dash_ro, 캐시됨)
- Produces:
  - `findGaps(): Promise<Gap[]>`
  - `bsql` (`postgres.Sql`, blog_rw)

- [ ] **Step 1: `db.ts` 작성**

```ts
import "server-only";
import postgres from "postgres";

// blog_rw: blog 스키마 읽기·쓰기 전용. 트랜잭션 풀러라 prepare 끔. 캐시하지 않는다(상태가 계속 바뀜).
const g = globalThis as unknown as { _bsql?: postgres.Sql };
export const bsql = (g._bsql ??= postgres(process.env.BLOG_DATABASE_URL!, { prepare: false, max: 3, idle_timeout: 20, ssl: "require" }));
```

- [ ] **Step 2: `gaps.ts`에 `findGaps` 작성**

```ts
import "server-only";
import { run } from "@/lib/db";

export type Gap = {
  market: string; stage: string; topic: string;
  responses: number; mention_rate: number;
  top_domains: string[]; sample_queries: string[];
};

// 인용 페이지 주제별로: 응답이 많고 인포시즈 언급이 적은 질문군 상위 15개 + 대표 도메인·질의
const SQL = `
with seg as (
  select market, stage, topic, count(distinct response_id)::int as responses,
         (count(distinct response_id) filter (where mentioned))::float8 / count(distinct response_id) as mention_rate
  from dash.citation_fact
  where topic is not null and topic not in ('brand', 'other')
  group by 1, 2, 3 having count(distinct response_id) >= 50
  order by count(distinct response_id) * (1 - (count(distinct response_id) filter (where mentioned))::float8 / count(distinct response_id)) desc
  limit 15),
dom as (
  select market, stage, topic, domain, row_number() over (partition by market, stage, topic order by count(*) desc) rk
  from dash.citation_fact join seg using (market, stage, topic)
  where coalesce(brand_role, 'none') <> 'self' group by 1, 2, 3, 4),
qry as (
  select c.market, c.stage, c.topic, d.query_text,
         row_number() over (partition by c.market, c.stage, c.topic order by count(*) desc) rk
  from dash.citation_fact c join seg using (market, stage, topic) join dash.query_dim d using (query_id)
  group by 1, 2, 3, 4)
select s.*,
  (select array_agg(domain order by rk) from dom where (dom.market, dom.stage, dom.topic) = (s.market, s.stage, s.topic) and rk <= 5) as top_domains,
  (select array_agg(query_text order by rk) from qry where (qry.market, qry.stage, qry.topic) = (s.market, s.stage, s.topic) and rk <= 4) as sample_queries
from seg s order by s.responses * (1 - s.mention_rate) desc`;

export function findGaps() {
  return run<Gap>(SQL);
}
```

- [ ] **Step 3: SQL을 직접 돌려 결과 확인**

`dash.query_dim`에 `query_id`·`query_text` 열이 있는지 먼저 확인한다(`db/dashboard.sql` 95행). 열 이름이 다르면 SQL을 고친다.

```bash
cd /Users/Jay/Desktop/GH/인포시즈/gh-x-infocz
uv run -q --with "psycopg[binary]" --with python-dotenv python - <<'EOF'
import sys, re; sys.path.insert(0, "scripts")
from db import connect
sql = re.search(r"const SQL = `(.*?)`;", open("dashboard/lib/blog/gaps.ts").read(), re.S).group(1)
with connect() as c:
    c.execute("set statement_timeout = 0")
    rows = c.execute(sql).fetchall()
print(len(rows)); [print(r[:5], r[5][:3], r[6][:2]) for r in rows[:5]]
EOF
```

Expected:
- 15행 이하가 나온다.
- 상위에 국내 보안·데이터 보안 같은 언급률 낮은 질문군이 보인다.
- 도메인과 질의 배열이 비어 있지 않다.
- 2분을 넘기면 `seg`의 `having` 기준을 100으로 올린다.

- [ ] **Step 4: 타입 검사 후 커밋**

```bash
cd dashboard && npx tsc --noEmit
git add dashboard/lib/blog/db.ts dashboard/lib/blog/gaps.ts
git commit -m "Add GEO gap query and blog DB client"
```

---

### Task 6: 초안 실행기와 API

**Files:**
- Create: `dashboard/lib/blog/run.ts`
- Create: `dashboard/app/api/blog/topics/route.ts`
- Create: `dashboard/app/api/blog/topics/[id]/route.ts`
- Create: `dashboard/app/api/blog/drafts/[id]/route.ts`

**Interfaces:**
- Consumes: `bsql`, `findGaps`, `generate`, `proposeTopics`, `OPUS`, `SONNET`, 프롬프트 함수, `checkDraft`, `channelFor`
- Produces (HTTP):
  - `GET /api/blog/topics` → `Topic[]`. 각 항목에 `draft_count`, `latest_status`가 붙는다.
  - `POST /api/blog/topics` → `{ ids: number[] }`. 주제 생성은 동기로 처리한다(최대 약 2분).
  - `GET /api/blog/topics/:id` → `{ topic, drafts }`
  - `PATCH /api/blog/topics/:id` `{ action: "approve" | "reject" }` → `{ ok, draft_id? }`
  - `POST /api/blog/drafts/:id` `{ action: "revise", feedback }` | `{ action: "approve" }` | `{ action: "derive", channel: "naver" | "linkedin" }` | `{ action: "retry" }` → `{ ok, draft_id? }`

- [ ] **Step 1: `run.ts` 작성**

```ts
import "server-only";
import { after } from "next/server";
import { checkDraft } from "./check";
import { generate, OPUS, SONNET } from "./claude";
import { bsql } from "./db";
import { derivePrompt, revisePrompt, systemPrompt, writePrompt } from "./prompts";
import type { Channel, TopicSpec } from "./types";

type DraftRow = { id: number; topic_id: number; channel: Channel; parent_id: number | null; feedback: string | null };

// 초안 한 건을 생성한다. 부모가 없으면 원본 작성, 부모가 같은 채널이면 수정, 다른 채널이면 파생.
export async function runDraft(id: number) {
  const [d] = await bsql<DraftRow[]>`select id, topic_id, channel, parent_id, feedback from blog.drafts where id = ${id}`;
  const [t] = await bsql<{ spec: TopicSpec }[]>`select spec from blog.topics where id = ${d.topic_id}`;
  const parent = d.parent_id
    ? (await bsql<{ channel: Channel; body_md: string }[]>`select channel, body_md from blog.drafts where id = ${d.parent_id}`)[0]
    : null;
  try {
    const { model, user, webSearch } = !parent
      ? { model: OPUS, user: writePrompt(t.spec, d.channel), webSearch: true }
      : parent.channel === d.channel
        ? { model: OPUS, user: revisePrompt(t.spec, d.channel, parent.body_md, d.feedback ?? ""), webSearch: true }
        : { model: SONNET, user: derivePrompt(t.spec, d.channel, parent.body_md), webSearch: false };
    const out = await generate({ model, system: systemPrompt(), user, webSearch });
    const checks = checkDraft(out.text, d.channel);
    await bsql`update blog.drafts set body_md = ${out.text}, sources = ${bsql.json(out.sources)}, checks = ${bsql.json(checks)},
               status = 'ready', error = null, updated_at = now() where id = ${id}`;
    await bsql`update blog.topics set status = 'drafted', error = null, updated_at = now() where id = ${d.topic_id} and status in ('writing', 'failed')`;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("runDraft", id, msg);
    await bsql`update blog.drafts set status = 'failed', error = ${msg}, updated_at = now() where id = ${id}`;
    await bsql`update blog.topics set status = 'failed', error = ${msg}, updated_at = now() where id = ${d.topic_id} and status = 'writing'`;
  }
}

// 초안 행을 만들고 응답 뒤에 생성을 돌린다
export async function startDraft(topicId: number, channel: Channel, parentId: number | null, feedback: string | null) {
  const [row] = await bsql<{ id: number }[]>`
    insert into blog.drafts (topic_id, channel, version, parent_id, feedback)
    values (${topicId}, ${channel},
            (select coalesce(max(version), 0) + 1 from blog.drafts where topic_id = ${topicId} and channel = ${channel}),
            ${parentId}, ${feedback})
    returning id`;
  after(() => runDraft(row.id));
  return row.id;
}
```

- [ ] **Step 2: `app/api/blog/topics/route.ts` 작성**

```ts
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { proposeTopics } from "@/lib/blog/claude";
import { bsql } from "@/lib/blog/db";
import { findGaps } from "@/lib/blog/gaps";
import { systemPrompt, topicsPrompt } from "@/lib/blog/prompts";

export const maxDuration = 300;

export async function GET() {
  await connection();
  const rows = await bsql`
    select t.*, count(d.id)::int as draft_count,
           (array_agg(d.status order by d.created_at desc))[1] as latest_status
    from blog.topics t left join blog.drafts d on d.topic_id = t.id
    group by t.id order by t.created_at desc limit 200`;
  return NextResponse.json(rows);
}

export async function POST() {
  try {
    const [gaps, existing] = await Promise.all([
      findGaps(),
      bsql<{ title: string }[]>`select spec->>'title' as title from blog.topics where status <> 'rejected'`,
    ]);
    const topics = await proposeTopics(systemPrompt(), topicsPrompt(gaps, existing.map((r) => r.title)));
    const ids: number[] = [];
    for (const s of topics) {
      const [r] = await bsql<{ id: number }[]>`insert into blog.topics (spec) values (${bsql.json(s)}) returning id`;
      ids.push(r.id);
    }
    return NextResponse.json({ ids });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}
```

`connection`의 export 위치는 Task 2 Step 2에서 확인한 문서를 따른다. `bsql.json`의 인자 타입 에러가 나면 `s as never`로 넘긴다.

- [ ] **Step 3: `app/api/blog/topics/[id]/route.ts` 작성**

```ts
import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { bsql } from "@/lib/blog/db";
import { startDraft } from "@/lib/blog/run";
import { channelFor, type TopicSpec } from "@/lib/blog/types";

export const maxDuration = 800;

export async function GET(_: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const id = Number((await ctx.params).id);
  const [topic] = await bsql`select * from blog.topics where id = ${id}`;
  if (!topic) return NextResponse.json({ error: "not found" }, { status: 404 });
  const drafts = await bsql`select * from blog.drafts where topic_id = ${id} order by channel, version`;
  return NextResponse.json({ topic, drafts });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  const { action } = (await req.json()) as { action: "approve" | "reject" };
  if (action === "reject") {
    await bsql`update blog.topics set status = 'rejected', updated_at = now() where id = ${id} and status = 'proposed'`;
    return NextResponse.json({ ok: true });
  }
  if (action !== "approve") return NextResponse.json({ error: "bad action" }, { status: 400 });
  const [t] = await bsql<{ spec: TopicSpec }[]>`
    update blog.topics set status = 'writing', updated_at = now() where id = ${id} and status = 'proposed' returning spec`;
  if (!t) return NextResponse.json({ error: "not in proposed state" }, { status: 409 });
  const draftId = await startDraft(id, channelFor(t.spec.market), null, null);
  return NextResponse.json({ ok: true, draft_id: draftId });
}
```

- [ ] **Step 4: `app/api/blog/drafts/[id]/route.ts` 작성**

```ts
import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { bsql } from "@/lib/blog/db";
import { runDraft, startDraft } from "@/lib/blog/run";
import type { Channel } from "@/lib/blog/types";

export const maxDuration = 800;

type Body =
  | { action: "revise"; feedback: string }
  | { action: "approve" }
  | { action: "derive"; channel: "naver" | "linkedin" }
  | { action: "retry" };

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  const body = (await req.json()) as Body;
  const [d] = await bsql<{ topic_id: number; channel: Channel; status: string }[]>`
    select topic_id, channel, status from blog.drafts where id = ${id}`;
  if (!d) return NextResponse.json({ error: "not found" }, { status: 404 });

  switch (body.action) {
    case "approve":
      if (d.status !== "ready") return NextResponse.json({ error: "draft not ready" }, { status: 409 });
      await bsql`update blog.drafts set status = 'approved', updated_at = now() where id = ${id}`;
      return NextResponse.json({ ok: true });
    case "revise": {
      const fb = body.feedback?.trim();
      if (!fb) return NextResponse.json({ error: "feedback required" }, { status: 400 });
      if (!["ready", "approved"].includes(d.status)) return NextResponse.json({ error: "draft not ready" }, { status: 409 });
      return NextResponse.json({ ok: true, draft_id: await startDraft(d.topic_id, d.channel, id, fb) });
    }
    case "derive":
      if (!["naver", "linkedin"].includes(body.channel)) return NextResponse.json({ error: "bad channel" }, { status: 400 });
      if (d.status !== "approved" || !["blog_ko", "blog_en"].includes(d.channel))
        return NextResponse.json({ error: "derive needs an approved original" }, { status: 409 });
      return NextResponse.json({ ok: true, draft_id: await startDraft(d.topic_id, body.channel, id, null) });
    case "retry":
      if (d.status !== "failed") return NextResponse.json({ error: "only failed drafts" }, { status: 409 });
      await bsql`update blog.drafts set status = 'writing', error = null, updated_at = now() where id = ${id}`;
      await bsql`update blog.topics set status = 'writing', updated_at = now() where id = ${d.topic_id} and status = 'failed'`;
      after(() => runDraft(id));
      return NextResponse.json({ ok: true, draft_id: id });
    default:
      return NextResponse.json({ error: "bad action" }, { status: 400 });
  }
}
```

- [ ] **Step 5: 로컬에서 전체 흐름 확인 (약 $3)**

`.env.local`에 `DATABASE_URL`, `BLOG_DATABASE_URL`, `ANTHROPIC_API_KEY`를 두고 `npm run dev`를 띄운다. `DASHBOARD_PASSWORD`가 `.env.local`에 없으면 개발 모드에서는 인증을 건너뛴다.

```bash
curl -s -X POST localhost:3000/api/blog/topics | tee /dev/stderr     # {"ids":[...5개]} (1~2분)
curl -s localhost:3000/api/blog/topics | head -c 1500                 # spec.title이 질문형인지 눈으로 확인
ID=<첫 id>
curl -s -X PATCH localhost:3000/api/blog/topics/$ID -H 'content-type: application/json' -d '{"action":"approve"}'
# 5분 이내에 status가 ready가 될 때까지 30초마다 확인
curl -s localhost:3000/api/blog/topics/$ID | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['topic']['status'], [(x['id'],x['channel'],x['version'],x['status'],x['error']) for x in d['drafts']])"
```

Expected:
- 상태가 `drafted`가 되고, 초안 1건이 `ready`다.
- 초안의 `body_md`가 가이드 형식을 따른다(H1 질문형, 첫 문단 답, 표, 참고 자료).
- `sources`가 비어 있지 않다.
- `checks`에서 실패 항목을 확인한다. 실패 항목이 있으면 프롬프트 문구로 고칠지, 기준값이 지나치게 엄격한지 판단해 사용자에게 보고한다.

이어서 수정 요청과 파생을 확인한다.

```bash
DID=<draft id>
curl -s -X POST localhost:3000/api/blog/drafts/$DID -H 'content-type: application/json' -d '{"action":"revise","feedback":"도입 문단을 두 문장으로 줄여줘"}'
# v2 ready 확인 후
curl -s -X POST localhost:3000/api/blog/drafts/<v2 id> -H 'content-type: application/json' -d '{"action":"approve"}'
curl -s -X POST localhost:3000/api/blog/drafts/<v2 id> -H 'content-type: application/json' -d '{"action":"derive","channel":"linkedin"}'
```

Expected:
- v2는 도입 문단만 줄고 나머지는 유지된다.
- linkedin 초안은 소제목이 없고 900~1,500자이며, `[원본 링크]` 자리가 있다.

- [ ] **Step 6: 타입 검사·빌드 후 커밋**

```bash
cd dashboard && npx tsc --noEmit && npm run build
git add dashboard/lib/blog/run.ts dashboard/app/api/blog
git commit -m "Add blog topic and draft API with background generation"
```

---

### Task 7: 블로그 화면

**Files:**
- Create: `dashboard/app/blog/page.tsx`
- Create: `dashboard/app/blog/[id]/page.tsx`
- Create: `dashboard/components/Blog.tsx`
- Create: `dashboard/components/BlogTopic.tsx`

**Interfaces:**
- Consumes: Task 6의 HTTP API, `renderMd`, `verifyCount`, `CHANNEL_LABEL`, `TopicSpec`, `Check`

- [ ] **Step 1: 페이지 셸 작성**

`app/blog/page.tsx`:
```tsx
import { Suspense } from "react";
import { Blog } from "@/components/Blog";

export const metadata = { title: "블로그 | 인포시즈 GEO" };

export default function Page() {
  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-24 pt-8 md:px-8">
      <Suspense><Blog /></Suspense>
    </main>
  );
}
```

`app/blog/[id]/page.tsx`:
```tsx
import { Suspense } from "react";
import { BlogTopic } from "@/components/BlogTopic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-24 pt-8 md:px-8">
      <Suspense><BlogTopic id={id} /></Suspense>
    </main>
  );
}
```

`cacheComponents`에서 `params`를 await하는 동적 페이지가 빌드 에러를 내면, Task 2 Step 2에서 찾은 문서대로 `params` 접근을 `Suspense` 안쪽 컴포넌트로 옮긴다.

- [ ] **Step 2: `components/Blog.tsx` 작성**

```tsx
"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { TopicSpec } from "@/lib/blog/types";

type Topic = { id: number; status: string; spec: TopicSpec; error: string | null; created_at: string; draft_count: number; latest_status: string | null };

const STATUS: Record<string, string> = {
  proposed: "제안됨", approved: "승인됨", rejected: "거절됨", writing: "작성 중", drafted: "초안 있음", failed: "실패",
};
const TYPE: Record<string, string> = { explainer: "해설", comparison: "비교", case: "사례", guide: "가이드" };
const STAGE: Record<string, string> = { problem: "문제 인지", tech_name: "기술명 인지", tech_detail: "기술 상세", vendor: "업체 탐색" };
const MARKET: Record<string, string> = { kr_ax: "국내 AX", kr_security: "국내 보안", us_security: "미국 보안" };

export function Blog() {
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState(false);

  const load = useCallback(() => fetch("/api/blog/topics").then((r) => r.json()).then(setTopics), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!topics?.some((t) => t.status === "writing")) return;
    const h = setInterval(load, 5000);
    return () => clearInterval(h);
  }, [topics, load]);

  async function generate() {
    setBusy(true); setErr(null);
    const r = await fetch("/api/blog/topics", { method: "POST" });
    if (!r.ok) setErr((await r.json()).error ?? "주제 생성 실패");
    setBusy(false); load();
  }
  async function act(id: number, action: "approve" | "reject") {
    const r = await fetch(`/api/blog/topics/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
    if (!r.ok) setErr((await r.json()).error ?? "요청 실패");
    load();
  }

  const visible = topics?.filter((t) => showRejected || t.status !== "rejected") ?? [];
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">블로그</h1>
          <p className="mt-1 text-[14px] text-ink-2">GEO 공백에서 주제를 제안받고, 승인한 주제의 초안을 받습니다. <Link href="/blog/guide" className="text-accent underline underline-offset-2">작성 가이드</Link></p>
        </div>
        <button onClick={generate} disabled={busy} className="rounded-lg bg-accent px-4 py-2 text-[14px] font-medium text-white disabled:opacity-50">
          {busy ? "주제 찾는 중… (1~2분)" : "주제 5개 제안받기"}
        </button>
      </div>
      {err && <p role="alert" className="mt-4 text-[14px] text-red-600">{err}</p>}
      <label className="mt-6 flex items-center gap-2 text-[13px] text-ink-2">
        <input type="checkbox" checked={showRejected} onChange={(e) => setShowRejected(e.target.checked)} /> 거절한 주제도 보기
      </label>
      {topics === null ? <p className="mt-8 text-ink-2">불러오는 중…</p> : visible.length === 0 ? (
        <p className="mt-8 text-ink-2">아직 주제가 없습니다. 위 버튼으로 제안받으세요.</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {visible.map((t) => (
            <li key={t.id} className="rounded-2xl border border-line bg-surface p-5">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-2">
                <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent">{STATUS[t.status] ?? t.status}</span>
                <span>{MARKET[t.spec.market]}</span>·<span>{STAGE[t.spec.stage]}</span>·<span>{TYPE[t.spec.type]}</span>
              </div>
              <Link href={`/blog/${t.id}`} className="mt-2 block text-[17px] font-semibold tracking-tight hover:underline">{t.spec.title}</Link>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-2">{t.spec.rationale}</p>
              {t.error && <p className="mt-2 text-[13px] text-red-600">{t.error}</p>}
              {t.status === "proposed" && (
                <div className="mt-4 flex gap-2">
                  <button onClick={() => act(t.id, "approve")} className="rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-white">승인하고 초안 쓰기</button>
                  <button onClick={() => act(t.id, "reject")} className="rounded-lg px-3 py-1.5 text-[13px] text-ink-2 ring-1 ring-line hover:text-ink">거절</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 3: `components/BlogTopic.tsx` 작성**

```tsx
"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Check } from "@/lib/blog/check";
import { verifyCount } from "@/lib/blog/check";
import { renderMd } from "@/lib/blog/md";
import { CHANNEL_LABEL, type Channel, type TopicSpec } from "@/lib/blog/types";

type Draft = {
  id: number; channel: Channel; version: number; parent_id: number | null; body_md: string | null;
  sources: { url: string; title: string }[]; feedback: string | null; checks: Check[];
  status: "writing" | "ready" | "approved" | "failed"; error: string | null; created_at: string;
};
type Data = { topic: { id: number; status: string; spec: TopicSpec; error: string | null }; drafts: Draft[] };
const ORDER: Channel[] = ["blog_ko", "blog_en", "naver", "linkedin"];
const DSTATUS = { writing: "작성 중", ready: "검토 대기", approved: "승인됨", failed: "실패" };

export function BlogTopic({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [draftId, setDraftId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => fetch(`/api/blog/topics/${id}`).then((r) => r.json()).then(setData), [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!data?.drafts.some((d) => d.status === "writing")) return;
    const h = setInterval(load, 5000);
    return () => clearInterval(h);
  }, [data, load]);

  const channels = useMemo(() => ORDER.filter((c) => data?.drafts.some((d) => d.channel === c)), [data]);
  const ch = channel ?? channels[0] ?? null;
  const versions = data?.drafts.filter((d) => d.channel === ch) ?? [];
  const draft = versions.find((d) => d.id === draftId) ?? versions[versions.length - 1] ?? null;

  async function post(action: object, target = draft?.id) {
    setErr(null);
    const r = await fetch(`/api/blog/drafts/${target}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(action) });
    const j = await r.json();
    if (!r.ok) setErr(j.error ?? "요청 실패");
    else if (j.draft_id) setDraftId(j.draft_id);
    await load();
    return r.ok;
  }

  if (!data) return <p className="text-ink-2">불러오는 중…</p>;
  const s = data.topic.spec;
  const isOriginal = draft && (draft.channel === "blog_ko" || draft.channel === "blog_en");
  const derived = (c: Channel) => data.drafts.some((d) => d.channel === c);

  return (
    <div>
      <Link href="/blog" className="text-[13px] text-ink-2 hover:text-ink">← 블로그</Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{s.title}</h1>
      <p className="mt-2 max-w-[72ch] text-[14px] leading-relaxed text-ink-2">{s.rationale}</p>
      <details className="mt-3 text-[13px] text-ink-2">
        <summary className="cursor-pointer">주제 상세 (질의, 개요, 필요한 팩트)</summary>
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          <div><b className="text-ink">근거 질의</b><ul className="mt-1 list-disc pl-4">{s.queries.map((q) => <li key={q}>{q}</li>)}</ul></div>
          <div><b className="text-ink">개요</b><ol className="mt-1 list-decimal pl-4">{s.outline.map((q) => <li key={q}>{q}</li>)}</ol></div>
          <div><b className="text-ink">필요한 팩트</b><ul className="mt-1 list-disc pl-4">{s.facts_needed.map((q) => <li key={q}>{q}</li>)}</ul></div>
        </div>
      </details>
      {err && <p role="alert" className="mt-4 text-[14px] text-red-600">{err}</p>}

      {data.drafts.length === 0 ? (
        <p className="mt-8 text-ink-2">초안이 없습니다. 목록에서 주제를 승인하면 작성이 시작됩니다.</p>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
          <section className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {channels.map((c) => (
                <button key={c} onClick={() => { setChannel(c); setDraftId(null); }}
                  className={`rounded-lg px-3 py-1.5 text-[13px] ${c === ch ? "bg-surface font-medium text-ink ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}>
                  {CHANNEL_LABEL[c]}
                </button>
              ))}
              <select value={draft?.id ?? ""} onChange={(e) => setDraftId(Number(e.target.value))} className="ml-auto rounded-lg border border-line bg-surface px-2 py-1 text-[13px]" aria-label="버전">
                {versions.map((v) => <option key={v.id} value={v.id}>v{v.version} · {DSTATUS[v.status]}</option>)}
              </select>
            </div>
            {draft?.feedback && <p className="mt-3 rounded-lg bg-surface px-3 py-2 text-[13px] text-ink-2">이 버전의 수정 요청: {draft.feedback}</p>}
            <div className="mt-4 rounded-2xl border border-line bg-surface p-5 md:p-8">
              {draft?.status === "writing" && <p className="text-ink-2">작성 중입니다. 웹 검색을 포함해 2~5분 걸립니다.</p>}
              {draft?.status === "failed" && (
                <div><p className="text-red-600">실패: {draft.error}</p>
                  <button onClick={() => post({ action: "retry" })} className="mt-3 rounded-lg px-3 py-1.5 text-[13px] ring-1 ring-line">다시 시도</button></div>
              )}
              {draft?.body_md && draft.status !== "writing" && <article className="prose-blog" dangerouslySetInnerHTML={{ __html: renderMd(draft.body_md) }} />}
            </div>
          </section>

          {draft && (draft.status === "ready" || draft.status === "approved") && (
            <aside className="space-y-5 text-[13px]">
              <div className="flex flex-wrap gap-2">
                <button onClick={async () => { await navigator.clipboard.writeText(draft.body_md ?? ""); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                  className="rounded-lg px-3 py-1.5 ring-1 ring-line">{copied ? "복사됨" : "마크다운 복사"}</button>
                {draft.status === "ready" && <button onClick={() => post({ action: "approve" })} className="rounded-lg bg-accent px-3 py-1.5 font-medium text-white">이 버전 승인</button>}
              </div>
              {isOriginal && draft.status === "approved" && (
                <div className="flex flex-wrap gap-2">
                  {(["naver", "linkedin"] as const).map((c) => (
                    <button key={c} disabled={derived(c)} onClick={() => post({ action: "derive", channel: c })}
                      className="rounded-lg px-3 py-1.5 ring-1 ring-line disabled:opacity-40">{CHANNEL_LABEL[c]} 변형 만들기</button>
                  ))}
                </div>
              )}
              <div>
                <h2 className="font-semibold text-ink">점검</h2>
                <ul className="mt-2 space-y-1">
                  {draft.checks.map((c) => (
                    <li key={c.key} className={c.ok ? "text-ink-2" : "text-red-600"}>{c.ok ? "✓" : "✕"} {c.label} {c.detail && <span className="text-ink-2">· {c.detail}</span>}</li>
                  ))}
                  <li className={verifyCount(draft.body_md ?? "") ? "text-amber-600" : "text-ink-2"}>확인 필요 표시 {verifyCount(draft.body_md ?? "")}곳</li>
                </ul>
              </div>
              <form onSubmit={async (e) => { e.preventDefault(); if (await post({ action: "revise", feedback })) setFeedback(""); }}>
                <label htmlFor="fb" className="font-semibold text-ink">수정 요청</label>
                <textarea id="fb" value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={5}
                  placeholder="예: 도입 문단을 줄이고, 비교 표에 도입 기간 행을 추가해줘"
                  className="mt-2 w-full rounded-lg border border-line bg-surface p-2" />
                <button disabled={!feedback.trim()} className="mt-2 rounded-lg px-3 py-1.5 ring-1 ring-line disabled:opacity-40">새 버전 만들기</button>
              </form>
              {draft.sources.length > 0 && (
                <div><h2 className="font-semibold text-ink">웹 검색 출처</h2>
                  <ul className="mt-2 space-y-1">{draft.sources.map((x) => <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer" className="break-all text-accent underline">{x.title}</a></li>)}</ul></div>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
```

`renderMd`(marked)와 `verifyCount`는 클라이언트에서도 돈다. `check.ts`는 `import type`만 쓰므로 클라이언트 번들에 zod가 들어가지 않는다.

- [ ] **Step 3b: 색 토큰 확인**

`text-red-600`, `text-amber-600`, `bg-accent-soft`가 프로젝트 토큰과 어울리는지 `globals.css`를 보고 맞춘다. 다크 모드에서 대비가 낮으면 토큰으로 바꾼다.

- [ ] **Step 4: 화면 확인**

`npm run dev`를 띄우고 다음을 확인한다.
1. `/blog`: Task 6에서 만든 주제가 보인다. 승인과 거절이 동작한다.
2. 승인한 주제의 `/blog/[id]`:
   - 작성 중일 때 5초마다 새로 고쳐진다.
   - 완료되면 본문이 렌더된다.
   - 점검 목록, 출처, 버전 선택, 수정 요청, 승인, 파생 버튼이 동작한다.
   - "마크다운 복사"가 동작한다.
3. 폭 375px에서 가로 스크롤이 생기지 않는다.

- [ ] **Step 5: 빌드 후 커밋**

```bash
cd dashboard && npx tsc --noEmit && npm run build && node --test lib/blog/check.test.ts
git add dashboard/app/blog dashboard/components/Blog.tsx dashboard/components/BlogTopic.tsx
git commit -m "Add blog topic queue and draft review screens"
```

---

### Task 8: Vercel 배포와 실제 환경 확인

**Files:** 없음 (설정·배포)

- [ ] **Step 1: 함수 최대 실행 시간 확인**

`vercel project ls`나 Vercel MCP `get_project`로 플랜을 확인한다. Hobby 플랜이라 800초를 쓸 수 없으면 두 라우트의 `maxDuration`을 300으로 낮추고, 사용자에게 "웹 검색이 길면 실패할 수 있다"고 알린다.

- [ ] **Step 2: 환경변수 등록 (사용자 확인 후)**

값은 루트 `.env`에서 가져온다. 명령에 값을 직접 쓰지 않고 표준 입력으로 넘긴다.

```bash
cd dashboard
python3 -c "
from dotenv import dotenv_values; from urllib.parse import urlparse
e = dotenv_values('../.env'); ref = urlparse(e['connection_string']).hostname.split('.')[1]
print(f\"postgres://blog_rw.{ref}:{e['blog_rw_password']}@aws-0-ap-southeast-2.pooler.supabase.com:6543/postgres\", end='')" | vercel env add BLOG_DATABASE_URL production
python3 -c "from dotenv import dotenv_values; print(dotenv_values('../.env')['ANTHROPIC_API_KEY'], end='')" | vercel env add ANTHROPIC_API_KEY production
```

- [ ] **Step 3: 배포 (사용자 확인 후)**

기존 배포 방식(`dashboard/README.md`)을 따른다. 프로덕션 배포는 사용자에게 먼저 확인한다.

- [ ] **Step 4: 프로덕션 확인**

`https://infocz-geo.vercel.app/blog`에서 다음을 확인한다.
1. 주제 제안
2. 1건 승인 → 초안 `ready`
3. 수정 요청 → v2
4. 승인 → LinkedIn 파생

실패하면 Vercel MCP `get_runtime_logs`로 `runDraft` 에러를 확인한다.

- [ ] **Step 5: 메모리 갱신**

`memory/geo-dashboard.md`에 다음을 추가한다.
- `/blog` 파이프라인 존재
- `blog_rw` 역할
- `BLOG_DATABASE_URL`, `ANTHROPIC_API_KEY` 환경변수
- 가이드·팩트 시트 위치

---

### Task 9: Vercel Hobby(300초)에 맞춘 단계별 생성

배경: 프로젝트가 Hobby 플랜이라 함수 최대 실행 시간이 300초다. 원본 한 편 생성이 로컬에서 약 10분 걸렸다. 사용자 결정에 따라 원본 작성을 **조사 → 집필** 두 단계로 나누고, 단계마다 별도 함수 호출로 실행한다. 단계 사이는 서버가 내부 엔드포인트를 호출해 잇는다(브라우저를 닫아도 진행).

**Files:**
- Modify: `db/blog.sql` (컬럼 추가, 멱등)
- Modify: `dashboard/lib/blog/claude.ts` (예산·검색 횟수·effort 인자, proposeTopics 타임아웃)
- Modify: `dashboard/lib/blog/prompts.ts` (researchPrompt 추가, writePrompt·revisePrompt에 notes)
- Modify: `dashboard/lib/blog/run.ts` (한 번에 한 단계, chain)
- Create: `dashboard/lib/blog/internal.ts` (내부 호출 비밀값 검사·호출, server-only 아님 → proxy에서 사용)
- Create: `dashboard/app/api/blog/internal/step/route.ts`
- Modify: `dashboard/proxy.ts` (내부 경로 예외)
- Modify: 모든 blog API route의 `maxDuration` → 300, retry stale 기준 15분 → 6분
- Modify: `dashboard/components/BlogTopic.tsx` (단계 표시, 조사 메모 보기, stale 기준 6분)
- Modify: `dashboard/README.md` (`BLOG_INTERNAL_SECRET`)
- Test: `dashboard/lib/blog/internal.test.ts`

**Interfaces:**
- DB: `blog.drafts.notes text` (조사 메모, null이면 아직 조사 전). `alter table blog.drafts add column if not exists notes text;`
- `generate(opts: { model; system; user; webSearch: boolean; maxUses?: number; effort?: "low"|"medium"|"high"; budgetMs?: number })` — 기본 `maxUses 6`, `effort "high"`, `budgetMs 270_000`.
- `researchPrompt(spec, channel): string` — 웹 검색으로 사실을 조사해 **조사 메모만** 출력. 형식: 항목별 불릿, 각 사실 끝에 출처 URL. 정의·통계·규제 조문·경쟁 제품 사실·업계 사례. 인포시즈 관련 사실은 팩트 시트 것만 적고 출처를 팩트 시트로 표시. 본문은 쓰지 않는다. 4,000자 이내.
- `writePrompt(spec, channel, notes)` — 웹 검색 없이 조사 메모·팩트 시트에 있는 사실만 쓴다. 참고 자료는 메모의 URL을 쓴다.
- `revisePrompt(spec, channel, prev, feedback, notes | null)` — 원본 채널 수정은 웹 검색 없이 notes 기반.
- `runDraft(id, origin)` — 한 번 호출에 한 단계만:
  - 부모 없음 + `notes` null → 조사(OPUS, webSearch, maxUses 6, effort "medium") → `notes`, `sources` 저장(상태는 'writing' 유지, updated_at 갱신) → `chainStep(id, origin)`.
  - 부모 없음 + `notes` 있음 → 집필(OPUS, webSearch false) → body/checks/sources(메모 출처 ∪ 본문 URL), status 'ready'.
  - 같은 채널 원본(blog_ko/blog_en) 수정 → 부모 `notes`를 이 초안 `notes`에 복사, 집필 한 번(OPUS, 검색 없음).
  - 파생·파생 수정 → 지금처럼 SONNET 한 번.
  - 실패 처리·문구는 지금과 같게. 시간 초과 문구의 "700초"는 "270초"로.
- `queueDraft(id, origin)` — `after(() => runDraft(id, origin))`. 모든 호출부는 `req.nextUrl.origin`을 넘긴다.
- `lib/blog/internal.ts`:
  - `isInternalPath(pathname)`: `/api/blog/internal/`로 시작하면 true.
  - `internalAuthorized(headerValue, secret)`: secret이 비어 있으면 false, 길이 비교 후 상수 시간 비교.
  - `chainStep(id, origin)`: `fetch(origin + "/api/blog/internal/step", { method: "POST", headers: { "x-blog-internal": secret, "content-type": "application/json" }, body: JSON.stringify({ id }) })`. 2xx가 아니면 throw → runDraft catch가 실패로 기록(재시도 시 notes가 있어 집필부터 이어감).
- `POST /api/blog/internal/step` (maxDuration 300): body `{ id }` 검증 → 해당 초안이 `status='writing'`이고 `notes`가 있을 때만 `queueDraft(id, origin)` 후 202, 아니면 409.
- `proxy.ts`: `isInternalPath`이면 Basic 인증·CSRF 대신 `internalAuthorized(req.headers.get("x-blog-internal"), process.env.BLOG_INTERNAL_SECRET)`만 검사(실패 401). 그 외 경로는 지금 그대로.
- `proposeTopics`: `AbortSignal.timeout(270_000)`.
- retry: stale 'writing' 기준 6분(300초 함수가 죽고도 남는 시간). UI도 같은 기준.
- UI: status 'writing'이고 원본 채널일 때 `notes`가 없으면 "조사 중 (웹 검색, 최대 4~5분)", 있으면 "집필 중 (2~4분)". 초안 아래 `<details>`로 "조사 메모"를 `renderMd`로 보여준다.

**Steps:**
- [ ] `db/blog.sql`에 `notes` 컬럼 추가 → `uv run -q --with "psycopg[binary]" --with python-dotenv python scripts/setup_db.py` 적용(루트에서, 약 2분).
- [ ] `BLOG_INTERNAL_SECRET`(32바이트 랜덤)을 루트 `.env`와 `dashboard/.env.local`에 추가(출력하지 않음).
- [ ] `internal.test.ts` 먼저(RED): isInternalPath, internalAuthorized(빈 secret 거부, 다른 값 거부, 같은 값 허용) → 구현(GREEN).
- [ ] claude.ts, prompts.ts, run.ts, routes, proxy.ts, BlogTopic.tsx, README 수정.
- [ ] `npx tsc --noEmit`, `npm run build`, `node --test lib/blog/*.test.ts`.
- [ ] 로컬 전체 흐름(유료, 약 $2): `npx next dev -p 3917`, 기존 'proposed' 주제 하나 승인(없으면 주제 생성 1회) → 조사 단계 완료 시 notes 저장 확인 → 내부 호출로 집필 단계 자동 시작 확인 → ready. **각 단계 소요 시간을 서버 로그로 재서 둘 다 270초 미만인지** 기록. 그다음 수정 요청 1회(검색 없음, 단계 1개) 소요 시간 기록. 외부(크로스사이트·비밀값 없음) POST `/api/blog/internal/step` → 401 확인. 시작한 dev 서버만 PID로 종료.
- [ ] 단계 하나라도 270초에 가까우면(240초 초과) 조사 maxUses·effort를 낮추는 쪽으로 조정하고 사용자 보고 사항에 적는다.
- [ ] 커밋(바뀐 파일만).
