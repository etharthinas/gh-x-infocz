-- Growth Hackers(GH) GEO 측정. 인포시즈와 같은 DB, 별도 스키마 ghsnu.
-- 크롤러는 테이블 이름을 스키마 없이 쓰므로 GEO_SCHEMA=ghsnu로 실행하면 search_path가 ghsnu, public이 된다 (scripts/db.py).
-- engines만 public 것을 같이 쓴다. 쿼리 원본: ~/work/ghsnu-geo/build_queries.py → scripts/load_ghsnu.py
-- 크롤러 호환을 위해 열 이름 일부를 public과 맞췄다:
--   queries.market = audience(applicant/company), responses.infocz_mentioned/infocz_rank = GH 언급·순위
create schema if not exists ghsnu;

create table if not exists ghsnu.entities (
    id      bigint generated always as identity primary key,
    name    text not null unique,
    aliases text[] not null default '{}',
    role    text not null check (role in ('self', 'competitor', 'ecosystem', 'proof')),
    grp     text,                               -- intercollegiate / snu_society / company_alternative / partner / alumni_employer ...
    domains text[] not null default '{}',
    notes   text
);

create table if not exists ghsnu.queries (
    id              bigint generated always as identity primary key,
    query_text      text not null,
    language        text not null default 'ko' check (language in ('ko', 'en')),
    origin          text not null default 'seed' check (origin in ('seed', 'control', 'fanout')),
    block           text check (block in ('core', 'marketing_probe', 'control')),
    market          text check (market in ('applicant', 'company')),   -- = audience
    stage           text check (stage in ('problem', 'category', 'criteria', 'vendor')),
    anchor          text check (anchor in ('general', 'competitor', 'ecosystem', 'proof', 'brand')),
    focus           text check (focus in ('da', 'ds', 'ax', 'any', 'marketing')),
    constraint_type text,
    term            text check (term in ('growth_hacking', 'marketing')),
    parent_query_id bigint references ghsnu.queries (id) on delete cascade,
    is_active       boolean not null default true,
    notes           text,
    created_at      timestamptz not null default now(),
    unique nulls not distinct (query_text, parent_query_id),
    constraint fanout_has_parent check (origin <> 'fanout' or parent_query_id is not null)
);

create table if not exists ghsnu.responses (
    id               bigint generated always as identity primary key,
    query_id         bigint not null references ghsnu.queries (id) on delete cascade,
    engine           text not null references public.engines (code),
    model            text,
    batch            text,
    run_no           int not null default 1,
    settings         jsonb not null default '{}',
    executed_at      timestamptz not null default now(),
    response_text    text,
    raw              jsonb,
    infocz_mentioned boolean,                   -- GH 언급 여부 (크롤러 호환 이름)
    infocz_rank      int,                       -- GH 순위
    accuracy         text,
    framing          text check (framing in ('marketing', 'data_analysis', 'data_science', 'ai_ax', 'other')),
    notes            text,
    created_at       timestamptz not null default now(),
    unique nulls not distinct (batch, query_id, engine, model, run_no)
);
alter table ghsnu.responses add column if not exists gh_label jsonb;  -- analysis/ghsnu.py: is_snu_gh, framing, mentions_marketing, description, errors
create index if not exists ghsnu_responses_engine_batch on ghsnu.responses (engine, batch);

create table if not exists ghsnu.response_fanouts (
    response_id bigint not null references ghsnu.responses (id) on delete cascade,
    query_id    bigint not null references ghsnu.queries (id) on delete cascade,
    position    int,
    primary key (response_id, query_id)
);

create table if not exists ghsnu.citations (
    id              bigint generated always as identity primary key,
    response_id     bigint not null references ghsnu.responses (id) on delete cascade,
    url             text not null,
    domain          text generated always as (
                        lower(substring(url from '^[A-Za-z][A-Za-z0-9+.-]*://(?:www\.)?([^/:?#]+)'))
                    ) stored,
    is_self         boolean generated always as (
                        coalesce(lower(substring(url from '^[A-Za-z][A-Za-z0-9+.-]*://(?:www\.)?([^/:?#]+)'))
                                 ~ '(^|\.)ghsnu\.com$', false)
                        -- 공용 도메인의 자사 채널 (ghsnu.com 푸터 링크 기준)
                        or url ~* '^https?://([a-z0-9-]+\.)?instagram\.com/growthhackerssnu([/?#]|$)'
                        or url ~* '^https?://([a-z0-9-]+\.)?linkedin\.com/company/ghsnu([/?#]|$)'
                    ) stored,
    title           text,
    position        int,
    snippet         text,
    fanout_query_id bigint references ghsnu.queries (id) on delete set null,
    entity_id       bigint references ghsnu.entities (id) on delete set null,
    unique (response_id, url)
);
create index if not exists ghsnu_citations_domain on ghsnu.citations (domain);

create table if not exists ghsnu.response_mentions (
    response_id bigint not null references ghsnu.responses (id) on delete cascade,
    entity_id   bigint not null references ghsnu.entities (id) on delete restrict,
    rank        int,
    context     text,
    primary key (response_id, entity_id)
);

-- public과 같이 RLS 켜고 정책 없음 (anon 차단, postgres는 우회)
alter table ghsnu.entities          enable row level security;
alter table ghsnu.queries           enable row level security;
alter table ghsnu.responses         enable row level security;
alter table ghsnu.response_fanouts  enable row level security;
alter table ghsnu.citations         enable row level security;
alter table ghsnu.response_mentions enable row level security;
