-- 대시보드(dashboard/)가 읽는 평탄화 테이블. analysis.sql 다음에 적용. 멱등(매번 다시 만든다).
--   dash.response_fact  응답 1행: 쿼리 축 + 응답 라벨 + 인포시즈 언급·자사 인용
--   dash.citation_fact  인용 1행: response_fact 열 + 페이지·도메인·인용 축
-- 원본 뷰(v_citation_analysis)는 lateral 조인이 많아 집계마다 돌리면 느리다. 그래서 머티리얼라이즈하고
-- pg_cron으로 매시 새로 고친다 (아래). 수동: select dash.refresh();
-- 읽기 전용 계정 dash_ro(대시보드 배포용)는 이 파일 밖에서 한 번 만든다 (dashboard/README.md).

create schema if not exists dash;

drop materialized view if exists dash.gap_daily;
drop materialized view if exists dash.citation_daily;
drop view if exists dash.panel_recent;
drop materialized view if exists dash.gap;
drop view if exists dash.response_detail, dash.citation_detail, dash.mention_detail, dash.brand_mention, dash.query_dim, dash.response_search;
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

-- 기회 찾기·주제 제안: 응답이 많고 인포시즈 언급이 적은 질문군(시장 × 단계 × 인용 페이지 주제) 상위 15개 +
-- 대표 도메인·질의. 매일 측정(panel-*)은 뺀다. 한 번 계산에 약 5초라 머티리얼라이즈하고 dash.refresh()에서 같이 새로 고친다
create materialized view dash.gap as
with seg as (
  select market, stage, topic, count(distinct response_id)::int as responses,
         (count(distinct response_id) filter (where mentioned))::float8 / count(distinct response_id) as mention_rate
  from dash.citation_fact
  where topic is not null and topic not in ('brand', 'other') and batch not like 'panel-%'
  group by 1, 2, 3 having count(distinct response_id) >= 50
  order by count(distinct response_id) * (1 - (count(distinct response_id) filter (where mentioned))::float8 / count(distinct response_id)) desc
  limit 15),
dom as (
  select market, stage, topic, domain, row_number() over (partition by market, stage, topic order by count(*) desc) rk
  from dash.citation_fact join seg using (market, stage, topic)
  where coalesce(brand_role, 'none') <> 'self' and batch not like 'panel-%' group by 1, 2, 3, 4),
qry as (
  select c.market, c.stage, c.topic, d.query_text,
         row_number() over (partition by c.market, c.stage, c.topic order by count(*) desc) rk
  from dash.citation_fact c join seg using (market, stage, topic) join dash.query_dim d using (query_id)
  where c.batch not like 'panel-%' group by 1, 2, 3, 4)
select s.*,
  (select array_agg(domain order by rk) from dom where (dom.market, dom.stage, dom.topic) = (s.market, s.stage, s.topic) and rk <= 5) as top_domains,
  (select array_agg(query_text order by rk) from qry where (qry.market, qry.stage, qry.topic) = (s.market, s.stage, s.topic) and rk <= 4) as sample_queries
from seg s order by s.responses * (1 - s.mention_rate) desc;
create unique index on dash.gap (market, stage, topic);

-- dash.refresh()는 아래 매일 측정 질문군을 만든 뒤에 정의한다

-- 수집 점검(변화 추적 화면): 답변마다 엔진이 날린 하위 검색어 수. 0이 이어지면 검색 결과를 못 읽고 있다는 뜻
create or replace view dash.response_search as
select f.response_id, count(*)::int as fanouts
from response_fanouts f where f.response_id in (select response_id from dash.response_fact) group by 1;

