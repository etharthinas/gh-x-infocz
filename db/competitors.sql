-- 경쟁사 직접 등록과 추적 (2026-12-17, Jay: "경쟁사를 명시적으로 지정해서 추가하고 같이 트래킹할 수 있는 기능").
-- 설정 > 경쟁사(/competitors)가 blog_rw 계정으로 blog.competitor_* 함수를 부른다. 멱등. db/dashboard.sql 다음에 적용한다.
--
-- 추적(tracked) = 현황 > 브랜드별 언급률에 늘 보이는 경쟁사 (상위 9개에 못 들어도). 경쟁사를 빼는 대신 추적을 끈다: 지난 언급 기록은 남는다.
-- 언급 찾기: 수집기(crawler/entities.py EntityMatcher)는 실행마다 entities 표를 읽으므로 새 경쟁사는 다음 수집부터 저절로 잡힌다.
-- 지난 답변은 여기서 같은 규칙으로 다시 찾는다 (entity_term_pos = _term_pattern):
--   한글 등 ASCII가 아닌 이름은 그냥 부분 일치, ASCII 이름은 앞뒤가 영문·숫자가 아닐 때만, 대소문자 무시
--   (단 4자 이하 대문자 약어 KT, E8, AIP는 대소문자 구분).
-- 순위는 인포시즈와 경쟁사만, 답변에서 처음 나온 위치 순 (같으면 id 순). 새 언급이 생긴 답변은 순위를 다시 매기고
-- responses.infocz_rank도 고친다. 12/17 확인: 패널 답변 2,299개와 베이스라인 1/20 표본에서 지금 기록(언급 10,409행, 순위)과 하나도 안 다르다.
-- 실행 시간: 답변 본문 6만 2천 개(1억 3천만 자)를 한 번 읽는 데 약 20초. 그래서 등록·수정 요청 안에서는 매일 측정 답변(2천여 개)만 바로 찾고,
-- 나머지(베이스라인 6만 개)는 큐에 넣어 매시 dash.refresh()가 처리한다.
-- 2026-12-23부터 베이스라인 본문은 Storage에 있고 DB에는 ''만 있어 새 이름이 잡히지 않는다 (scripts/answers_storage.py). 매일 측정 답변은 그대로 찾는다.

alter table public.entities add column if not exists tracked boolean not null default false;
alter table public.entities add column if not exists created_at timestamptz;  -- 대시보드에서 넣은 때 (원래 49개는 비어 있다)

-- dash.entity에 추적 여부를 더한다 (열은 끝에만 더할 수 있다)
create or replace view dash.entity as
select id, name, role::text as role, aliases, domains, markets::text[] as markets, notes, tracked from entities;

-- 이름 하나가 답변에서 처음 나오는 위치 (1부터, 없으면 0). crawler/entities.py _term_pattern과 같은 규칙
create or replace function public.entity_term_pos(p_text text, p_term text) returns int
language sql immutable parallel safe as $$
    select case
        when coalesce(p_term, '') = '' or p_text is null then 0
        when p_term ~ '[^\x01-\x7f]' then strpos(p_text, p_term)
        else regexp_instr(p_text,
                '(?<![A-Za-z0-9])' || regexp_replace(p_term, '([^A-Za-z0-9_ ])', '\\\1', 'g') || '(?![A-Za-z0-9])',
                1, 1, 0,
                case when length(p_term) <= 4 and p_term = upper(p_term) and p_term <> lower(p_term) then 'c' else 'i' end)
    end
$$;

-- 업체 하나(이름 + 별칭)가 처음 나오는 위치
create or replace function public.entity_pos(p_text text, p_terms text[]) returns int
language sql immutable parallel safe as $$
    select coalesce(min(p), 0) from (select public.entity_term_pos(p_text, t) as p from unnest(p_terms) t) x where p > 0
$$;

