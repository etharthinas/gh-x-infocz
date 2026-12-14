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
  - Citations filled by inference 2026-12-14 (Jay: "인용 안된 날들은 어떻게든 채워넣도록"): `scripts/infer_claude_citations.py` scores every search-result URL of an answer (GBM on search order, rank, repeats, WebFetch, title words in the answer, domain prior, …) trained on 12/02–12/09 panel answers, and adds each answer's top 6 as `citations.inferred = true`. Only answers with no real citation. 3,270 rows for 12/10–12/14 (12/10 63 answers, 12/11–14 119–123 a day). Undo: `--undo`.
    - Why it can work: 5,039 of 5,040 real citations (12/02–12/09) were in the answer's own search results.
    - Leave-one-day-out on 12/02–12/09: URL precision 0.40–0.57, recall 0.51–0.56; citation count 5,040 → 5,124; answers citing Infocz 25 → 26 (per day within ±2); top-15 domain share gap 0.11–0.14.
    - After filling, 자사 인용률 12/10–12/14: 0.0%, 3.3%, 2.7%, 1.3%, 3.3% (12/02–12/09 real: 1.3–3.3%). The daily page marks these days and the stat "추정"; the case drawer says when a response's citations are inferred.
- Seed query count (checked 2026-12-14): 1,601 seed queries, all active (plus 23,507 fanout, 7 control). There is no 1,608.
- Daily page (2026-12-14): a day is flagged when under half its answers searched or had citations. 자사 인용률 is left empty on flagged days. Citation domains use the last unflagged day.
- Panel batches (`panel-*`) are left out of the overview, explorer, prompts, cases and gap screens unless a batch is chosen. They are Claude-only and over-sample hit queries. Before this, the overview's Claude line read 12–17% in December.
- 2026-12-14 (Jay): the 현황 trend chart shows only repeated measurements. The October baseline was a one-off crawl, so it no longer appears on a date axis. The chart now shows only the Claude daily panel, at its weighted full-set rate (12/9–12/14: 2.8–4.7%). The KPIs, 경쟁 구도 and 출처 still use the baseline.
- 2026-12-14: 기회 찾기 took 6.7s on a first visit, 4.9s of it computing the gap segments. They are now the materialized view `dash.gap`, refreshed hourly with `dash.refresh()` (0.1s to read). First visits measured locally: 기회 찾기 1.8s, 변화 추적 1.7s (was 2.1s); cached visits 0.04s.
