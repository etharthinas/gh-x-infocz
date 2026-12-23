# DECISIONS

Numbers and decisions for the Infocz GEO project. Claude keeps this file.

## Daily panel (매일 측정)

- Panel: 150 seed queries from 1,601 active seed queries, asked to Claude (claude.ai web, Opus 5.5, incognito) once a day around 09:05 KST. Batch `panel-YYYY-MM-DD`. Picked by `scripts/panel/select_panel.py` (branch feat/daily-upload-ghsnu): market × stage × hit/none strata, Neyman allocation (min 3 per stratum), one query per template, best of 3,000 draws on odd runs, checked on even runs.
- Strata weights: hit strata weight ~1, none strata weight ~16. A plain panel average is not the full-set rate; use the weighted estimate.
- As of 2026-12-14: 11 days measured (12/2, 12/4–5, 12/7–14); 12/3 and 12/6 missing.
  - Plain panel mention rate 10.0–16.0% a day (Oct baseline, same 150 queries, Claude: 11.9%, n=1,500). The 95% noise band for one day at n=150 is ±5.2%p, so every day so far falls inside it.
  - Weighted (full-set) estimate 2.6–4.7% a day (Oct baseline weighted 2.1%; actual Oct full-set Claude rate 1.85%, n=16,010).
- 2026-12-10/11: claude.ai renamed its search tool `web_search` → `WebSearch`, returns results as plain text, and leaves `citations` empty in the conversation JSON. Our parser dropped every fanout and citation (gh_claude_01 from 12/10, all accounts from 12/11). Claude kept searching (≈120 of 150 answers a day).
  - Fixed 2026-12-14 (fix/claude-websearch, also installed on the collector): the parser reads `WebSearch`. When the JSON has no citations, citations come from the answer's on-page `[data-citations]` links. A live probe got 6 citations, 6 fanouts, 5 citations linked to their fanout.
  - Backfill (scripts/backfill_claude_search.py), written 2026-12-14: 548 answers from 12/10–12/14 got 2,466 fanouts back. Citations for 12/10 (gh_claude_01)–12/14 can't be recovered: they were never in the JSON, and successful runs don't keep HTML. Only 4 came back, from "Sources:" lists.
- Seed query count (checked 2026-12-14): 1,601 seed queries, all active (plus 23,507 fanout, 7 control). There is no 1,608.
- Daily page (2026-12-14): a day is flagged when under half its answers searched or had citations. 자사 인용률 is left empty on flagged days. Citation domains use the last unflagged day.
- Panel batches (`panel-*`) are left out of the overview, explorer, prompts, cases and gap screens unless a batch is chosen. They are Claude-only and over-sample hit queries. Before this, the overview's Claude line read 12–17% in December.
- 2026-12-14 (Jay): the 현황 trend chart shows only repeated measurements. The October baseline was a one-off crawl, so it no longer appears on a date axis. The chart now shows only the Claude daily panel, at its weighted full-set rate (12/9–12/14: 2.8–4.7%). The KPIs, 경쟁 구도 and 출처 still use the baseline.
- 2026-12-14 (bug, Jay asked "인포시즈가 2위나 돼?"): the 현황 KPIs, trend chart and brand ranking had gone back to the plain panel average (redesign 357fb08), against the decision above. The panel over-samples hit queries, so the plain average inflated Infocz: brand ranking 12/14 plain 2nd (18.7%), weighted 14th (about 4%); weighted leader Splunk 16.4%, 팔란티어 5th 9.5%. Every 현황 rate (언급률, 자사 페이지 인용률, 언급될 때 순위, brands, the October reference line) is now weighted by `PANEL_WEIGHT`; 전체 질문 환산 is gone because 언급률 is that number now. 12/14: 언급률 4.1%, October reference 2.1%. The noise band uses the effective sample size (Σw)²/Σw² = 105, so it is ±2.7%p.
- 2026-12-14 (Jay picked "구간 목록"): 현황 starts from the trend and ends in content. Under the chart, a 구간별 table breaks the weighted 언급률 down by market × stage: last 7 complete days vs the same questions' October Claude rate, with a 95% test on effective sample sizes. Groups: 떨어진 곳 / 오른 곳 / 언급 1% 미만 / 그대로. To-dos: falling and under-1% segments get 초안 n 검토, 주제 n 고르기 or 주제 받기 (topics match on spec.market/spec.stage). Rising and steady segments get 발행한 글 n 성과 when a post in that segment has a published URL, else 질문 보기 (질문별 filtered to the segment). 새로 잡힌/빠진 질문 lists are replaced by this table. 12/8–12/14: 1 rising (국내 보안 기술 상세 0% → 6.5%), 8 under 1%, 3 steady, none falling. 국내 보안 업체 탐색 7.1% → 14.1% is not significant on effective n, so it sits under 그대로. Rejected the same day: task strips and draft queues not tied to the chart.
- 2026-12-15 (Jay: "분석 탭에서는 1601개 쿼리 전체는 어짜피 계속 돌리는게 아니니까 150개 쿼리를 보여주도록 해", "표는 다 각 칼럼에 따라 정렬할 수 있게"):
  - 분석 (질문별, 업체, 출처, 항목별) and the 업체/출처 detail pages now use the 150-question daily panel: all panel days, Claude only. This replaces the October 1,601 × 5-engine run.
  - Rates are weighted by `PANEL_WEIGHT`; counts are the real answer counts.
  - 2,034 answers up to 12/15: 언급률 3.59%, 자사 페이지 인용률 0.52%.
  - 업체 list: 인포시즈 3.6% (entity mentions of any role); Splunk 13.3%.
  - Engine controls are gone from these screens: no engine buttons on 질문별, no 엔진별 column. Detail pages show 시장별 instead of 엔진별.
  - 항목별 now opens on 인지 단계 × 시장.
  - 현황 > 10월 측정 and 기회 찾기 still use the October run, and so do the guide's 근거 charts (pivot without `src=panel`).
  - Every data table sorts by its columns: click a header once for that column, again to reverse. Numbers start high-first, text in 가나다 order, and blanks always go last. 인포시즈 stays pinned on 업체.
  - Not sortable: action columns (할 일), thumbnails and checkboxes.
