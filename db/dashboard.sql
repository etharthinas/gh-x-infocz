-- 대시보드(dashboard/)가 읽는 평탄화 테이블. analysis.sql 다음에 적용. 멱등(매번 다시 만든다).
--   dash.response_fact  응답 1행: 쿼리 축 + 응답 라벨 + 인포시즈 언급·자사 인용
--   dash.citation_fact  인용 1행: response_fact 열 + 페이지·도메인·인용 축
-- 원본 뷰(v_citation_analysis)는 lateral 조인이 많아 집계마다 돌리면 느리다. 그래서 머티리얼라이즈하고
-- pg_cron으로 매시 새로 고친다 (아래). 수동: select dash.refresh();
-- 읽기 전용 계정 dash_ro(대시보드 배포용)는 이 파일 밖에서 한 번 만든다 (dashboard/README.md).

create schema if not exists dash;

drop view if exists dash.response_detail, dash.citation_detail, dash.mention_detail, dash.brand_mention, dash.query_dim;
drop materialized view if exists dash.citation_fact;
drop materialized view if exists dash.response_fact;

create materialized view dash.response_fact as
select r.id as response_id, r.batch, r.engine, r.run_no, r.query_id, r.executed_at,
       q.market::text, q.industry::text, q.awareness_stage::text as stage, q.anchor_type::text as anchor,
       q.constraint_type::text as cons, q.language as lang, q.persona,
       coalesce(r.infocz_mentioned, false) as mentioned, r.infocz_rank,
       exists (select 1 from citations c where c.response_id = r.id and c.is_infocz) as own_cited,
       (select count(*) from citations c where c.response_id = r.id)::int as n_cit,
       rl.answer_form, rl.overall_sentiment,
       case when rd.response_id is null then null else coalesce(rd.answer_dominance, 'no_competitor') end as dominance,
       sm.stance as self_stance, sm.sentiment as self_sentiment,
       coalesce(r.accuracy, rl.accuracy_pred) as accuracy
from responses r
join queries q on q.id = r.query_id
left join lateral (
    select x.answer_form, x.overall_sentiment, x.accuracy_pred from response_labels x
    where x.response_id = r.id order by x.labeled_at desc limit 1
) rl on true
left join analysis.response_label rd on rd.response_id = r.id
left join lateral (
    select m.stance, m.sentiment from response_mentions m join entities e on e.id = m.entity_id and e.role = 'self'
    where m.response_id = r.id order by m.rank nulls last limit 1
) sm on true
where r.engine in ('chatgpt', 'gemini', 'claude', 'naver_ai_briefing', 'google_aio')
  and r.batch not like 'dryrun%' and r.batch not like 'excluded%' and r.batch not like 'invalid%'
  and q.origin = 'seed' and q.is_active and r.response_text is not null;

create unique index on dash.response_fact (response_id);

create materialized view dash.citation_fact as
select v.citation_id, v.position, v.domain, (v.brand_role = 'self') as is_infocz,
       f.*,
       v.genre, v.format, v.topic, v.page_industry, v.page_persona, v.tone, v.evidence, v.markup, v.visual,
       case when v.page_language in ('ko', 'en') then v.page_language
            when split_part(lower(v.page_language), '-', 1) in ('ko', 'en') then split_part(lower(v.page_language), '-', 1)
            when v.page_language is null then null else 'other' end as page_language,
       v.freshness,
       case when v.word_count is null then null when v.word_count < 500 then 'lt500' when v.word_count < 1500 then '500_1500'
            when v.word_count < 3000 then '1500_3000' else 'ge3000' end as length,
       v.entity_focus, v.self_authored::text as self_authored, v.publisher, v.brand_role, v.authority, v.passage_type,
       v.lang_match,
       case when v.query_match is null then null when v.query_match < 0.2 then 'low' when v.query_match < 0.5 then 'mid'
            else 'high' end as query_match
from analysis.v_citation_analysis v
join dash.response_fact f on f.response_id = v.response_id;

create unique index on dash.citation_fact (citation_id);
create index on dash.citation_fact (response_id);

create or replace function dash.refresh() returns void language sql as $$
    refresh materialized view concurrently dash.response_fact;
    refresh materialized view concurrently dash.citation_fact;
$$;

-- 매시 새로 고침 (pg_cron 확장이 켜져 있을 때만)
do $$ begin
    if exists (select 1 from pg_extension where extname = 'pg_cron') then
        perform cron.schedule('dash-refresh', '7 * * * *', 'set statement_timeout = 0; select dash.refresh()');  -- 새로 고침에 약 2분
    end if;
end $$;

-- 사례 상세용 뷰. 뷰는 소유자(postgres) 권한으로 읽으므로 dash_ro는 public 테이블(RLS)에 직접 권한이 없어도 된다.
create or replace view dash.response_detail as
select r.id as response_id, q.query_text, r.model, r.executed_at, r.response_text
from responses r join queries q on q.id = r.query_id
where r.id in (select response_id from dash.response_fact);

create or replace view dash.citation_detail as
select c.response_id, c.position, c.url, c.title, c.domain, c.is_infocz
from citations c where c.response_id in (select response_id from dash.response_fact);

create or replace view dash.mention_detail as
select m.response_id, e.name, e.role::text as role, m.rank, m.sentiment, m.stance
from response_mentions m join entities e on e.id = m.entity_id
where m.response_id in (select response_id from dash.response_fact);

-- 개요·프롬프트 화면용: 인포시즈·경쟁사 언급 (경쟁 구도, 점유율) / 질문 원문
create or replace view dash.brand_mention as
select m.response_id, e.name, e.role::text as role, m.rank, m.sentiment
from response_mentions m join entities e on e.id = m.entity_id
where e.role in ('self', 'competitor') and m.response_id in (select response_id from dash.response_fact);

create or replace view dash.query_dim as
select q.id as query_id, q.query_text from queries q where q.id in (select query_id from dash.response_fact);

-- 읽기 전용 계정 권한 (계정이 있을 때만)
do $$ begin
    if exists (select 1 from pg_roles where rolname = 'dash_ro') then
        grant usage on schema dash to dash_ro;
        grant select on all tables in schema dash to dash_ro;
    end if;
end $$;
