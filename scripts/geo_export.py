"""장표 검증·추가 분석용 집계 덤프 (읽기 전용). 실행: .venv/bin/python scripts/geo_export.py
결과: data/analysis/geo_export.txt  (SELECT와 세션 임시 테이블(rs, ca, pg)만 쓴다. 기존 테이블은 바꾸지 않는다.)"""
import sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from db import connect, ROOT

ENG = "('chatgpt','gemini','claude','naver_ai_briefing','google_aio')"
out_path = ROOT / "data" / "analysis" / "geo_export.txt"
out_path.parent.mkdir(parents=True, exist_ok=True)
out = out_path.open("w", encoding="utf-8")
con = connect(autocommit=True)
con.execute("set statement_timeout = 600000")


def emit(name, sql, params=None):
    t = time.time()
    out.write(f"### {name}\n")
    try:
        cur = con.execute(sql, params)
        if cur.description:
            out.write("\t".join(d.name for d in cur.description) + "\n")
            n = 0
            for r in cur:
                out.write("\t".join("" if v is None else str(v).replace("\t", " ").replace("\n", " ")[:400] for v in r) + "\n")
                n += 1
        else:
            n = cur.rowcount
        print(f"ok   {name}: {n} rows ({time.time() - t:.1f}s)")
    except Exception as e:  # 한 질의가 실패해도 나머지는 계속
        out.write(f"ERROR {type(e).__name__}: {e}\n")
        print(f"FAIL {name}: {e}")
    out.write("\n")
    out.flush()


emit("meta_batches", f"""select r.batch, r.engine, count(*) responses, count(r.response_text) with_answer,
       count(distinct r.query_id) queries, max(r.run_no) max_run, min(r.executed_at)::date first_day, max(r.executed_at)::date last_day
from responses r group by 1,2 order by 1,2""")
emit("meta_queries", "select origin, is_active, language, market, count(*) from queries group by 1,2,3,4 order by 1,2,3,4")
emit("meta_tables", """select 'citations' t, count(*) from citations union all select 'pages', count(*) from pages
union all select 'pages_200', count(*) from pages where http_status = 200
union all select 'page_label', count(*) from analysis.page_label union all select 'response_labels', count(*) from response_labels
union all select 'response_label_dominance', count(*) from analysis.response_label
union all select 'citation_label', count(*) from analysis.citation_label union all select 'domain_label', count(*) from analysis.domain_label
union all select 'response_mentions', count(*) from response_mentions union all select 'response_vendor', count(*) from analysis.response_vendor
union all select 'fanout_queries', count(*) from queries where origin = 'fanout' union all select 'entities', count(*) from entities""")
emit("meta_entities", "select role, name, markets::text, domains::text from entities order by role, name")

batch = con.execute(f"select batch from responses where engine in {ENG} group by 1 order by count(*) desc limit 1").fetchone()[0]
out.write(f"### MAIN_BATCH\n{batch}\n\n")
print("main batch:", batch)
P = {"b": batch}

# ---- 임시 테이블: 응답(rs) · 인용(ca). seed + 활성 쿼리, 분석 대상 5개 엔진, 본문 있는 응답만 ----
emit("tmp_rs", f"""create temp table rs as
select r.id, r.query_id, r.engine, r.run_no, coalesce(r.infocz_mentioned, false) as men, r.infocz_rank, r.accuracy,
       q.market, q.industry, q.awareness_stage as stage, q.anchor_type as anchor, q.constraint_type as cons, q.language as lang, q.template,
       exists (select 1 from citations c where c.response_id = r.id and c.is_infocz) as own_cited,
       (select count(*) from citations c where c.response_id = r.id) as n_cit
from responses r join queries q on q.id = r.query_id
where r.batch = %(b)s and r.engine in {ENG} and q.origin = 'seed' and q.is_active and r.response_text is not null""", P)
emit("tmp_ca", """create temp table ca as
select v.citation_id, v.response_id, v.position, v.url, v.domain, v.page_id, v.engine, v.run_no, v.query_id,
       v.market, v.query_industry, v.awareness_stage as stage, v.anchor_type as anchor, v.constraint_type as cons, v.query_language,
       v.genre, v.format, v.topic, v.page_industry, v.page_persona, v.tone, v.evidence, v.markup, v.visual, v.page_language,
       v.freshness, v.word_count, v.entity_focus, v.self_authored, v.publisher, v.brand_role, v.authority, v.query_match,
       v.passage_type, v.lang_match, v.answer_form, v.overall_sentiment, v.answer_dominance, v.answer_dominance_labeled
from analysis.v_citation_analysis v join rs on rs.id = v.response_id""")
emit("tmp_idx", "create index on ca (page_id)")