-- 블로그 키워드 근거(dashboard/lib/blog/keywords.ts): 질문군(시장 × 단계 × 인용 페이지 주제)별로 엔진이 팬아웃 검색에
-- 덧붙인 용어(질문 원문에 없는 단어·인접 두 단어)와 그 근거 수치. 2개 이상 질문에서 나온 용어만.
--   seeds/gap_seeds  용어가 나온 질문 수 / 질문군 질문 수 (질문의 인용 페이지 주제 비중 30% 이상이면 그 질문군)
--   comp_searches/self_searches  그 용어가 든 팬아웃 검색 중 결과에 경쟁사/인포시즈 페이지가 있던 수
--   kw_pages, variant, variant_share  질문군 인용 페이지 중 같은 대표 키워드를 가진 페이지 수, 가장 많이 인용된 표기(같은 문자 체계)와 비중
--   brand  용어의 단어(또는 인용 표기)가 자사·경쟁사 이름/별칭이거나 답변에서 뽑힌 미등록 업체면 self/competitor
-- 팬아웃(analysis.v_fanout_use)은 측정 회차마다 들어오므로 매일 새로 고친다(약 1~2분). 수동: select dash.refresh_gap_term();
-- 한 쿼리(머티리얼라이즈드 뷰)로 합치면 계획이 커져 DB가 재시작된 적이 있어 임시 테이블로 단계를 나눈다.
create table if not exists dash.gap_term (
    market text, stage text, topic text, term text,
    seeds int, responses int, fanouts int, example text, comp_searches int, self_searches int,
    gap_seeds int, gap_responses int, gap_pages int, kw_pages int, variant text, variant_share numeric, brand text,
    primary key (market, stage, topic, term)
);

-- analysis.fanout_result(검색 결과 URL 30만 행, 83MB)를 검색별 노출 여부로 줄인 표. 원본 백업: collector ~/db-backup-20261219/
create table if not exists analysis.fanout_hit (
    response_id bigint not null,
    fanout_id   bigint not null,
    comp        boolean,
    self        boolean,
    primary key (response_id, fanout_id)
);
alter table analysis.fanout_hit enable row level security;