- 2026-12-16 (Jay asked for 5 changes; PR feat/hyunhwang-matrix):
  - 구간별 is now a 시장 × 인지 단계 matrix (3 × 4). Same data and same 95% test as the list it replaces; each cell shows the last-7-day rate and its state (떨어진 곳 / 오른 곳 / 언급 1% 미만 / 그대로) as a light tint plus the state word. Clicking a cell opens its 베이스라인, 최근 7일, 변화 and the same to-dos under the matrix. 12/9–12/15: 8 under 1%, 4 steady, none rising or falling.
  - User-facing "10월" is now "베이스라인" (tab 베이스라인 측정, column headers, chart band, 대비 labels). Batch names and `/baseline` stay.
  - 글 list: the 보관 tab and the 보관/보관 해제 buttons are gone; archived and rejected topics are simply not listed. The API keeps its archive action.
  - Speed: `dash.response_fact` statistics predate the daily panel, so the planner took `batch like 'panel-%'` (2,034 rows) as 1 row and picked nested loops. Panel-only queries now run with nested loops off in a transaction. Execution: 현황 질문 목록 1.5 s → 0.09 s, 브랜드 3.1 s → 0.1 s, 업체 2.4 s → 0.1 s. Root fix (needs the DB owner): `analyze` at the end of `dash.refresh()` (db/dashboard.sql).
- 2026-12-14 (Jay: "그럽시다. 다만 편집은 용이하게 해야 해. b도 진행해서 배포해"): sidebar is now 현황, 글 작업, 분석, with 설정 pinned at the bottom.
  - 설정 holds 작성 가이드 and 팩트 시트, which used to be tabs under 글 작업. The URLs stay the same, so links from drafts still work.
  - Editing is easier: hover a ## heading and click 수정 to edit only that section in place. Clicking outside or ⌘S saves, Esc cancels. Each save is a new version, with the note "<heading> 수정". 전체 수정 is still available. Checked on a prod build with the save intercepted: only the edited line changed.
  - 기회 찾기 moved into 현황 as a tab: 매일 측정, 기회 찾기, 10월 측정.
- 2026-12-14 (Jay: "다른 화면들도 같은 기준으로"): every work screen now leads with its next action and uses the 현황 words.
  - 글 list opens on the first tab with work (검토할 초안 → 발행 대기 → 고를 주제, else 전체). Statuses are renamed to 고를 주제 / 검토할 초안 / 발행 대기 (were 제안됨 / 초안 있음·검토 대기 / 승인됨). Rows show 확인 n, the [확인 필요] count on the market's original-language draft. 주제 5개 제안받기 is a text button.
  - 글 상세 shows one next step by status: 확인할 곳 n (jumps to the first flag) + 이 버전 승인, then 발행한 주소 only after approval, then 발행됨 with 성과. 성과 = Claude daily answers citing that exact URL since publishing, and the post's segment rate before and after (weighted). Copy and edit are text links; how-to lines are removed.
  - 기회 찾기 leads with the lever: 우리 페이지가 출처로 쓰인 답변 0.33% (59,702개 중 200개); 그 답변에서 인포시즈 언급 78.5% vs 1.1% otherwise. Each question group gets the same to-do as 현황: 초안 n 검토 / 주제 n 고르기 / 주제 2개 받기.
  - 발행된 글 adds AI 인용: how often measured AI answers cited each post. Sorted most-cited first. Top is the AI Summit 2026 post, 50.
  - 업체 opens on 경쟁사; 인포시즈 always shows.
- 주제 받기 per segment: POST /api/blog/topics {segment:{market, stage}} uses that segment's dash.gap rows. If none are in the top 15, it builds one gap from the October answers: 6 questions where Infocz was missing most and the top 5 cited non-Infocz domains (us_security problem has 4,445 answers).
- 2026-12-14: 기회 찾기 took 6.7s on a first visit, 4.9s of it computing the gap segments. They are now the materialized view `dash.gap`, refreshed hourly with `dash.refresh()` (0.1s to read). First visits measured locally: 기회 찾기 1.8s, 변화 추적 1.7s (was 2.1s); cached visits 0.04s.

## 추천 주제는 매일 측정 기준 + 단계 잇기 (2026-12-16, PR feat/workflow-daily-gaps)