# ---- 1. 언급률 · 자사 인용률 ----
RATE = """count(*) n, sum(men::int) mentioned, round(100.0 * avg(men::int), 2) mention_pct,
       sum(own_cited::int) own_cited, round(100.0 * avg(own_cited::int), 2) own_cited_pct,
       round(100.0 * avg((n_cit > 0)::int), 1) has_citation_pct, round(avg(n_cit), 2) avg_citations"""
emit("rate_total", f"select {RATE} from rs")
for dim in ("engine", "market", "stage", "anchor", "cons", "industry", "lang"):
    emit(f"rate_by_{dim}", f"select {dim}, {RATE} from rs group by 1 order by 1")
for a, b in (("market", "engine"), ("market", "stage"), ("market", "anchor"), ("market", "industry"), ("market", "cons"), ("stage", "engine")):
    emit(f"rate_by_{a}_x_{b}", f"select {a}, {b}, {RATE} from rs group by 1,2 order by 1,2")
emit("rate_unique_queries", """select market, count(distinct query_id) queries, count(distinct query_id) filter (where men) q_ever_mentioned,
       count(distinct query_id) filter (where own_cited) q_ever_own_cited from rs group by rollup(1) order by 1""")
emit("mention_vs_own_citation", "select men, own_cited, count(*) from rs group by 1,2 order by 1,2")

# ---- 2. 일관성 (같은 질문·엔진을 반복했을 때) ----
emit("consistency", """with g as (select query_id, engine, count(*) runs, sum(men::int) m from rs group by 1,2)
select engine, runs, m as mentioned_runs, count(*) query_engine_pairs from g group by 1,2,3 order by 1,2,3""")
emit("consistency_summary", """with g as (select query_id, engine, count(*) runs, sum(men::int) m from rs group by 1,2 having count(*) >= 3)
select engine, count(*) pairs, count(*) filter (where m >= 1) any_mention, count(*) filter (where m = runs) all_mention,
       round(100.0 * count(*) filter (where m = runs) / nullif(count(*) filter (where m >= 1), 0), 1) all_given_any_pct
from g group by rollup(1) order by 1""")

# ---- 3. 언급의 질: 순위 · 우위 · 입장 · 정확도 ----
emit("infocz_rank", "select engine, infocz_rank, count(*) from rs where men group by 1,2 order by 1,2")
emit("dominance", """select rs.market, rs.engine, coalesce(l.answer_dominance, 'no_competitor') dominance, count(*)
from rs join analysis.response_label l on l.response_id = rs.id group by 1,2,3 order by 1,2,3""")
emit("self_stance", """select rs.market, m.stance, m.sentiment, count(*) from response_mentions m
join entities e on e.id = m.entity_id and e.role = 'self' join rs on rs.id = m.response_id group by 1,2,3 order by 1,4 desc""")
emit("accuracy", "select engine, accuracy, count(*) from rs where accuracy is not null group by 1,2 order by 1,3 desc")
emit("answer_form", """select rs.market, l.answer_form, count(*) n, sum(rs.men::int) mentioned from rs
join lateral (select answer_form from response_labels x where x.response_id = rs.id order by labeled_at desc limit 1) l on true
group by 1,2 order by 1,3 desc""")
emit("self_contexts", """select rs.engine, rs.market, rs.stage, q.query_text, m.rank, left(m.context, 300) context
from response_mentions m join entities e on e.id = m.entity_id and e.role = 'self' join rs on rs.id = m.response_id
join queries q on q.id = rs.query_id order by random() limit 25""")
emit("top_mentioned_queries", """select q.query_text, rs.market, rs.stage, rs.anchor, count(*) n, sum(men::int) mentioned
from rs join queries q on q.id = rs.query_id group by 1,2,3,4 having sum(men::int) > 0 order by 6 desc limit 40""")