-- 지난 답변에서 업체 하나를 다시 찾는다. 없던 언급은 넣고, 그 답변들의 순위(인포시즈·경쟁사)와 responses.infocz_rank를 다시 매긴다.
-- 지우지는 않는다 (별칭을 빼도 지난 기록은 남는다). 범위 = dash.response_fact와 같은 답변, p_panel_only면 매일 측정(panel-*)만.
create or replace function public.entity_rematch(p_entity bigint, p_panel_only boolean) returns jsonb
language plpgsql set search_path = public as $$
declare
    t0 timestamptz := clock_timestamp();
    v_terms text[];
    n_hit int; n_added int; n_rank int; n_self int;
begin
    select array_remove(array[name] || aliases, '') into v_terms from entities where id = p_entity;
    if v_terms is null then raise exception 'no entity %', p_entity; end if;

    create temp table if not exists _rematch_hit (response_id bigint primary key, pos int, t text) on commit drop;
    truncate _rematch_hit;
    insert into _rematch_hit
    select id, pos, t from (
        select r.id, public.entity_pos(r.response_text, v_terms) as pos, r.response_text as t
        from responses r join queries q on q.id = r.query_id
        where r.engine in ('chatgpt', 'gemini', 'claude', 'naver_ai_briefing', 'google_aio')
          and r.batch not like 'dryrun%' and r.batch not like 'excluded%' and r.batch not like 'invalid%'
          and q.origin = 'seed' and q.is_active and r.response_text is not null
          and (not p_panel_only or r.batch like 'panel-%')) x
    where pos > 0;
    get diagnostics n_hit = row_count;

    -- 문맥은 수집기처럼 첫 위치 앞뒤 80자
    insert into response_mentions (response_id, entity_id, rank, context)
    select h.response_id, p_entity, null,
           regexp_replace(substr(h.t, greatest(1, h.pos - 80), h.pos + 79 - greatest(0, h.pos - 81)), '^\s+|\s+$', '', 'g')
    from _rematch_hit h
    on conflict (response_id, entity_id) do nothing;
    get diagnostics n_added = row_count;

    -- 이 업체가 나온 답변마다 인포시즈·경쟁사를 처음 위치 순으로 다시 센다 (지금 이름·별칭으로 못 찾는 옛 언급은 뒤로, 옛 순위 순)
    with m as (
        select m.response_id, m.entity_id, m.rank as old_rank,
               nullif(public.entity_pos(h.t, array_remove(array[e.name] || e.aliases, '')), 0) as pos
        from response_mentions m join _rematch_hit h using (response_id) join entities e on e.id = m.entity_id
        where e.role in ('self', 'competitor')),
    r as (select response_id, entity_id, old_rank,
                 row_number() over (partition by response_id order by pos nulls last, old_rank nulls last, entity_id)::int as rk
          from m)
    update response_mentions x set rank = r.rk
    from r where x.response_id = r.response_id and x.entity_id = r.entity_id and x.rank is distinct from r.rk;
    get diagnostics n_rank = row_count;

    update responses x set infocz_rank = m.rank
    from response_mentions m join entities e on e.id = m.entity_id and e.role = 'self'
    where m.response_id = x.id and x.id in (select response_id from _rematch_hit) and x.infocz_rank is distinct from m.rank;
    get diagnostics n_self = row_count;

    truncate _rematch_hit;
    return jsonb_build_object('answers', n_hit, 'added', n_added, 'reranked', n_rank, 'infocz_rank', n_self,
                              'secs', round(extract(epoch from clock_timestamp() - t0)::numeric, 1));
end $$;

-- 인용 도메인의 주인: 아직 주인이 없는 인용에만 붙인다 (수집기 entity_for_url과 같은 규칙: 같거나 하위 도메인)
create or replace function public.entity_claim_domains(p_entity bigint) returns int
language plpgsql set search_path = public as $$
declare n int;
begin
    update citations c set entity_id = p_entity
    from entities e, unnest(e.domains) d
    where e.id = p_entity and c.entity_id is null and (c.domain = d or c.domain like '%.' || d);
    get diagnostics n = row_count;
    return n;