create or replace function dash.refresh_gap_term() returns void language plpgsql as $$
begin
    drop table if exists pg_temp.gt_seed, pg_temp.gt_fu, pg_temp.gt_term, pg_temp.gt_fr, pg_temp.gt_agg, pg_temp.gt_tk, pg_temp.gt_pk;
    create temp table gt_seed on commit drop as
    with qt as (
        select market, stage, query_id, topic, count(*)::float8 / sum(count(*)) over (partition by query_id) as share
        from dash.citation_fact where topic is not null and topic not in ('brand', 'other')
        group by 1, 2, 3, 4)
    select market, stage, topic, query_id from qt where share >= 0.3;

    create temp table gt_fu on commit drop as
    select u.seed_id as query_id, u.response_id, u.fanout_id, u.fanout_text, lower(q.query_text) as seed_text,
           regexp_split_to_array(lower(u.fanout_text), '[[:space:],?·/()"“”:]+') as w
    from analysis.v_fanout_use u join public.queries q on q.id = u.seed_id
    where u.response_id in (select response_id from dash.response_fact);

    -- 질문 원문에 없는 단어, 그리고 그런 단어가 하나라도 든 인접 두 단어
    create temp table gt_term on commit drop as
    select distinct fu.query_id, fu.response_id, fu.fanout_id, fu.fanout_text, x.term
    from gt_fu fu, lateral (
        select fu.w[i] as term from generate_subscripts(fu.w, 1) i where position(fu.w[i] in fu.seed_text) = 0
        union all
        select fu.w[i] || ' ' || fu.w[i + 1] from generate_subscripts(fu.w, 1) i
        where i < cardinality(fu.w) and length(fu.w[i]) > 1 and length(fu.w[i + 1]) > 1
          and (position(fu.w[i] in fu.seed_text) = 0 or position(fu.w[i + 1] in fu.seed_text) = 0)) x
    where length(x.term) > 1 and x.term ~ '[[:alnum:]]';

    -- 베이스라인 fanout 검색 결과는 analysis.fanout_hit에 (검색별 경쟁사·인포시즈 노출)로만 남아 있다 (2026-12-19, 용량)
    create temp table gt_fr on commit drop as
    select h.response_id, h.fanout_id, h.comp, h.self
    from analysis.fanout_hit h where h.response_id in (select response_id from gt_fu);

    create temp table gt_agg on commit drop as
    select s.market, s.stage, s.topic, t.term,
           count(distinct t.query_id)::int as seeds, count(distinct t.response_id)::int as responses,
           count(distinct t.fanout_id)::int as fanouts, mode() within group (order by t.fanout_text) as example,
           (count(*) filter (where fr.comp))::int as comp_searches, (count(*) filter (where fr.self))::int as self_searches
    from gt_seed s join gt_term t using (query_id) left join gt_fr fr using (response_id, fanout_id)
    group by 1, 2, 3, 4 having count(distinct t.query_id) >= 2;

    create temp table gt_tk on commit drop as
    select distinct on (a.term) a.term, al.keyword_id from (select distinct term from gt_agg) a
    join analysis.keyword_alias al on al.alias_key = analysis.keyword_key(a.term) order by a.term;

    create temp table gt_pk on commit drop as
    select c.market, c.stage, c.topic, x.keyword_id, x.raw as variant, x.raw ~ '[가-힣]' as hangul,
           count(distinct ci.page_id)::int as pages, count(*)::int as citations
    from dash.citation_fact c join public.citations ci on ci.id = c.citation_id
    join analysis.page_label l on l.page_id = ci.page_id
    cross join lateral (select k.raw, al.keyword_id from unnest(l.topic_keywords) k(raw)
                        join analysis.keyword_alias al on al.alias_key = analysis.keyword_key(k.raw)
                        where al.keyword_id in (select keyword_id from gt_tk)) x
    group by 1, 2, 3, 4, 5;

    truncate dash.gap_term;
    insert into dash.gap_term
    with gs as (
        select s.market, s.stage, s.topic, count(distinct s.query_id)::int as gap_seeds, count(distinct fu.response_id)::int as gap_responses
        from gt_seed s join gt_fu fu using (query_id) group by 1, 2, 3),
    gp as (
        select c.market, c.stage, c.topic, count(distinct ci.page_id)::int as gap_pages
        from dash.citation_fact c join public.citations ci on ci.id = c.citation_id group by 1, 2, 3),
    pkv as (
        select distinct on (market, stage, topic, keyword_id, hangul) market, stage, topic, keyword_id, hangul, variant,
               (sum(pages) over w)::int as kw_pages, round(citations::numeric / sum(citations) over w, 3) as variant_share
        from gt_pk window w as (partition by market, stage, topic, keyword_id, hangul)
        order by market, stage, topic, keyword_id, hangul, citations desc),
    brand as (
        select analysis.keyword_key(n) as key, bool_or(e.role = 'self') as self
        from public.entities e, lateral unnest(array_append(e.aliases, e.name)) n0(n0),
             lateral unnest(array[n0, split_part(n0, ' ', 1)]) n(n)
        where e.role in ('self', 'competitor') group by 1
        union  -- 답변에서 뽑힌 미등록 업체(3개 이상 질문)
        select key, false from analysis.v_vendor_candidates where queries >= 3
          and key not in (select analysis.keyword_key(n) from public.entities e, unnest(array_append(e.aliases, e.name)) n where e.role = 'self')),
    tb as (
        select t.term, case when bool_or(b.self) then 'self' else 'competitor' end as brand
        from (select distinct term from gt_agg) t
        cross join lateral unnest(string_to_array(t.term, ' ')) w(w)
        join brand b on b.key = analysis.keyword_key(w.w) group by 1)
    select a.market, a.stage, a.topic, a.term, a.seeds, a.responses, a.fanouts, a.example, a.comp_searches, a.self_searches,
           gs.gap_seeds, gs.gap_responses, gp.gap_pages, v.kw_pages, v.variant, v.variant_share,
           coalesce(tb.brand, case bv.self when true then 'self' when false then 'competitor' end) as brand
    from gt_agg a
    join gs using (market, stage, topic)
    join gp using (market, stage, topic)
    left join gt_tk k using (term)
    left join pkv v on (v.market, v.stage, v.topic, v.keyword_id) = (a.market, a.stage, a.topic, k.keyword_id) and v.hangul = (a.term ~ '[가-힣]')
    left join tb using (term)
    left join lateral (select bool_or(b.self) as self from brand b where b.key = analysis.keyword_key(v.variant)) bv on true;
end $$;

select dash.refresh_gap_term();

do $$ begin
    if exists (select 1 from pg_extension where extname = 'pg_cron') then
        perform cron.schedule('dash-gap-term', '37 3 * * *', 'set statement_timeout = 0; select dash.refresh_gap_term()');
    end if;
end $$;