- Jay: recommended topics come from the daily panel, not the October baseline. Workflow kept as is (sidebar and tabs unchanged): 현황 matrix → 주제 받기 → 글 > 고를 주제 → 초안 → 발행 → 성과 back on 현황.
- Window: the last 7 complete panel days (a day counts when ≥ 90% of that day's panel questions were answered), Claude only. 12/16: 12/9–12/15, 1,050 answers. Rates are weighted by `dash.panel_w` (join `using (query_id, batch)`); counts are real answer counts.
- Panel citations have no `page_id` (pages are not fetched or labelled yet), so the cited-page topic comes from `pages.url` (exact, or ± trailing `/`) → `analysis.page_label.topic`; when the URL is unknown, the domain's main topic (≥ 3 labelled pages, one topic ≥ 50%). 12/9–12/15: 5,037 citations, 2,546 by URL, 3,250 (65%) with a topic after the domain fallback.
- 질문군 threshold: ≥ 14 answers (2 questions × 7 days) and ≥ 2 distinct questions (baseline used ≥ 50 answers on ~60k). Sorted by 놓친 답변 (real count of answers without Infocz). 12/16: 32 질문군. Top 5: 온톨로지 국내 AX 업체 탐색 77 of 124 (39.1%), AI 에이전트 국내 AX 업체 탐색 52 of 66 (6.1%), 데이터 보안 국내 보안 업체 탐색 46 of 98 (19.7%), 온톨로지 국내 AX 기술 상세 44 of 56 (9.7%), 데이터 보안 국내 보안 기술명 인지 44 of 44 (0.0%).
- Keyword candidates: `dash.gap_term_daily`, the same computation as `dash.gap_term` over these 7 days' fanout searches (3,676 fanouts) and cited pages' topic keywords. Panel has no `analysis.fanout_result`, so 경쟁사/인포시즈 노출 counts citations linked to the fanout (`citations.fanout_query_id`). 12/16: 1,645 terms in 28 질문군.
- DB (applied 2026-12-16, in db/dashboard.sql after db/panel.sql): view `dash.panel_recent`, materialized views `dash.citation_daily` and `dash.gap_daily`, table `dash.gap_term_daily` + `dash.refresh_gap_term_daily()`; all refreshed in `dash.refresh()` (whole refresh 84 s), select granted to dash_ro. `dash.gap`/`dash.gap_term` stay for reference but nothing reads them now.
- 주제 받기: 전체 = top 15 질문군 → 5 topics; 질문군 하나 → 2; 현황 구간 → all its 질문군, else a fallback built from that segment's 7-day answers. Prompt now says "GEO 매일 측정(최근 7일, Claude)" and explains responses/missed/mention_rate.
- 기회 찾기 is all daily panel now: KPIs (12/16: 우리 페이지가 출처로 쓰인 답변 0.51%, 1,050개 중 22개; 그 답변에서 언급 100.0% vs 2.8%; 문제 인지 0.0%, 182; 국내 AX 업체 탐색 13.0%, 196), the 질문군 list (놓친 답변, 답변, 언급률, 대신 인용된 곳, 할 일 = 초안 n 검토 / 주제 n 고르기 / 주제 받기, same as 현황), 근거 charts; 엔진별 상위 인용 도메인 → 많이 인용된 출처 (Claude only). 베이스라인 측정 is unchanged.
- Steps connected: the 현황 cell shows 추천 주제 n → 초안 n → 발행 n, each a link to 글 filtered to that segment and tab (`/blog?market=&stage=&tab=`; 발행 with one post opens that post and its 성과). After 주제 받기 (현황 or 기회 찾기) the app goes to 글 > 고를 주제 for that segment, with the new topics tinted (`&new=ids`). 글 list got a 단계 filter and keeps its filters in the URL. 글 상세 shows "국내 보안 문제 인지 구간, 매일 측정 언급 0.0%" linking to 현황 with that cell open (`/?seg=market.stage`). 성과 already used weighted daily rates (lib/blog/impact.ts).
- Not tested live: topic proposal (paid Claude API). Data paths checked in SQL and by rendering a prod build.


- Jay: every page should share one set of components in Infocz's style. Implemented as the 변화 추적 layout everywhere: white canvas, big-number row split by hairlines, sections without boxes, tables with hairlines only, ink-filled primary buttons, grey segmented toggles, 4/6/8px corners, Pretendard. The blog list and topic pages lost their separate blog.infocz.ai theme; only the article body (`.prose-blog`) keeps it, as a preview of the real post.
- Jay didn't understand 가시성 / 점유율 / 순위. Renamed everywhere: 가시성 → 언급률, 평균 순위 → 언급될 때 순위 (shown as "1.7번째"), 점유율 → 업체 언급 점유율, 자사 링크율 → 자사 페이지 인용률. Each KPI also says what the number means in counts ("AI 답변 75개 중 1개에 인포시즈 등장").
- The 현황 trend chart had an 엔진별 toggle, but the daily panel is Claude-only, so it drew one line. The toggle is now 인포시즈 / 경쟁사와 비교. Engine filters and per-engine columns stay where the data is the five-engine October baseline (KPIs, 질문별 결과, 탐색).
- Logo: the INFOCZ wordmark from infocz.ai's header SVG, with "GEO" beside it. Favicon: the ring-and-dot mark. Tab title "<page> | INFOCZ GEO".
- 2026-12-14 (Jay: "탭 7개 다 의미 있어? 없으면 합쳐"): the sidebar has 4 items, each with underline tabs.
  - 현황: 매일 측정 (was 변화 추적, now `/`) and 10월 측정 (the old 현황, now `/baseline`). Its trend chart was the daily panel again, so it was removed. `/daily` redirects to `/`.
  - 기회 찾기: unchanged.
  - 글 작업: 주제, 작성 가이드, 팩트 시트 (the guide was its own menu item; the fact sheet was only reachable by a link).
  - 분석: 질문별 (was 질문별 결과) and 항목별 (was 탐색). Both slice the October baseline.
- The sidebar folds to an icon rail with ⌘S / Ctrl+S (not while typing) or its button, as in the GH admin. The state is kept in localStorage and applied before first paint.

## Entity and domain pages (2026-12-14, PR feat/entity-pages)
- Jay asked for every recurring object to be a link to its own page. Picked: companies (all 49 rows of `public.entities`: self, competitor, ecosystem, customer) and cited domains. Questions do not get pages.
- Pages live as tabs under 분석: 질문별, 업체 (/entities), 출처 (/domains), 항목별. Every company name (경쟁 구도, 브랜드별 언급률, top competitor, case drawer) and domain (출처 lists, 기회 찾기) links there, with the company/site favicon as logo.
- Company page rates use the October 5-engine run (panel excluded); 매일 측정 언급률 is the last 7 panel days weighted by `PANEL_WEIGHT`, same as the trend chart. Mentions here come from `response_mentions` (all roles), so 인포시즈's 언급률 on its page (1.3%) is mentions of the entity, not the `infocz_mentioned` flag the KPIs use.
- Migration: view `dash.entity` (granted to `dash_ro`), applied to the DB on 2026-12-14 before merge.
- Blog CMS, direct editing and cross-links come in the next PR. Link targets: live blog.infocz.ai posts plus our posts once marked 발행됨 with a URL (Jay's pick).

## Blog CMS, direct editing, cross-links (2026-12-14, PR feat/blog-cms)
- 글 작업 tabs: 글 (CMS table), 발행된 글, 작성 가이드, 팩트 시트.
- 글: one table of all topics. Status tabs with counts (전체, 제안됨, 작성 중, 초안, 발행됨, 실패, 보관); search over title, question, rationale, keywords and draft bodies (server-side `ilike`, with a snippet); market/type/channel filters; sortable title/state/updated; bulk approve, reject, archive, unarchive. Archive keeps the previous status in `topics.archived_from`.
- 발행 = recording the live URL on a draft (`drafts.published_url`). It also adds the post to `blog.posts` (source `ours`). Removing the record takes it out again.
- Direct editing (Jay picked it over request-only edits): full-screen writer at /blog/write/[draft]. Markdown on the left, rendered post on the right, saves 1.2 s after typing stops and on blur. The first edit of a generated or published version creates a new version (`manual = true`, feedback 직접 수정); later saves update that version in place.
- Link targets (Jay's pick): posts that really exist = blog.infocz.ai RSS (25 posts on 2026-12-14, re-synced when older than 6 h) + our posts marked 발행됨. Write, revise and derive prompts get a `<related_posts>` list (same language, excluding the topic's own posts) and are told to link 1–3 related posts inside body sentences.
- New check `internal_links`: any link to blog.infocz.ai that is not in that list fails, and originals/네이버 need at least one link when 3+ candidates exist. A failure feeds the existing auto-fix.
- Migration (db/blog.sql): `blog.posts`, `drafts.published_url/published_at/manual`, `topics.archived_from`, status `archived`. Applied to the DB on 2026-12-14 before merge.

## Infocz blog feedback round 1 (2026-12-14, PR feat/blog-feedback)

- Infocz sent 6 feedback items on our drafts. Jay's pick: do now the product-info fix (#6), title/voice/source rules (#2, #3, #5) and the editorial review step (#4). Hold the inblog/Notion export, meta fields and thumbnails (#1).
- Product names and status live in one table at the top of the fact sheet ("제품 현황과 표기"). The guide points to it, and the "쓰지 않는 표기" line feeds an automatic check. Today: Axiom (not AXIOM); GORAG and MOONO are not operating.
- (Superseded 2026-12-16, see below.) Sources are inline hyperlinks in the body. There is no 참고 자료 list. `[확인 필요]` now also covers external facts that have one source, conflicting sources, derived numbers or rules that can change.
- Titles are one sentence. At most half the H2s are questions. Other companies are named only when needed for a concept, an example or a source.
- New originals get an Opus editorial review (topic fit, flow, redundancy, message, jargon), then one rewrite if issues were found: +1–2 Opus calls per original. Revisions and channel variants skip it.
- Existing drafts: Jay chose "편집 검토까지" for all 24 unpublished drafts (17 originals, 7 variants), estimated $10–16, run after deploy via the new "새 기준으로 다시 쓰기" action.
- Refresh run (2026-12-14): all 24 drafts got a new version under the new guide (originals 2,5,6,12,14,20,21,22,23,27 → 31,30,32,34,33,48,35,37,36,38; English 7,8,9,17,19,24,28 → 40,41,39,42,43,44,45; variants → 46–53). Actual cost $15.02 (estimate $17–19). Originals averaged $0.92, variants $0.03–0.14. After the run, every check passes except length on 12 drafts, which are only slightly over (blog_ko up to 6,367 chars, blog_en up to 2,182 words, naver up to 4,282 chars). Infocz blog links: 1–5 in each Korean original and 2–4 in each naver post. None in English, because the link library has Korean posts only.
- Length-fix pass (2026-12-14, Jay approved about $3): the 12 over-length drafts went through 점검 항목 고치기 once more (31,48,37,36,38 → 55,54,56,57,58; English 40,41,42,45 → 59,60,61,62; naver 49,51,53 → 63,64,65). All 12 now pass every check. Actual cost $4.33, $1.30 over the estimate; Korean originals took $0.27–0.76 each.
- Known issue, not fixed: blog_en draft 24 (and its refresh 44) is written in Korean.

## Source links (2026-12-16)

- Jay: "인포시즈 글이 아니면 굳이 글 내에 하이퍼링크를 달기보다는 밑에 참고로 내리고 거기에 하이퍼링크 형태로". Replaces the 12/14 inline-source rule.
- Body links: only Infocz pages (infocz.co.kr, *.infocz.ai). External sources are plain text in the body and go to a closing `## 참고 자료` (`## References` in English) as `- [출처 이름·문서 제목](URL)`. Bare URLs are still not allowed anywhere.
- New check `external_inline` fails when the body (before 참고 자료) links outside Infocz; its fix text feeds the existing auto-fix. Length and H2 counts already skip the 참고 자료 section.
- The live 작성 가이드 is the latest `blog.guides` row, not `guide.md`: its 4절, 6.1 and 8절 lines need the same change in 설정.

## Panel composition check (2026-12-16)

- Jay asked whether the 150 panel queries are what a marketer cares about, e.g. too many Neo4j queries.
- The panel was picked to reproduce full-set metrics (select_panel.py loss: mention/citation rate error + competitor share), not for marketer importance. No importance signal was used.
- Neo4j appears in 28 of 150 queries (18.7%); 25 are in hit strata. kr_security vendor|hit: 12 of 13 queries are Neo4j. Weighted share of Neo4j queries: 7.6%.
- Mix: kr_ax 68, kr_security 49, us_security 33 (us_security has 1 hit query). Stage: vendor 57, tech_detail 39, tech_name 28, problem 26.

## Panel v2 (2026-12-16)

- Jay: "Neo4j 좀 줄이고 … 다른 것들도 비슷할 수 있을거 같거든? 교체해줘. 다만 전체에서의 인포시즈 인용률을 대변한다는 건 바뀌지 않아야 해."
- A family is the company/tool name in a query (Neo4j, Microsoft Sentinel, 팔란티어 …, from the entities table). Full set: Neo4j 149 of 1,601 (9.3%), the largest family. v1 had 28 Neo4j (18.7%), plus SK AX and 파수 at 4 each, all over 1.5× their full-set share.
- Rule: no family gets more panel queries than its full-set share × 150 (min 2): Neo4j 14, 팔란티어 4, 닉스테크 3, SK AX/Cognite/솔트룩스 2. Where a hit cell needs more of a family, that family is its own sub-stratum (weight N/n), so the weighted rate still stands for all 1,601 queries. `scripts/panel/select_panel.py` (K=1,000 draws), files `data/panel/panel150.csv` (v2) and `panel150_v1.csv`.
- v2: Neo4j 14, no family over 1.5× its share. Keeps 34 of the v1 queries; 116 are new. Markets 65/48/37 (v1 68/49/33). Stages problem 29, tech_name 32, tech_detail 38, vendor 51.
- Representativeness (October data, weighted estimate vs all 1,601): Claude mention rate, all runs: full 1.85%, v1 2.10%, v2 1.94%. Claude citation 0.29% / 0.25% / 0.35%. All five engines mention 1.19% / 1.31% / 1.15%. Composite holdout loss (rates plus competitor share) is 0.512 for v2 vs 0.431 for v1; the stratified random median is 0.614.
- Starts with batch `panel-2026-12-16`. The dashboard weights each panel day by the version that ran that day (`PANEL_VERSIONS` in lib/panel.ts, joins `using (query_id, batch)`). Past days are unchanged (checked in SQL, 12/2–12/15 identical). The baseline reference now uses the v2 queries: Claude 1.94% (v1 queries: 2.1%).
- 2026-12-16: ran `analyze` on dash.response_fact and dash.citation_fact. The stale stats made Postgres guess 1 row for panel batches (see the 현황 speed fix, PR #39).

## 측정 질문 편집 (2026-12-16)

- Jay: "쿼리를 직접 등록하고 편집하고 할 수 있는 기능도 넣자." Picked: the daily panel (not the 1,601 set); hand-added questions count in 언급률 with weight 1 ("섞어서 계산"); changing a question's text replaces it with a new question.
- The panel lives in the DB now: `public.panel_member` (one row per question per period [since, until)), `dash.panel_w` (weights per batch), `blog.panel_queries` (screen list) and `blog.panel_add/remove/edit` (security definer, for blog_rw). Migration `db/panel.sql`, applied 2026-12-16; seeded from panel150_v1.csv (12/2–12/16) and panel150.csv (from 12/16). The DB weights reproduce both CSVs exactly; they sum to 1,601.
- Weight of a selected question = its group's full-set size ÷ selected questions still in that group that day, so removing one reweights the rest. Removing the last one of a group drops the group (the screen asks first; 14 such questions today). Hand-added: weight 1, so the rate is no longer strictly a 1,601-set estimate once any are added.
- Changes apply from the next crawl: before 09:00 KST that is today's batch, after it tomorrow's. The collector's run_panel.py reads the day's list from panel_member (falls back to panel150_ids.txt). Hand-added questions are stored as seed queries (template 'manual', note '대시보드에서 직접 등록') so the dashboard views include them; nothing is deactivated, so old answers stay.
- Screen: 설정 > 측정 질문 (/queries). Add (text, 시장, 인지 단계), click a question to edit inline (Enter or leaving saves, Esc cancels), 빼기 on hover, 되돌리기 the same day.
- 글 list tabs now follow the workflow (Jay: "글이 작성되는 순서랑 어긋나… 직관적이지가 않은데"): 고를 주제 → 작성 중 → 검토할 초안 → 발행 대기 → 발행됨 → 전체; 실패 shows only when there is one. The first tab with work still opens first. The 상태 column sorts in the same order.

## 시장 필터와 경쟁사 추적 (2026-12-17, PR feat/market-filter-competitors)

- Jay: "기업 언급률 순위에 필터링 기능 추가 (시장 별)", "경쟁사를 명시적으로 지정해서 추가하고 같이 트래킹할 수 있는 기능".
- 시장 필터: 현황 > 브랜드별 언급률 and 분석 > 업체 get 전체 / 국내 AX / 국내 보안 / 미국 보안. A market's rate is the weighted mention rate among that market's panel answers (weights `dash.panel_w`, same as before); 업체 counts stay real answer counts. 전체 numbers are unchanged. Clicking a 구간별 cell also switches the brand list to that cell's market; the toggle stays the source of truth after that.
- Brand list per market = 인포시즈 + the 8 competitors with the most weighted mentions over all panel days in that market + every tracked competitor of that market (전체: every tracked one), sorted by the last full day. Tracked rows carry a 추적 chip.
- 추적 = pinned on 현황 브랜드별 언급률 even outside the top 9. New column `entities.tracked` (default off for the 36 existing competitors). A competitor added from 설정 > 경쟁사 starts tracked. There is no delete: turning 추적 off keeps its history (response_mentions rows are `on delete restrict` and feed past ranks).
- 설정 > 경쟁사 (/competitors): add (이름, 별칭 comma-separated, 시장 one or more, 홈페이지 도메인), click 별칭/시장/도메인 to edit in place (blur or Enter saves, Esc cancels), 추적 switch, 최근 7일 언급률 (last 7 complete panel days, weighted, read live from response_mentions).
- Guards: empty or 1-char names, duplicate names (also against 자사/파트너/고객사 rows), a name or alias whose pattern would also catch another entity's name or alias ("'SK' 이름으로 찾으면 SK AX도 잡혀요"), no market.
- Backfill rule: same as `crawler/entities.py` `_term_pattern` (non-ASCII: plain substring; ASCII: `(?<![A-Za-z0-9])term(?![A-Za-z0-9])`, case-insensitive unless ≤ 4 chars and all uppercase). PG 17 here supports lookbehind and `regexp_instr`. Ranks: 인포시즈 and competitors by first position, ties by entity id; `responses.infocz_rank` follows. Rows are only added, never deleted (removing an alias does not erase past mentions).
  - Check 2026-12-17: the SQL matcher reproduces every stored mention and rank, 2,299 panel answers (5,667 rows) and a 1-in-20 baseline sample (4,742 rows): 0 differences.
  - Runtime (test entity IBM QRadar, rolled back): panel answers in the request 0.5 s (56 answers; whole add call 1.6 s). All 62k answers 34 s (1,949 answers, 1,893 new mentions, 3,646 ranks changed, 6 인포시즈 ranks changed); recomputed ranks matched a fresh full recompute exactly. Reading the answer text is most of the cost (~18 s for one scan).
  - So the request does panel answers only; the full set goes to `public.entity_rematch_queue` and runs at the start of the hourly `dash.refresh()` (now plpgsql, calls `public.entity_rematch_pending()` when it exists). The screen says when: "{h}시 10분쯤 모든 화면에 반영돼요". The API also clears the `entities` cache tag (현황 load, 업체 list).
- DB (applied 2026-12-17): db/competitors.sql (columns `entities.tracked`, `entities.created_at`; `dash.entity.tracked`; `public.entity_term_pos/entity_pos/entity_rematch/entity_claim_domains/entity_check_terms/entity_norm_domains/entity_rematch_pending`; table `entity_rematch_queue`; view `blog.competitors`; `blog.competitor_add/edit/track` granted to blog_rw) and the new `dash.refresh()` from db/dashboard.sql. One refresh after the change: 100.6 s.
- Speed: 현황 brand query 0.35–0.46 s (old 0.26–0.54 s) plus a 0.15 s totals query in an existing parallel group. Local prod build, first (uncached) 현황 visit 2.8–3.0 s, cached 0.14–0.2 s; 업체 0.55 s uncached.
- Not tested end to end: a real add/edit through the screen (it would write to the live DB); the add/guard path was run in SQL in a rolled-back transaction and the API's guard errors were checked against the live DB.

## 인블로그 항목 (2026-12-17)

- Jay: "콘텐츠 생성 시에 인블로그용 자잘한 것들도 같이 생성할 수 있도록". blog.infocz.ai runs on Inblog; only the originals (blog_ko, blog_en) get Inblog fields. Naver and LinkedIn do not.
- Fields follow the Inblog API: 제목 (title, 60자), 부제 (description, 160자), 메타 제목 (60자), 메타 설명 (160자), 슬러그 (영문 소문자·숫자·하이픈), 카테고리 (1~3, only Insight, News, Culture, FDE), CTA 문구 (30자), 대표 이미지 설명 (125자, not sent to the API; a brief for the 1200×630 cover). 본문 HTML and JSON-LD (BlogPosting, plus FAQPage when the body has a `## 자주 묻는 질문` with `###` questions) are built from the body each time, not stored.
- Same generation call, no extra paid call: write/revise/derive/fix prompts ask for the fields as YAML frontmatter. `lib/blog/inblog.ts` takes them out; the body is stored without frontmatter and the fields go to `blog.drafts.inblog` (jsonb). When a body goes back to the model (revise, review fix, check fix), the current fields are put back as frontmatter so hand edits carry over.
- Checks: `inblog_fields` (인블로그 항목: lengths, empty fields, unknown category) and `inblog_slug` (슬러그 형식). They feed the existing auto-fix. The keyword "meta" place now reads the Inblog meta description.
- Draft screen: 인블로그 section under the article. Each field shows count/limit (red number when over) and 복사; click to edit, Enter or leaving saves. Saving follows body edits: a hand-edited version is updated in place, a generated one gets a new version (직접 수정). 본문 HTML 복사 drops the H1, keeps h2–h4 only, plain tables, 참고 자료 as a normal list.
- Existing drafts: the latest blog_ko/blog_en version of 19 topics/channels (66–69, 71–73, 75–83, 88–90) were filled by Claude in-session (no API cost). Bodies untouched. After the fill every check passes except draft 88's existing length (6,088자, a failed draft).
- Inblog is Infocz's live blog. Saving sends `published: false`; a later version PATCHes the same Inblog post after a GET confirms it is not published (a published post is never overwritten). Tag and author ids live in `lib/blog/inblog-config.ts`. Not tested against the live API.
- 2026-12-17, Jay: "임시저장 발행 버튼은 우상단에 어떤 상황이든 보이게". 작성자, 임시 저장 and 발행 sit at the top right of every draft screen. When an action can't run (not an original, not finished, no API key, no title or slug), the button is greyed out and its tooltip says why. 발행 asks for confirmation, saves the latest body, calls `PATCH /posts/{id}/publish` (action publish), then records `https://blog.infocz.ai/<slug>` as the published address. Delete, unpublish and schedule calls are never made (unit test).
- 작성자 (Jay: "나가는 이름을 바꿀 수는 없나"): pick from the 4 Inblog authors in config (인포시즈(INFOCZ) by default, 유혜진, 오솔, dhlim). It is stored in the draft's Inblog fields. A new post sends it on create. An existing post changes it through `PATCH /posts/{id}/authors`, which needs the API key's `authors:write` scope; without it the body still saves and a warning is shown. JSON-LD author is Organization for the company account and Person otherwise.
- Migration: `blog.drafts.inblog jsonb, inblog_post_id text, inblog_synced_at timestamptz` (db/blog.sql). Applied 2026-12-17. blog_rw has table-level grants; dash_ro has no blog access.

## 작성 가이드·팩트 시트 문서 편집 (2026-12-17)

- Jay: "설정 쪽 직접 편집하려고 보면 생 마크다운 편집창이라서 안이쁜데 좀 더 인간친화적인 UI로". The markdown textarea is gone: 수정 on a section (or 전체 수정) opens that part as a document editor with the same typography as the reading view (headings, lists, bold, links, 근거 pills, tables). A toolbar (소제목, 작은 소제목, 굵게, 링크, 목록, 번호 목록, 표; 행/열 추가·빼기 inside a table) sits on top. Save on blur or ⌘S, Esc cancels, each save is a new `blog.guides` version as before. No raw-markdown mode.
- Library: TipTap 3 (`@tiptap/react`, StarterKit, TableKit, task list). Not `@tiptap/markdown` or `tiptap-markdown`: on the real guide.md they turned "21~34%" into strikethrough, backslash-escaped `~ * _ [`, wrote `&amp;`, padded tables and turned bare URLs into `[url](url)`. Our own bridge (`lib/blog/doc-md.ts`) reads with the same marked lexer as the renderer and guide-items, keeps every untouched block's original markdown byte for byte, writes only edited blocks, and re-reads each written block to check it gives the same document (else it escapes).
- Proof (`lib/blog/doc-md.test.ts`): on guide.md and facts.md, an untouched round trip is byte-identical; a full rewrite with no original gives the same guideItems, numberedGuide, renderGuide/renderMd HTML, docHeads and forbiddenNames, and the same text apart from blank lines. In the browser, editing one list item or one table cell changed exactly one line of the saved markdown (save intercepted, nothing written to the DB).
- The editor loads only when 수정 is pressed (prefetched when the pointer enters the document): about 526 KB of JS, none of it in the page's first load.
- Not kept: table column alignment (`:--`) and loose lists are rewritten as plain/tight when that block is edited; neither doc uses them today.

## 마키나락스·인핸스 추가, 아고스 분리 (2026-12-17)

- Jay: "경쟁사는 그리고 마키나락스랑 엔한스 를 추가해줘".
- 마키나락스 was an alias of 아고스 (entity 25) from the initial setup. 778 of 아고스's 1,011 mentions were really 마키나락스. Fix: emptied 아고스's aliases, deleted the 778 rows whose answer doesn't contain "아고스", and added 마키나락스 (alias MakinaRocks, kr_ax, makinarocks.ai) as its own competitor. Then re-matched all answers for 마키나락스, 인핸스 and 아고스.
- 엔한스 was added under its official Korean name 인핸스 (aliases Enhans and 엔한스, kr_ax, enhans.ai), since the answers write "인핸스(Enhans)". "인핸스드/인핸스먼트" appear in 0 answers, so the substring match doesn't overcount.
- Mentions after the backfill: 마키나락스 789 answers, 인핸스 276, 아고스 233. 인포시즈's rank changed in 24 answers. Last 7 days, daily panel, weighted: 마키나락스 2.9%, 인핸스 0.87%, 아고스 0.17%. Both new competitors are tracked.

## Splunk 언급률 점검 (2026-12-17)

- Jay: "splunk 이게 왤케 높지? 질문에 그 회사 이름이 너무 많이 들어가는건 아니지?" Daily panel, Claude, every answer up to 12/17 (2,334), weighted by PANEL_WEIGHT.
- Splunk is named in only 3 of 150 questions (1% of weight each). Its rate is 13.0%, or 10.8% without those 3 questions. 19% of its mentions come from them, so it stays first either way. By market, without named questions: us_security 22.3%, kr_security 12.2%, kr_ax 0. Claude names it as the default SIEM in security answers.
- Brands that naming really does inflate: Neo4j 12.9% → 6.3% (named in 32 questions, 55% of its mentions), 한화 8.2% → 2.7% (16 questions, 70%), 팔란티어 8.3% → 6.1%, AWS 10.4% → 7.7%. Not changed in the dashboard; open question whether the brand ranking should leave out questions that name the brand.

## 고객 피드백 반영: 수집 시간, 지난 데이터, 기간, 지표 설명 (2026-12-18)

- Infocz feedback in Slack; Jay replied he would move collection earlier and add past-data viewing; the client also asked for a period filter (1, 3, 6 months), metric definitions and a maintenance guide. Jay: "가이드는 일단 빼도 됨", so no maintenance guide for now.
- Collection: the collector cron moved from `5 0 * * *` UTC (09:05 KST) to `0 18 * * *` UTC (03:00 KST). run_panel.py (collector only, data/ is gitignored) now names the batch by the KST date and gives up on a day at 02:00 KST the next morning (was 23:00 UTC). Backups on the collector: `data/run_panel.py.bak-20261218`, `~/crontab.bak-20261218`. `public.panel_next_day()` cutoff moved from 09:00 to 03:00 KST (db/panel.sql, applied 2026-12-18 00:03 KST; the next batch stayed 2026-12-18, so no day is lost or doubled). First run under the new time: panel-2026-12-18 at 03:00 KST.
- 현황 매일 측정: a date picker at the top right (every fully collected day) recomputes everything for that day: KPIs and their 전날 change, brand ranking, 구간별 (last 7 complete days up to that day), 언급된 질문 dots, 인용 도메인 (top 12 per day, now loaded for every day with enough citations). 최근으로 returns to the latest. The 날짜별 언급률 chart has 1개월 (default), 3개월, 6개월, 전체, counted back from the picked day; brand and 구간 trend lines follow it. Both are kept in the URL (`?d=`, `?range=`). The 회색 띠 legend moved under the chart.
- 지표 설명: a new 설정 tab (/metrics) from `dashboard/lib/metrics.md`, linked from the 현황 header. It covers how collection and weighting work, each KPI, the chart, brands (including the named-question caveat), 구간별, 인용 도메인, collection warnings and data retention. Update it whenever a calculation changes.

## 기말공유회 덱 (2026-12-18)
- Jay: GEO has no numeric result, because nothing could be measured yet. Its results are the dashboard and the blog writer. The deck says the effect is measured after publishing.
- Product name stays AXIOM in the deck (not Axiom).
- Deck terms follow the dashboard: 언급률, 언급될 때 순위, 업체 언급 점유율, 자사 페이지 인용률; stages 문제 인지 / 기술명 인지 / 기술 상세 / 업체 탐색.
- Query count is 1,601 for the panel and the dashboard. The fan-out slides stay at 1,608, because that analysis ran on 1,608 questions (Notion 6차, 8차). 27/1,608 = 1.7%. SEO window written as 11/10–11/27 (Search Console clicks end 11/27 in the GA4/SC task page; the old deck mixed 11/27 and 11/28).
- Rebuilt in Figma (GH 상장 file, page 인포 기공): 50 slides, no appendix, side project kept in full (GH internal audience).
- Jay (2026-12-18): AXIOM stays uppercase (client asked for Axiom; Jay overrode). The 발행 주기 line (블로그 월 3편, 기술 블로그 월 1~2편) and the 발행 후 지표 table (71% / 21% / 46% / 0건) were cut: no source in Notion, from the old pptx only.
- Jay (2026-12-18): 발행 전략 ④ (발행 전 점검, 발행 후 확인) and 운영 비용 slides removed: not doing them / no cost talk. Section 05 renamed 사이드-사이드 프로젝트 (joke: the Infocz project is itself the side project); 유나림 ran it alone. Company names in the deck carry a small logo thumbnail. Deck is 49 slides.
- 2026-12-18 25분 발표에 맞춰 49장 → 33장(내용 슬라이드 26장)으로 재구성. 부록 없이 합치거나 지움(Jay: "부록으로 빼지는 말고"). Q&A 앞에 '정리'를 새로 넣음. ①②③ 번호 제목을 없애고 메시지만 남김, '빈틈'은 '공백'으로 통일. 지운 장: 측정 방법, 진행 경과, 키워드 선정, 작성 가이드, 콘텐츠 관리, 사사프 추가 제언, 다음 단계(정리로 옮김).
- 2026-12-18 Jay: 한눈에 보기 장 삭제 ("한눈에 보기 지워"). 최종 33장.
- 2026-12-18 Jay: 정리 장도 삭제 ("정리 그것도 지워"). 사사프 다음 바로 Q&A, 최종 32장.
- 2026-12-18 Jay: 사사프의 핵심은 'AI가 GH를 마케팅 학회처럼 소개'한 문제. ~/dev/ghsnu-geo 기준선(2026.12, Claude·Gemini·AI 개요·네이버, 질문 169개)으로 장 추가: '서울대' 없는 질문 언급률 데이터·AI 5.4% vs 마케팅 13.9%, 마케팅 질문 중 '그로스해킹' 포함 34.3% vs 일반 5.5%, GH 언급 답변의 49%가 그로스해킹·마케팅을 활동으로 소개, 최다 인용 출처 링커리어 모집 글 84회. 덱 33장.

## Supabase 용량 정리 (2026-12-19)
- Before: DB 1,791 MB (Free quota 500 MB). `responses` 770 MB (`raw` 526 MB: ChatGPT network captures, Claude conversation trees), `analysis.keyword` 403 MB (bge-m3 1024-dim vectors), `pages` 129 MB (page text).
- Jay: 베이스라인(1,600개 질문) 응답 raw는 지우고 백업은 collector로; 매일 패널 raw는 30일만 보관; 페이지 본문은 지움("어짜피 웹사이트"); 임베딩은 절반 정밀도로.
- Done: raw of 68,517 non-panel responses reduced to answer_present/page_url/elapsed_s; `pages.text` nulled (42,229 rows); `analysis.keyword.embedding` vector → halfvec(1024) (max abs diff 0.00012 on 200 samples); VACUUM FULL. Backups (COPY text format, jsonl.gz, sha256 checked) on collector `~/db-backup-20261219/`: responses_raw_baseline 258 MB, pages_text 62 MB.
- Panel raw: pg_cron `prune-panel-raw` (04:20 UTC daily) runs `public.prune_panel_raw()`, same reduction for panel rows older than 30 days (db/panel.sql).
- `analysis.refresh_auto()` now tests `word_count is null` instead of `text is null` (identical sets: 12,573 pages), so markup survives the emptied text. Re-labeling pages (analysis/label.py, metrics.py) would need a re-fetch.
- After: DB 969 MB. responses 251 MB (answers 131 MB), keyword 204 MB, citations 95, fanout_result 83, dash.citation_fact 76, indexes 146 MB in total.
- 2026-12-19 Jay: 쓰지 않는 인덱스 삭제, 임베딩 컬럼 삭제. Indexes never scanned since 11/30 (non-unique): fanout_result_query_idx, page_label_format_idx, queries_parent_query_id_idx, queries_market_industry_idx (5 MB together); blog.chunks_embedding left alone (not in repo files). `analysis.keyword.embedding` dropped (204 → 11 MB); analysis/keywords.py re-encodes the 72,458 canonicals with bge-m3 when it first needs the bank (minutes on CPU). Backup: collector `~/db-backup-20261219/keyword_embeddings_bge-m3_f16.npz` (138 MB). DB now 774 MB. Below 500 MB would need cutting tables the dashboard reads.
- 2026-12-19 Jay: "ghsnu는 아예 지워버리고 … 다 지우자". Backed up first to collector `~/db-backup-20261219/` (jsonl.gz, sha256 checked), then:
  - `analysis.fanout_result` (304,767 search-result rows, 83 MB) replaced by `analysis.fanout_hit` (20,951 rows, 2 MB: per fanout search, did a competitor / 인포시즈 appear). `dash.refresh_gap_term()` reads it; its output was identical before and after (18,350 rows, 0 differences). The unused view `analysis.v_fanout_gap` went with it (definition in db/archive/).
  - `analysis.response_vendor` emptied (58,262 rows; table and analysis/label.py kept).
  - `response_mentions.context` (103,359) and `citations.snippet` (33,664) nulled; `responses.settings` cut to language and logged_in (71,151). The crawler still writes them in full for new rows (small).
  - Schema `ghsnu` dropped (GH baseline: 3,042 answers, 1,077 queries); db/ghsnu.sql, analysis/ghsnu.py, scripts/load_ghsnu.py removed. The analysis CSVs stay in ~/dev/ghsnu-geo.
  - DB 774 → 578 MB. `dash.refresh()` OK (response_fact 63,128, citation_fact 212,460, same as before).

## 매일 측정 감정 라벨, 로고 로딩 (2026-12-19)
- '긍정적으로 언급'이 모든 기업에서 '–'였다. 매일 측정 답변은 라벨링(label-responses)을 한 번도 안 돌렸기 때문 (베이스라인만 90,747/96,285 라벨). 16회차 2,634개 답변을 Haiku 5.5로 라벨, 언급 6,597건 모두 감정 채움, 실패 0. 인포시즈 긍정 65.6%, 팔란티어 28.4%, Splunk 4.8%.
- 앞으로는 Oracle VM cron이 06:30·12:30 KST에 어제·오늘 회차를 라벨 (`scripts/label_panel.sh`, PR #55).
- 프로덕션 함수 호출 30분치 141건 중 123건(87%)이 `/api/logo`였고 대부분 콜드 스타트(TTFB 0.7–0.8초)였다. 로고는 이제 파비콘을 바로 받고, 업체 이름 → 도메인 표만 화면마다 한 번 받는다 (`/api/logos`).
- 어두운 화면에서 검은 파비콘(인포시즈, DTEX, Dragos 등)이 안 보여 로고 칸을 흰 바탕으로 했다. 기회 찾기 표의 '할 일' 버튼이 1200px에서 잘리던 것, 측정 질문 안내의 수집 시각(09:05 → 03:00)도 고쳤다.

## 베이스라인 답변 본문을 Storage로 (2026-12-23)
- Jay: "본문만 옮겨도 … 그렇게 바꿔줘. 그래 storage로 가", 매일 측정 raw 보관은 30일 그대로("7일로 바꿀 필요는 없어").
- 시작 전 DB 620 MB (Supabase 방식, 모든 DB 합). 베이스라인 답변 본문 61,447개가 126 MB(압축 저장 크기). 옮긴 뒤 예상 475~490 MB.
- 비공개 버킷 `answers`, 답변 id 100개씩 묶은 gzip JSON 709개(71 MB). DB에는 `response_text = ''`만 남긴다. null이 아니라서 `dash.response_fact` 집계는 그대로다. 도구: `scripts/answers_storage.py` (dump → upload → verify → clear), 읽기: `dashboard/lib/answers.ts`.
- 백업: collector `~/db-backup-20261223/answers_baseline.tar` (sha256 확인).
- 달라지는 점: 새 경쟁사나 별칭은 매일 측정 답변에서만 찾는다. 베이스라인 소급은 백업 본문으로 따로 돌려야 한다.
- 완료 (2026-12-23 02:26 KST): 본문 61,447개를 비우고 VACUUM FULL. DB 620 → 473 MB (`responses` 236 → 88 MB). 베이스라인 집계(61,152행, 언급·인용 수·순위)는 전후 동일, 운영 사이트에서 본문 36개를 원본과 대조해 모두 일치.
- 남은 여유 27 MB. 매일 측정이 하루 약 3 MB(raw 1.9 MB 포함) 늘어 1월 초에 다시 500 MB에 닿을 수 있다. 후보: 패널 raw 보관 기간 줄이기(약 25 MB, Jay가 지금은 안 함).
- 2026-12-23 Jay: 12/20~21에 들어온 베이스라인 ChatGPT raw 658건을 백업하고 비움 (작은 값 세 개만 남김). 백업: collector `~/db-backup-20261223/responses_raw_chatgpt_after1219.jsonl.gz` (sha256 확인). 수집 중이라 VACUUM FULL 대신 일반 VACUUM: 빈 약 11 MB는 새 답변이 채운다.

## 인수인계, collector 크론 정리 (2026-12-23)
- 인포시즈가 과제 종료 후에도 Claude 계정 5개, GCP 서버, Supabase를 계속 운영한다. 인수인계서는 노션 GH X INFOCZ > 참고 자료 > 운영 자원 인수인계서.
- Jay: "헛도는 크론도 다 지워". collector의 `keep_running.sh` 크론 두 줄(10분마다, @reboot)을 지우고 `ghsnu-chatgpt` 수집(12/21부터 44회 시도, 저장 0건)을 껐다. 베이스라인 수집은 모두 끝나 이 크론이 맡을 일이 없다. 백업: collector `~/crontab.bak-20261223`.
- 남은 크론: 03:00 KST 매일 측정(`start_panel.sh`), 매시 17분 디스크 정리(`cleanup_disk.sh`).
