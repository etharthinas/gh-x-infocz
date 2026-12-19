-- 매일 측정 패널을 DB에서 관리한다 (2026-12-16, Jay: "쿼리를 직접 등록하고 편집하고 할 수 있는 기능").
-- 수집기(collector data/run_panel.py)는 이 표에서 그날 돌릴 질문을 읽고, 대시보드는 dash.panel_w로 가중치를 붙인다.
--
-- 한 행 = 한 질문이 패널에 들어 있던 기간 [since, until). 날짜는 배치 날짜(panel-YYYY-MM-DD).
-- 가중치: 뽑힌 질문(source='select')은 층 전체 질문 수(stratum_n) ÷ 그날 그 층에 들어 있는 질문 수.
--   층의 질문을 빼면 남은 질문의 가중치가 저절로 커진다. 직접 등록한 질문(source='manual')은 가중치 1 (Jay가 "섞어서 계산"을 골랐다).
-- 문장 수정은 새 질문으로 교체: 예전 질문은 until로 끝나고 기록은 남는다.

create table if not exists public.panel_member (
    id         bigserial primary key,
    query_id   int not null references public.queries (id),
    since      date not null,
    until      date,
    source     text not null check (source in ('select', 'manual')),
    stratum    text,               -- select만: 시장|단계|hit/none[|업체·기술 이름]
    stratum_n  float8,             -- select만: 1,601개 중 그 층의 질문 수
    note       text,
    created_at timestamptz not null default now(),
    check (until is null or until > since),
    check (source = 'manual' or (stratum is not null and stratum_n > 0))
);
create index if not exists panel_member_q on public.panel_member (query_id);
-- 같은 질문이 같은 날 두 번 들어가지 않게 (열린 행은 질문마다 하나)
create unique index if not exists panel_member_open on public.panel_member (query_id) where until is null;

-- 다음 수집이 쓰는 배치 날짜: 수집은 매일 03:00 KST(18:00 UTC 전날)에 그날(한국 날짜) 배치로 시작한다.
-- 03:00 KST(수집 시작) 전이면 오늘 배치, 뒤면 내일 배치부터 반영한다.
create or replace function public.panel_next_day() returns date language sql stable as $$
    select case when (now() at time zone 'Asia/Seoul')::time < time '03:00'
                then (now() at time zone 'Asia/Seoul')::date
                else (now() at time zone 'Asia/Seoul')::date + 1 end
$$;

-- 날짜별 질문과 가중치. 10월 기준(baseline-2026-10)은 다음 수집의 패널 가중치를 받는다
create or replace view dash.panel_w as
with d as (select g::date as d from generate_series(date '2026-12-02', public.panel_next_day(), interval '1 day') g),
act as (select m.query_id, m.source, m.stratum, m.stratum_n, d.d
        from public.panel_member m join d on m.since <= d.d and (m.until is null or d.d < m.until)),
w as (select query_id, d,
             case when source = 'manual' then 1::float8
                  else stratum_n / count(*) over (partition by d, source, stratum) end as w
      from act)
select query_id, 'panel-' || to_char(d, 'YYYY-MM-DD') as batch, w from w
union all
select query_id, 'baseline-2026-10', w from w where d = public.panel_next_day();
grant select on dash.panel_w to dash_ro;

-- 화면용 목록 (blog_rw가 읽는다): 지금 패널 + 최근에 뺀 질문
create or replace view blog.panel_queries as
select m.id as member_id, q.id as query_id, q.query_text, q.market, q.awareness_stage as stage, q.language,
       m.source, m.since, m.until, m.note, m.created_at,
       (select w from dash.panel_w pw where pw.query_id = q.id and pw.batch = 'baseline-2026-10' limit 1) as weight,
       -- 뽑힌 질문 중 그 층에 남은 마지막 하나 (빼면 층 전체가 언급률 계산에서 빠진다)
       (m.source = 'select' and m.until is null and (select count(*) from public.panel_member x
            where x.until is null and x.source = 'select' and x.stratum = m.stratum) = 1) as last_in_group
from public.panel_member m join public.queries q on q.id = m.query_id
-- 뺀 질문은 화면에서 뺀 것만 (패널 v1 → v2 교체로 끝난 행, 지금도 측정 중인 질문의 예전 행은 보이지 않는다)
where m.until is null
   or (m.until > public.panel_next_day() - 30 and coalesce(m.note, '') not like 'panel150%'
       and not exists (select 1 from public.panel_member o where o.query_id = m.query_id and o.until is null));