end $$;

-- 전체 답변 재검색 큐: 매시 dash.refresh()가 맨 앞에서 처리한다 (db/dashboard.sql)
create table if not exists public.entity_rematch_queue (
    id           bigserial primary key,
    entity_id    bigint not null references entities (id) on delete cascade,
    requested_at timestamptz not null default now(),
    done_at      timestamptz,
    result       jsonb
);
alter table public.entity_rematch_queue enable row level security;

create or replace function public.entity_rematch_pending() returns void
language plpgsql set search_path = public as $$
declare q record;
begin
    for q in select distinct on (entity_id) id, entity_id from entity_rematch_queue where done_at is null order by entity_id, id loop
        update entity_rematch_queue set done_at = now(), result = public.entity_rematch(q.entity_id, false)
        where entity_id = q.entity_id and done_at is null;
    end loop;
end $$;

-- ---------- 대시보드(blog_rw)용 ----------

-- 이름·별칭 검사: 비었거나 1자, 다른 업체의 이름·별칭과 같거나 그 안에서 잡히면(예: 'SK'가 'SK AX'를 잡음) 오류
create or replace function public.entity_check_terms(p_terms text[], p_self bigint) returns void
language plpgsql set search_path = public as $$
declare t text; hit text;
begin
    foreach t in array p_terms loop
        if length(t) < 2 then raise exception '이름과 별칭은 두 글자 이상으로 써 주세요'; end if;
        if t ~ '[^\x01-\x7f]' then null; elsif t !~ '[A-Za-z0-9]' then raise exception '''%''로는 찾을 수 없어요', t; end if;
        select e.name into hit from entities e, unnest(array[e.name] || e.aliases) o
        where e.id is distinct from p_self and (lower(o) = lower(t) or public.entity_term_pos(o, t) > 0) limit 1;
        if hit is not null then raise exception '''%'' 이름으로 찾으면 %도 잡혀요', t, hit; end if;
    end loop;
    if (select count(distinct lower(x)) from unnest(p_terms) x) < cardinality(p_terms) then
        raise exception '같은 이름이 두 번 들어 있어요';
    end if;
end $$;