-- 매일 측정 기준 기회 찾기·주제 제안 (2026-12-16, Jay: "추천 주제는 매일 측정 기준으로").
-- db/panel.sql(dash.panel_w) 다음에 적용한다. 창은 다 모은 최근 7일(그날 패널 질문의 90% 이상 답한 날), Claude만.
-- 비율은 패널 가중치(dash.panel_w)로 1,601개 전체 질문 기준으로 환산하고, 개수(답변·놓친 답변)는 실제 개수다.
--   dash.panel_recent    최근 7일 배치 목록 (뷰, 읽을 때 계산)
--   dash.citation_daily  그 7일 Claude 답변의 인용 1행. 패널 인용은 페이지 수집·라벨 전이라 page_id가 비어 있어
--                        주소로 pages를 찾아(끝 / 차이 허용) 페이지 주제를 붙이고, 못 찾으면 도메인의 주된 주제
--                        (라벨된 페이지 3개 이상, 한 주제가 50% 이상)를 쓴다. 12/9~12/15: 인용 5,037개 중 3,250개(65%)에 주제.
--   dash.gap_daily       질문군(시장 × 단계 × 인용 페이지 주제): 답변 14개(질문 2개 × 7일) 이상, 질문 2개 이상
--   dash.gap_term_daily  질문군별 키워드 후보. dash.gap_term과 같은 방식으로 이 7일 답변의 팬아웃 검색어에서 뽑는다 (dash.refresh()가 같이 새로 고침)
create view dash.panel_recent as
with n as (select batch, count(*) as n from dash.panel_w where batch like 'panel-%' group by 1)
select f.batch from dash.response_fact f join n using (batch)
where f.batch like 'panel-%' and f.engine = 'claude'
group by f.batch, n.n having count(distinct f.query_id) >= 0.9 * n.n
order by 1 desc limit 7;

create materialized view dash.citation_daily as
with r as (
    select f.response_id, f.batch, f.query_id, f.market, f.stage, f.mentioned, coalesce(w.w, 1) as w
    from dash.response_fact f join dash.panel_recent using (batch) left join dash.panel_w w using (query_id, batch)
    where f.engine = 'claude'),
dt as (
    select domain, topic from (
        select p.domain, l.topic, count(*) as n, count(*)::float8 / sum(count(*)) over (partition by p.domain) as share,
               row_number() over (partition by p.domain order by count(*) desc, l.topic) as rk
        from public.pages p join analysis.page_label l on l.page_id = p.id where l.topic is not null group by 1, 2) x
    where rk = 1 and n >= 3 and share >= 0.5)
select ci.id as citation_id, r.*, ci.url, ci.domain, ci.fanout_query_id, pg.page_id,
       coalesce(l.topic, dt.topic) as topic, l.topic_keywords,
       coalesce(case when ci.is_infocz then 'self' end,
                (select e.role::text from public.entities e where e.id = ci.entity_id),
                (select e.role::text from public.entities e where exists (
                    select 1 from unnest(e.domains) d(d) where ci.domain = lower(d.d) or ci.domain like '%.' || lower(d.d)) order by e.id limit 1),
                dl.brand_role, 'none') as brand_role
from r join public.citations ci on ci.response_id = r.response_id
left join lateral (select p.id as page_id from public.pages p where p.url in (ci.url, ci.url || '/', rtrim(ci.url, '/')) limit 1) pg on true
left join analysis.page_label l on l.page_id = pg.page_id
left join dt on dt.domain = ci.domain
left join analysis.domain_label dl on dl.domain = ci.domain;
create unique index on dash.citation_daily (citation_id);

create materialized view dash.gap_daily as
with r as (
    select distinct response_id, query_id, market, stage, topic, mentioned, w
    from dash.citation_daily where topic is not null and topic not in ('brand', 'other')),
seg as (
    select market, stage, topic, count(*)::int as responses, (count(*) filter (where not mentioned))::int as missed,
           count(distinct query_id)::int as queries,
           coalesce(sum(w) filter (where mentioned), 0) / sum(w) as mention_rate
    from r group by 1, 2, 3 having count(*) >= 14 and count(distinct query_id) >= 2),
dom as (
    select market, stage, topic, domain, row_number() over (partition by market, stage, topic order by count(*) desc, domain) as rk
    from dash.citation_daily join seg using (market, stage, topic) where brand_role <> 'self' group by 1, 2, 3, 4),
qry as (
    select r.market, r.stage, r.topic, q.query_text,
           row_number() over (partition by r.market, r.stage, r.topic
                              order by count(*) filter (where not r.mentioned) desc, count(*) desc, q.query_text) as rk
    from r join seg using (market, stage, topic) join public.queries q on q.id = r.query_id group by 1, 2, 3, 4)
select s.*,
  (select array_agg(domain order by rk) from dom where (dom.market, dom.stage, dom.topic) = (s.market, s.stage, s.topic) and rk <= 5) as top_domains,
  (select array_agg(query_text order by rk) from qry where (qry.market, qry.stage, qry.topic) = (s.market, s.stage, s.topic) and rk <= 4) as sample_queries