grant select on blog.panel_queries to blog_rw;

-- 질문 등록: 같은 문장의 기존 질문이 있으면 다시 쓴다. 이미 패널에 있으면 오류.
create or replace function blog.panel_add(p_text text, p_market text, p_stage text, p_note text default null)
returns int language plpgsql security definer set search_path = public as $$
declare qid int; lang text; d date := panel_next_day();
begin
    p_text := btrim(regexp_replace(p_text, '\s+', ' ', 'g'));
    if length(p_text) < 5 or length(p_text) > 500 then raise exception '질문은 5~500자로 써 주세요'; end if;
    if p_market not in ('kr_ax', 'kr_security', 'us_security') then raise exception 'bad market'; end if;
    if p_stage not in ('problem', 'tech_name', 'tech_detail', 'vendor') then raise exception 'bad stage'; end if;
    lang := case when p_text ~ '[가-힣]' then 'ko' else 'en' end;
    select id into qid from queries where query_text = p_text and parent_query_id is null and origin = 'seed';
    if qid is null then
        insert into queries (query_text, language, origin, market, industry, awareness_stage, anchor_type, constraint_type,
                             persona, template, notes, is_active)
        values (p_text, lang, 'seed', p_market::market, 'general'::industry, p_stage::awareness_stage, 'general'::anchor_type,
                'none'::constraint_type, 'practitioner', 'manual',
                '대시보드에서 직접 등록', true)
        returning id into qid;
    end if;
    if exists (select 1 from panel_member where query_id = qid and (until is null or until > d)) then
        raise exception '이미 측정 중인 질문이에요';
    end if;
    -- 같은 날 빼고 다시 넣으면 뺀 행을 되살린다
    update panel_member set until = null where query_id = qid and until = d;
    if not found then
        insert into panel_member (query_id, since, source, note) values (qid, d, 'manual', p_note);
    end if;
    return qid;
end $$;

-- 질문 빼기: 다음 수집부터 돌리지 않는다. 아직 한 번도 안 돌았으면 행을 지운다.
create or replace function blog.panel_remove(p_query_id int) returns void language plpgsql security definer set search_path = public as $$
declare d date := panel_next_day();
begin
    delete from panel_member where query_id = p_query_id and until is null and since >= d;
    if found then return; end if;
    update panel_member set until = d where query_id = p_query_id and until is null;
    if not found then raise exception '측정 중인 질문이 아니에요'; end if;
end $$;

-- 문장 수정 = 새 질문으로 교체. 시장·단계는 바꿀 수 있다.
create or replace function blog.panel_edit(p_query_id int, p_text text, p_market text, p_stage text)
returns int language plpgsql security definer set search_path = public as $$
declare qid int;
begin
    perform blog.panel_remove(p_query_id);
    qid := blog.panel_add(p_text, p_market, p_stage, '수정 전 질문 ' || p_query_id);
    return qid;
end $$;

revoke all on function blog.panel_add(text, text, text, text), blog.panel_remove(int), blog.panel_edit(int, text, text, text) from public;
grant execute on function blog.panel_add(text, text, text, text), blog.panel_remove(int), blog.panel_edit(int, text, text, text) to blog_rw;
grant execute on function public.panel_next_day() to blog_rw, dash_ro;

-- 패널 응답 원문(raw)은 30일만 둔다 (2026-12-19, Jay). 인용·fanout·언급은 각 표에 남고, raw에서는 작은 값 세 개만 남긴다.
-- 베이스라인 raw는 2026-12-19에 같은 방식으로 비웠고, 원본은 collector ~/db-backup-20261219/에 있다.
create or replace function public.prune_panel_raw() returns int language sql as $$
    with u as (
        update responses
           set raw = jsonb_strip_nulls(jsonb_build_object('answer_present', raw->'answer_present',
                                                          'page_url', raw->'page_url', 'elapsed_s', raw->'elapsed_s'))
         where batch like 'panel-%' and executed_at < now() - interval '30 days'
           and (raw ? 'extra' or raw ? 'captured' or raw ? 'artifacts')
        returning 1)
    select count(*)::int from u
$$;
select cron.unschedule(jobid) from cron.job where jobname = 'prune-panel-raw';
select cron.schedule('prune-panel-raw', '20 4 * * *', 'select public.prune_panel_raw()');