# ---- 4. 경쟁사 대비 (Share of Voice) ----
emit("sov_by_market", """with tot as (select market, count(*) n from rs group by 1),
m as (select rs.market, e.name, e.role::text role, count(distinct rs.id) responses, round(avg(m.rank), 2) avg_rank
      from response_mentions m join entities e on e.id = m.entity_id join rs on rs.id = m.response_id
      where e.role in ('self', 'competitor')
        and not exists (select 1 from query_entities qe where qe.query_id = rs.query_id and qe.entity_id = m.entity_id)
      group by 1,2,3)
select * from (select m.*, round(100.0 * responses / tot.n, 2) pct_of_responses,
       row_number() over (partition by m.market order by responses desc) rk from m join tot using (market)) x
where rk <= 15 or role = 'self' order by market, rk""")
emit("sov_by_market_stage", """select rs.market, rs.stage, e.name, count(distinct rs.id) responses
from response_mentions m join entities e on e.id = m.entity_id join rs on rs.id = m.response_id
where e.role in ('self','competitor')
  and not exists (select 1 from query_entities qe where qe.query_id = rs.query_id and qe.entity_id = m.entity_id)
group by 1,2,3 having count(distinct rs.id) >= 20 or e.name ilike '%%인포시즈%%' or e.name ilike '%%infocz%%' order by 1,2,4 desc""")
emit("vendor_candidates", "select name, queries, responses, engines::text, markets::text from analysis.v_vendor_candidates order by queries desc limit 40")
emit("citation_sov_domains", """select * from (select market, brand_role, domain, count(*) citations, count(distinct response_id) responses,
       row_number() over (partition by market order by count(*) desc) rk from ca group by 1,2,3) x where rk <= 25 order by market, rk""")
emit("citation_brand_role", "select market, engine, brand_role, count(*) from ca group by 1,2,3 order by 1,2,3")

# ---- 5. 인용된 페이지의 특징 (가이드라인 근거) ----
FEATS = ["publisher", "genre", "format", "topic", "page_industry", "page_persona", "tone", "evidence", "markup", "visual",
         "page_language", "freshness", "entity_focus", "self_authored", "authority", "passage_type", "lang_match",
         """case when word_count is null then null when word_count < 300 then 'a_<300' when word_count < 800 then 'b_300-799'
            when word_count < 1500 then 'c_800-1499' when word_count < 3000 then 'd_1500-2999' else 'e_3000+' end""",
         """case when query_match is null then null when query_match < 0.2 then 'a_<0.2' when query_match < 0.4 then 'b_0.2-0.4'
            when query_match < 0.6 then 'c_0.4-0.6' when query_match < 0.8 then 'd_0.6-0.8' else 'e_0.8+' end"""]
NAMES = FEATS[:17] + ["word_count_bucket", "query_match_bucket"]
for name, f in zip(NAMES, FEATS):
    emit(f"feat_{name}_by_market", f"""select market, ({f})::text val, count(*) citations, count(distinct page_id) pages,
       count(*) filter (where brand_role = 'self') self_cit, count(*) filter (where brand_role = 'competitor') comp_cit
from ca group by 1,2 order by 1,3 desc""")
for name in ("publisher", "format", "genre", "evidence", "markup", "freshness", "passage_type", "tone", "visual"):
    emit(f"feat_{name}_by_engine", f"select engine, {name}::text val, count(*) citations, count(distinct page_id) pages from ca group by 1,2 order by 1,3 desc")
for name in ("format", "genre", "topic", "publisher", "evidence"):
    emit(f"feat_{name}_by_market_stage", f"select market, stage, {name}::text val, count(*) citations from ca group by 1,2,3 order by 1,2,4 desc")
emit("format_x_publisher", "select market, publisher, format, count(*) citations, count(distinct page_id) pages from ca group by 1,2,3 order by 1,4 desc")
emit("topic_x_format", "select market, topic, format, count(*) citations from ca where topic is not null group by 1,2,3 having count(*) >= 15 order by 1,4 desc")
emit("gap_format_by_market_role", """select market, format, page_language, count(*) filter (where brand_role = 'competitor') comp,
       count(*) filter (where brand_role = 'self') self, count(*) total from ca where format is not null group by 1,2,3 order by 1,4 desc""")
emit("gap_topic_by_market_role", """select market, topic, count(*) filter (where brand_role = 'competitor') comp,
       count(*) filter (where brand_role = 'self') self, count(*) total from ca where topic is not null group by 1,2 order by 1,5 desc""")