from seg s order by s.missed desc, s.responses desc;
create unique index on dash.gap_daily (market, stage, topic);

-- 키워드 후보: refresh_gap_term과 같은 계산을 이 7일 답변에만. 패널은 analysis.fanout_result가 없어
-- 경쟁사/인포시즈 노출은 팬아웃에 연결된 인용(citations.fanout_query_id)의 업체 역할로 센다
create table if not exists dash.gap_term_daily (like dash.gap_term including all);

create or replace function dash.refresh_gap_term_daily() returns void language plpgsql as $$
begin
    drop table if exists pg_temp.gd_seed, pg_temp.gd_fu, pg_temp.gd_term, pg_temp.gd_fr, pg_temp.gd_agg, pg_temp.gd_tk, pg_temp.gd_pk;
    create temp table gd_seed on commit drop as
    with qt as (
        select market, stage, query_id, topic, count(*)::float8 / sum(count(*)) over (partition by query_id) as share
        from dash.citation_daily where topic is not null and topic not in ('brand', 'other')
        group by 1, 2, 3, 4)
    select market, stage, topic, query_id from qt where share >= 0.3;

    create temp table gd_fu on commit drop as
    select u.seed_id as query_id, u.response_id, u.fanout_id, u.fanout_text, lower(q.query_text) as seed_text,
           regexp_split_to_array(lower(u.fanout_text), '[[:space:],?·/()"“”:]+') as w
    from analysis.v_fanout_use u join public.queries q on q.id = u.seed_id
    where u.response_id in (select response_id from dash.response_fact join dash.panel_recent using (batch) where engine = 'claude');

    create temp table gd_term on commit drop as
    select distinct fu.query_id, fu.response_id, fu.fanout_id, fu.fanout_text, x.term
    from gd_fu fu, lateral (
        select fu.w[i] as term from generate_subscripts(fu.w, 1) i where position(fu.w[i] in fu.seed_text) = 0
        union all
        select fu.w[i] || ' ' || fu.w[i + 1] from generate_subscripts(fu.w, 1) i
        where i < cardinality(fu.w) and length(fu.w[i]) > 1 and length(fu.w[i + 1]) > 1
          and (position(fu.w[i] in fu.seed_text) = 0 or position(fu.w[i + 1] in fu.seed_text) = 0)) x
    where length(x.term) > 1 and x.term ~ '[[:alnum:]]';

    create temp table gd_fr on commit drop as
    select response_id, fanout_query_id as fanout_id, bool_or(brand_role = 'competitor') as comp, bool_or(brand_role = 'self') as self
    from dash.citation_daily where fanout_query_id is not null group by 1, 2;

    create temp table gd_agg on commit drop as
    select s.market, s.stage, s.topic, t.term,
           count(distinct t.query_id)::int as seeds, count(distinct t.response_id)::int as responses,
           count(distinct t.fanout_id)::int as fanouts, mode() within group (order by t.fanout_text) as example,
           (count(*) filter (where fr.comp))::int as comp_searches, (count(*) filter (where fr.self))::int as self_searches
    from gd_seed s join gd_term t using (query_id) left join gd_fr fr using (response_id, fanout_id)
    group by 1, 2, 3, 4 having count(distinct t.query_id) >= 2;

    create temp table gd_tk on commit drop as
    select distinct on (a.term) a.term, al.keyword_id from (select distinct term from gd_agg) a
    join analysis.keyword_alias al on al.alias_key = analysis.keyword_key(a.term) order by a.term;

    create temp table gd_pk on commit drop as
    select c.market, c.stage, c.topic, x.keyword_id, x.raw as variant, x.raw ~ '[가-힣]' as hangul,
           count(distinct c.page_id)::int as pages, count(*)::int as citations
    from dash.citation_daily c
    cross join lateral (select k.raw, al.keyword_id from unnest(c.topic_keywords) k(raw)
                        join analysis.keyword_alias al on al.alias_key = analysis.keyword_key(k.raw)
                        where al.keyword_id in (select keyword_id from gd_tk)) x
    where c.topic is not null
    group by 1, 2, 3, 4, 5;

    truncate dash.gap_term_daily;
    insert into dash.gap_term_daily
    with gs as (
        select s.market, s.stage, s.topic, count(distinct s.query_id)::int as gap_seeds, count(distinct fu.response_id)::int as gap_responses
        from gd_seed s join gd_fu fu using (query_id) group by 1, 2, 3),
    gp as (
        select market, stage, topic, count(distinct coalesce(page_id::text, url))::int as gap_pages
        from dash.citation_daily where topic is not null group by 1, 2, 3),
    pkv as (
        select distinct on (market, stage, topic, keyword_id, hangul) market, stage, topic, keyword_id, hangul, variant,
               (sum(pages) over w)::int as kw_pages, round(citations::numeric / sum(citations) over w, 3) as variant_share
        from gd_pk window w as (partition by market, stage, topic, keyword_id, hangul)
        order by market, stage, topic, keyword_id, hangul, citations desc),
    brand as (
        select analysis.keyword_key(n) as key, bool_or(e.role = 'self') as self
        from public.entities e, lateral unnest(array_append(e.aliases, e.name)) n0(n0),
             lateral unnest(array[n0, split_part(n0, ' ', 1)]) n(n)
        where e.role in ('self', 'competitor') group by 1
        union
        select key, false from analysis.v_vendor_candidates where queries >= 3
          and key not in (select analysis.keyword_key(n) from public.entities e, unnest(array_append(e.aliases, e.name)) n where e.role = 'self')),
    tb as (
        select t.term, case when bool_or(b.self) then 'self' else 'competitor' end as brand
        from (select distinct term from gd_agg) t
        cross join lateral unnest(string_to_array(t.term, ' ')) w(w)
        join brand b on b.key = analysis.keyword_key(w.w) group by 1)
    select a.market, a.stage, a.topic, a.term, a.seeds, a.responses, a.fanouts, a.example, a.comp_searches, a.self_searches,
           gs.gap_seeds, gs.gap_responses, gp.gap_pages, v.kw_pages, v.variant, v.variant_share,
           coalesce(tb.brand, case bv.self when true then 'self' when false then 'competitor' end) as brand
    from gd_agg a
    join gs using (market, stage, topic)
    join gp using (market, stage, topic)
    left join gd_tk k using (term)
    left join pkv v on (v.market, v.stage, v.topic, v.keyword_id) = (a.market, a.stage, a.topic, k.keyword_id) and v.hangul = (a.term ~ '[가-힣]')
    left join tb using (term)
    left join lateral (select bool_or(b.self) as self from brand b where b.key = analysis.keyword_key(v.variant)) bv on true;