-- 홈페이지 주소 → 도메인 (소문자, http(s)://·www.·경로 없이)
create or replace function public.entity_norm_domains(p text[]) returns text[]
language sql immutable as $$
    select coalesce(array_agg(distinct d order by d), '{}') from (
        select regexp_replace(regexp_replace(lower(btrim(x)), '^[a-z]+://', ''), '^www\.|[/?#:].*$', '', 'g') as d from unnest(p) x) y
    where d ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'
$$;

-- 설정 > 경쟁사 목록: 경쟁사 + 최근 7일(다 모은 날) 매일 측정 가중 언급률. 언급은 response_mentions를 바로 읽어 재검색 직후에도 맞다
create or replace view blog.competitors as
with b as (select f.response_id, f.market, coalesce(w.w, 1) as w
           from dash.response_fact f join dash.panel_recent using (batch) left join dash.panel_w w using (query_id, batch)
           where f.engine = 'claude'),
tot as (select sum(w) as w from b),
k as (select m.entity_id, sum(b.w) as w, count(*)::int as n
      from response_mentions m join b using (response_id) group by 1)
select e.id::int as id, e.name, e.aliases, e.markets::text[] as markets, e.domains, e.tracked, e.created_at,
       coalesce(k.w, 0) / nullif(tot.w, 0) as rate, coalesce(k.n, 0) as answers,
       (select count(*)::int from b) as panel_answers,
       exists (select 1 from public.entity_rematch_queue q where q.entity_id = e.id and q.done_at is null) as pending
from entities e cross join tot left join k on k.entity_id = e.id
where e.role = 'competitor';

create or replace function blog.competitor_add(p_name text, p_aliases text[], p_markets text[], p_domains text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_terms text[]; v_role text; r jsonb;
begin
    p_name := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
    p_aliases := coalesce((select array_agg(distinct a) from (select btrim(regexp_replace(x, '\s+', ' ', 'g')) a from unnest(p_aliases) x) y where a <> ''), '{}');
    if p_name = '' then raise exception '이름을 써 주세요'; end if;
    select role::text into v_role from entities where lower(name) = lower(p_name);
    if v_role = 'competitor' then raise exception '이미 등록된 경쟁사예요';
    elsif v_role is not null then raise exception '이미 % 업체로 등록돼 있어요', case v_role when 'self' then '자사' when 'ecosystem' then '파트너' else '고객사' end;
    end if;
    if p_markets is null or cardinality(p_markets) = 0 then raise exception '시장을 하나 이상 골라 주세요'; end if;
    v_terms := array[p_name] || array_remove(p_aliases, p_name);
    perform public.entity_check_terms(v_terms, null);
    insert into entities (name, aliases, role, markets, domains, notes, tracked, created_at)
    values (p_name, array_remove(p_aliases, p_name), 'competitor', p_markets::market[], public.entity_norm_domains(coalesce(p_domains, '{}')),
            '대시보드에서 등록', true, now())
    returning id into v_id;
    r := public.entity_rematch(v_id, true);
    perform public.entity_claim_domains(v_id);
    insert into entity_rematch_queue (entity_id) values (v_id);
    return r || jsonb_build_object('id', v_id);
end $$;

-- 별칭·시장·도메인 고치기. 새 별칭이 생기면 매일 측정 답변은 바로, 나머지는 큐로 다시 찾는다
create or replace function blog.competitor_edit(p_id int, p_aliases text[], p_markets text[], p_domains text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_old text[]; v_name text; r jsonb := '{}';
begin
    select name, aliases into v_name, v_old from entities where id = p_id and role = 'competitor' for update;
    if v_name is null then raise exception '경쟁사가 아니에요'; end if;
    p_aliases := coalesce((select array_agg(distinct a) from (select btrim(regexp_replace(x, '\s+', ' ', 'g')) a from unnest(p_aliases) x) y where a <> '' and lower(a) <> lower(v_name)), '{}');
    if p_markets is null or cardinality(p_markets) = 0 then raise exception '시장을 하나 이상 골라 주세요'; end if;
    perform public.entity_check_terms(array[v_name] || p_aliases, p_id);
    update entities set aliases = p_aliases, markets = p_markets::market[], domains = public.entity_norm_domains(coalesce(p_domains, '{}'))
    where id = p_id;
    if exists (select 1 from unnest(p_aliases) a where a <> all (v_old)) then
        r := public.entity_rematch(p_id, true);
        insert into entity_rematch_queue (entity_id) values (p_id);
    end if;
    perform public.entity_claim_domains(p_id);
    return r;
end $$;

create or replace function blog.competitor_track(p_id int, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
    update entities set tracked = p_on where id = p_id and role = 'competitor';
    if not found then raise exception '경쟁사가 아니에요'; end if;
end $$;

revoke all on function public.entity_rematch(bigint, boolean), public.entity_rematch_pending(), public.entity_claim_domains(bigint),
    public.entity_check_terms(text[], bigint) from public;
revoke all on function blog.competitor_add(text, text[], text[], text[]), blog.competitor_edit(int, text[], text[], text[]),
    blog.competitor_track(int, boolean) from public;
grant execute on function blog.competitor_add(text, text[], text[], text[]), blog.competitor_edit(int, text[], text[], text[]),
    blog.competitor_track(int, boolean) to blog_rw;
grant select on blog.competitors to blog_rw;
grant select on dash.entity to dash_ro;