# 페이지 단위: 여러 번 인용되는 페이지 vs 한 번 인용되는 페이지
emit("tmp_pg", """create temp table pg as
select page_id, count(*) n, count(distinct response_id) n_resp, count(distinct query_id) n_q, count(distinct engine) n_eng,
       (array_agg(market order by citation_id))[1] market, max(format) format, max(genre) genre, max(topic) topic, max(tone) tone,
       max(evidence) evidence, max(markup) markup, max(visual) visual, max(freshness) freshness, max(publisher) publisher,
       max(page_language) page_language, max(word_count) word_count, max(brand_role) brand_role, max(authority) authority,
       max(page_persona) page_persona, avg(query_match) query_match
from ca where page_id is not null group by 1""")
TIER = "case when n >= 20 then 'd_20+' when n >= 5 then 'c_5-19' when n >= 2 then 'b_2-4' else 'a_1' end"
emit("page_tier", f"select {TIER} tier, count(*) pages, sum(n) citations, round(avg(n_q), 1) avg_queries, round(avg(n_eng), 2) avg_engines from pg group by 1 order by 1")
for f in ("format", "genre", "tone", "evidence", "markup", "visual", "freshness", "publisher", "page_language", "topic", "authority", "page_persona"):
    emit(f"page_tier_{f}", f"select {f}::text val, {TIER} tier, count(*) pages from pg where {f} is not null group by 1,2 order by 1,2")
emit("page_tier_numeric", f"""select {TIER} tier, count(word_count) n_wc, percentile_cont(0.5) within group (order by word_count) med_words,
       round(avg(query_match)::numeric, 3) avg_query_match from pg group by 1 order by 1""")
emit("page_raw_features_by_tier", f"""select {TIER} tier, count(*) pages, round(avg(p.h_count), 1) h, round(avg(p.table_count), 2) tables,
       round(avg(p.stat_count), 1) stats, round(avg(p.quote_count), 1) quotes, round(avg(p.outlink_count), 1) outlinks,
       round(avg(p.img_count), 1) imgs, round(100.0 * avg((cardinality(p.schema_types) > 0)::int), 1) has_schema_pct,
       round(100.0 * avg(p.has_video::int), 1) video_pct, round(100.0 * avg((p.table_count > 0)::int), 1) has_table_pct
from pg join pages p on p.id = pg.page_id where p.http_status = 200 group by 1 order by 1""")
emit("schema_types_top", """select t, count(distinct pg.page_id) pages, sum(pg.n) citations from pg join pages p on p.id = pg.page_id,
       unnest(p.schema_types) t group by 1 order by 3 desc limit 30""")
emit("top_pages", """select market, n, n_q, n_eng, brand_role, format, topic, page_language, pg.word_count, p.url, left(p.title, 90) title from (
  select pg.*, row_number() over (partition by market order by n desc) rk from pg) pg join pages p on p.id = pg.page_id
where rk <= 25 order by market, n desc""")
emit("top_competitor_pages", """select market, n, n_q, format, topic, page_language, pg.word_count, p.url, left(p.title, 90) title from (
  select pg.*, row_number() over (partition by market order by n desc) rk from pg where brand_role = 'competitor') pg
join pages p on p.id = pg.page_id where rk <= 15 order by market, n desc""")

# ---- 6. 인포시즈 자사 페이지 ----
emit("own_pages", """select ca.url, count(*) citations, count(distinct response_id) responses, count(distinct query_id) queries,
       string_agg(distinct engine, ',') engines, max(format) format, max(topic) topic, max(page_language) lang
from ca where brand_role = 'self' group by 1 order by 2 desc limit 40""")
emit("own_by_stage", "select market, stage, count(*) citations, count(distinct response_id) responses from ca where brand_role = 'self' group by 1,2 order by 1,2")
emit("own_by_engine", "select engine, count(*) citations, count(distinct response_id) responses, round(avg(position), 1) avg_pos from ca where brand_role = 'self' group by 1")
emit("own_by_domain", "select domain, count(*) from ca where brand_role = 'self' group by 1 order by 2 desc")
emit("position_by_role", "select market, brand_role, count(*) n, round(avg(position), 2) avg_pos, round(avg(query_match)::numeric, 3) avg_qmatch from ca group by 1,2 order by 1,2")

