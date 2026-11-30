# Blog guide v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** Fix the broken guide rendering, make the guide human-editable, link each guide item to the stats behind it (chart on click), show which guide items each draft paragraph follows, and make drafts pass their own checks.

**Architecture:** The guide moves from a bundled file into `blog.guides` (versioned rows; the file is the seed and fallback). A parser numbers every guide item (`1-1`, `5.1-3`, ...). Items carry optional evidence links in Explorer URL format, rendered as a button that opens the existing pivot chart. The draft pipeline gains two chained steps after generation: `fix` (one automatic revision when checks fail) and `trace` (Sonnet maps each draft block to guide item ids). Checks are recomputed from `body_md` at render time instead of trusting the stored ones.

**Tech Stack:** Next.js 16.4.6 (cacheComponents; read `dashboard/AGENTS.md`, docs in `node_modules/next/dist/docs`), postgres.js, marked, Anthropic TS SDK (`messages.parse` + `zodOutputFormat`, see `lib/blog/claude.ts`), Supabase Postgres, node:test (`npm test` in dashboard).

## Global Constraints

- Work in `/Users/Jay/dev/gh-x-infocz` on branch `feat/blog`. Use `git --no-pager ... </dev/null` (pager hangs). Never print secrets from `.env` / `dashboard/.env.local`.
- UI copy is natural Korean, concise, no emoji, no hype words. Follow existing component styles (Tailwind tokens like `text-ink-2`, `border-line`, `text-accent`).
- All markdown → HTML goes through `lib/blog/md.ts` (raw HTML escaped, href allowlist). Never add another `dangerouslySetInnerHTML` source.
- Mutating API routes keep the existing CSRF guard (`lib/blog/csrf.ts`) and `application/json` content-type check, like `app/api/blog/drafts/[id]/route.ts`.
- Vercel Hobby: each function step ≤ 270s generation budget, `maxDuration = 300`. A step that can't fit chains via `chainStep` (`lib/blog/internal.ts`).
- DB writes from the app use `bsql` (role `blog_rw`: select/insert/update on `blog` schema only). Schema changes go in `db/blog.sql` (idempotent: `create ... if not exists`, `alter ... add column if not exists`, grants).
- Models: `OPUS` for writing/revising originals, `SONNET` for derived drafts, tracing. Existing helpers only (`generate`, `messages.parse` pattern in `claude.ts`).
- Ponytail: shortest working diff, no speculative abstractions, one small test file per non-trivial pure function.

---

### Task 1: Rendering and check fixes

**Files:** `dashboard/lib/blog/md.ts`, `md.test.ts`, `check.ts`, `check.test.ts`, `components/BlogTopic.tsx`

1. Strikethrough bug: GFM in marked turns single tildes in ranges like `21~34%` ... `1,500~2,500자` into `<del>`. Only `~~double~~` may be strikethrough. Fix in the `Marked` renderer: a `del` token whose `raw` does not start with `~~` renders as literal `~` + inline content + `~`. Test: `renderMd("21~34% 와 1,500~2,500자")` contains no `<del>` and contains both `~`; `~~x~~` still yields `<del>`.
2. Stale checks: `BlogTopic.tsx` shows `draft.checks` stored at generation time (drafts 1 and 2 in DB show false `title`/`answer_first` failures from before the frontmatter fix). Recompute on the server when loading drafts for the page (`checkDraft(body_md, channel)`) and ignore the stored value for display. Find where the page loads drafts (`app/blog/[id]/page.tsx`).
3. English answer-first: for `blog_en`, the first paragraph limit is 120 words (Korean channels keep 600 chars). Draft 7 (`blog_en`) currently fails because its first paragraph is >600 chars of English. Add a test.

### Task 2: Editable guide

**Files:** `db/blog.sql`, new `dashboard/lib/blog/guide.ts`, `prompts.ts`, `run.ts`, `claude.ts` (topics call site), new `app/api/blog/guide/route.ts`, `app/blog/guide/page.tsx`, new `components/GuideEditor.tsx`, `next.config.ts` if tracing includes change.

- Table `blog.guides (id bigserial pk, body_md text not null, note text, created_at timestamptz default now())`, grant select, insert to `blog_rw`, plus usage on its sequence.
- `lib/blog/guide.ts`: `getGuide(): Promise<{ id: number | null; body_md: string; created_at: string | null }>`: latest row, or the bundled `lib/blog/guide.md` with `id: null` when the table is empty. `saveGuide(body_md, note)`: insert, return the new row. No caching layer (one small query per generation/page view is fine); the guide page must render dynamic data under cacheComponents (use `connection()` or Suspense per Next 16 docs).
- `systemPrompt()` becomes async and uses `getGuide()`; update all callers (`run.ts`, topic proposal). The facts sheet stays file-based.
- `PUT /api/blog/guide` `{ body_md, note? }`: CSRF + content-type guard, `body_md` 1–60,000 chars, `note` ≤ 200 chars. Returns the new row id.
- `/blog/guide` page: shows the guide (rendered), the last-edited time and note, and an "수정" button switching to a textarea editor (monospace, full width, tall) with a note field and "저장"/"취소". After saving, `router.refresh()`. Editing is available to anyone past the dashboard basic auth.

### Task 3: Numbered guide items and evidence charts