end $$;

select dash.refresh_gap_term_daily();

-- plpgsql: db/competitors.sql의 재검색 큐가 없어도(적용 전) 돌게 한다
create or replace function dash.refresh() returns void language plpgsql as $$
begin
    -- 설정 > 경쟁사에서 넣거나 별칭을 더한 업체를 지난 답변 전체에서 다시 찾는다 (db/competitors.sql, 업체 하나에 약 20초)
    if to_regproc('public.entity_rematch_pending') is not null then perform public.entity_rematch_pending(); end if;
    refresh materialized view concurrently dash.response_fact;
    refresh materialized view concurrently dash.citation_fact;
    refresh materialized view concurrently dash.gap;
    -- 매일 측정 기회 찾기: 최근 7일 인용 → 질문군 → 키워드 후보 (12/16 약 10초)
    refresh materialized view concurrently dash.citation_daily;
    refresh materialized view concurrently dash.gap_daily;
    perform dash.refresh_gap_term_daily();
    -- 새로 고침은 자동 analyze 기준(행의 10%)에 못 미쳐 통계가 낡는다. 12/16: 통계에 매일 측정(panel-*)이 없어
    -- 플래너가 패널 행을 1행으로 잡고 중첩 루프를 골라 현황 쿼리가 1~3초 걸렸다
    analyze dash.response_fact;
    analyze dash.citation_fact;
end $$;

-- 업체 페이지: 엔티티 목록(이름·역할·도메인·메모). 대시보드 계정은 public.entities를 직접 못 읽어서 dash에 뷰로 연다
-- tracked: 설정 > 경쟁사의 추적 (db/competitors.sql)
alter table public.entities add column if not exists tracked boolean not null default false;
create or replace view dash.entity as
select id, name, role::text as role, aliases, domains, markets::text[] as markets, notes, tracked from entities;

-- 읽기 전용 계정 권한 (계정이 있을 때만)
do $$ begin
    if exists (select 1 from pg_roles where rolname = 'dash_ro') then
        grant usage on schema dash to dash_ro;
        grant select on all tables in schema dash to dash_ro;
    end if;
end $$;