# ---- 7. 키워드 · fanout ----
emit("keywords_by_market", """select market, canonical, n from (
  select rs.market, k.canonical, count(distinct rs.id) n, row_number() over (partition by rs.market order by count(distinct rs.id) desc) rk
  from analysis.v_response_keyword k join rs on rs.id = k.response_id where k.canonical is not null group by 1,2) x
where rk <= 40 order by market, n desc""")
emit("keywords_when_mentioned", """select k.canonical, count(distinct rs.id) n from analysis.v_response_keyword k join rs on rs.id = k.response_id
where rs.men and k.canonical is not null group by 1 order by 2 desc limit 40""")
emit("fanout_summary", """select rs.engine, count(distinct f.response_id) responses_with_fanout, count(*) fanouts,
       round(count(*) * 1.0 / nullif(count(distinct f.response_id), 0), 2) per_response
from response_fanouts f join rs on rs.id = f.response_id group by 1""")
emit("fanout_samples", """select rs.market, q.query_text seed_query, fq.query_text fanout_query from response_fanouts f
join rs on rs.id = f.response_id join queries q on q.id = rs.query_id join queries fq on fq.id = f.query_id order by random() limit 40""")
emit("fanout_top_terms", """select rs.market, fq.query_text, count(*) n from response_fanouts f join rs on rs.id = f.response_id
join queries fq on fq.id = f.query_id group by 1,2 order by 3 desc limit 40""")
emit("label_coverage", "select * from analysis.v_check_label_coverage order by unit, axis")
emit("citation_coverage", """select engine, count(*) citations, count(page_id) with_page, count(format) labeled, count(distinct response_id) responses
from ca group by rollup(1) order by 1""")

# ---- 8. 추가: 답변 생성률 · 언급을 만든 출처 · 제3자 페이지 ----
emit("answer_rate", f"""select r.engine, q.market, count(*) responses, count(r.response_text) with_answer, count(distinct r.query_id) queries
from responses r join queries q on q.id = r.query_id
where r.batch = %(b)s and r.engine in {ENG} and q.origin = 'seed' and q.is_active group by 1,2 order by 1,2""", P)
emit("cited_domains_when_mentioned", """select ca.market, ca.domain, ca.brand_role, max(ca.publisher) publisher, count(distinct ca.response_id) responses, count(*) citations
from ca join rs on rs.id = ca.response_id where rs.men group by 1,2,3 order by 5 desc limit 50""")
emit("cited_urls_when_mentioned", """select ca.market, ca.url, ca.brand_role, max(ca.format) format, max(ca.entity_focus) focus, count(distinct ca.response_id) responses
from ca join rs on rs.id = ca.response_id where rs.men group by 1,2,3 order by 6 desc limit 50""")
emit("mention_rate_by_own_or_about_cited", """select rs.market,
       exists (select 1 from ca where ca.response_id = rs.id and ca.entity_focus = 'self' and ca.brand_role <> 'self') as third_party_about_infocz_cited,
       rs.own_cited, count(*) n, sum(rs.men::int) mentioned from rs group by 1,2,3 order by 1,2,3""")
emit("pages_about_infocz", """select ca.url, ca.brand_role, max(ca.publisher) publisher, max(ca.format) format, max(ca.page_language) lang,
       count(*) citations, count(distinct ca.response_id) responses, count(distinct ca.query_id) queries
from ca where ca.entity_focus = 'self' group by 1,2 order by 6 desc limit 50""")
emit("focus_x_publisher", """select market, entity_focus, publisher, format, count(*) citations, count(distinct page_id) pages
from ca where entity_focus is not null group by 1,2,3,4 having count(*) >= 30 order by 1,5 desc""")
emit("self_authored_third_party", """select market, brand_role, self_authored, publisher, count(*) citations, count(distinct page_id) pages
from ca where self_authored is not null group by 1,2,3,4 order by 1,5 desc""")
emit("mentions_per_response", """select rs.market, rs.engine, round(avg(x.n), 2) avg_vendors_mentioned from rs
join lateral (select count(*) n from response_mentions m join entities e on e.id = m.entity_id and e.role in ('self','competitor')
              where m.response_id = rs.id) x on true group by 1,2 order by 1,2""")
emit("consistency_citation", """with g as (select ca.query_id, ca.engine, ca.url, count(distinct ca.run_no) runs_cited from ca group by 1,2,3),
t as (select query_id, engine, count(distinct run_no) runs from rs group by 1,2)
select g.engine, t.runs, g.runs_cited, count(*) url_query_pairs from g join t using (query_id, engine) group by 1,2,3 order by 1,2,3""")

out.close()
print("\n완료 →", out_path)