**Files:** new `dashboard/lib/blog/guide-items.ts` + test, `md.ts`, `app/blog/guide/page.tsx`, new client component `components/GuideEvidence.tsx`, `lib/axes.ts`, `lib/db.ts`, `lib/blog/guide.md`, `prompts.ts`.

- Item ids: walk the marked token list of the guide. Track the nearest heading whose text starts with a section number (`## 1. ...` → `1`, `### 5.1 ...` → `5.1`). Each top-level list item and each table body row under it gets id `<section>-<k>` (k counts from 1 within that heading). Items under unnumbered headings get no id. Export `guideItems(md): { id: string; text: string }[]` (text = plain text of the item, ≤ 200 chars) and use the same numbering in rendering.
- Rendering (guide page only, through `md.ts`, e.g. an option on `renderMd` or a sibling export): each numbered item gets `id="g-<id>"` and a small visible badge with the id (`1-3`).
- Prompt: the guide sent to the model has each numbered item prefixed with `[<id>] ` so the model and the tracer can refer to items. Add `numberedGuide(md): string` and use it in `systemPrompt()`.
- Evidence links: inside an item, a markdown link whose text is `근거` and whose href starts with `/?` (an Explorer URL, e.g. `/?m=mention&x=format&f=...`) renders as a button, not a link. Clicking it opens an inline panel under the item that fetches `/api/pivot?<same query>` and draws the existing `Chart` component (read-only: `onPick` no-op), with the metric/axis title and a "탐색에서 열기" link to the full Explorer view. Several `근거` links per item are allowed. The client component must not receive raw HTML from anywhere except `renderMd` output.
- Add metric `top3` to `METRICS` (`label: "상위 3위 인용 비율"`, `group: "출처 분석"`, `unit: "%"`, `grain: "c"`, hint "출처 링크 가운데 답변의 1~3번째 출처로 걸린 비율") with `metricExpr` case `avg((position <= 3)::int)::float8` (citation grain only). Check how the Explorer metric picker groups metrics and make sure the new one shows sensibly.
- Author evidence links into `lib/blog/guide.md` for every item whose claim comes from GEO data: section 1 (all six), section 2 table rows, 6.2/6.3/6.4 intro claims, section 7 table rows. For each, build the view that shows the claim (e.g. 1-1: `m=top3&x=passage_type`; 1-5: `m=mention&x=format`; 1-6: `m=share&x=lang_match`). Verify each link returns data by calling the pivot SQL locally (dash_ro `DATABASE_URL` in `dashboard/.env.local`) or by running the dev server; if a number in the guide text no longer matches the chart, keep the text and list the mismatch in the report. Do not change wording otherwise.

### Task 4: Pipeline fix + trace steps, UI

**Files:** `db/blog.sql`, `lib/blog/run.ts`, `lib/blog/prompts.ts`, `lib/blog/claude.ts`, `app/api/blog/internal/step/route.ts`, `app/api/blog/drafts/[id]/route.ts`, `components/BlogTopic.tsx`, `app/blog/[id]/page.tsx`, tests for any new pure helper.

- Columns: `blog.drafts.trace jsonb`, `blog.drafts.fixed boolean not null default false`.
- `runDraft` state machine (status stays `writing` until the last step; each step is one function call, chained with `chainStep`):
  1. original without notes → research (unchanged) → chain
  2. `body_md` null → write / revise / revise-derived / derive (unchanged prompts) → save `body_md`, `sources`, `checks` → chain
  3. `body_md` set, `fixed = false`, `checkDraft` has failures → one automatic revision: `revisePrompt` with feedback generated from the failed checks (label + detail + the guide rule, Korean), same model choice as step 2 for that draft kind → save body, checks, `fixed = true` → chain
  4. otherwise → trace → save `trace`, set `status = 'ready'`, topic `drafted`. If tracing throws, still finish as `ready` with `trace = null` and log the error.
- Keep the existing guarantees: atomic `status = 'writing'` guarded writes, failure recording, retry resumes from the step where it stopped. The internal step route's claim condition becomes `status = 'writing'` (it is only reachable with the internal secret).
- Trace: split the body (frontmatter removed) into top-level marked tokens excluding `space` (export `draftBlocks(md): string[]` and use the same function in the UI). Sonnet `messages.parse` with a zod schema `{ blocks: { i: number; ids: string[]; why: string }[] }`, input = numbered guide + indexed blocks. Validate ids against `guideItems(currentGuide)`, drop unknown ones, and store `{ guide_id, items: {id,text}[] (only the cited ones), blocks: [...] }` so the view still works after the guide changes.
- Draft route actions: `fix` (ready/approved draft with failing checks → new revision draft via `startDraft` with generated feedback, like `revise`) and `trace` (ready/approved draft → recompute trace in `after()` without changing status; 409 if already writing).
- UI (`BlogTopic.tsx`): a toggle "가이드 반영 보기". When on, the draft renders block by block (`draftBlocks` + `renderMd` per block) with the cited guide ids as badges in a right column (stack under the block on mobile). Each badge links to `/blog/guide#g-<id>` with the item text as `title`, and the `why` is shown on hover/tap. Drafts without trace show a "가이드 반영 분석" button (action `trace`). The checks list shows a "점검 항목 고치기" button when any check fails (action `fix`).
