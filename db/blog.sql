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
alter table blog.drafts add column if not exists notes text;  -- 원본 조사 메모(null이면 아직 조사 전)
alter table blog.drafts add column if not exists trace jsonb;  -- 블록별 가이드 반영 {guide_id, items, blocks} (lib/blog/guide-items.ts Trace)
alter table blog.drafts add column if not exists fixed boolean not null default false;  -- 점검 실패 자동 수정을 이미 했는지

-- 작성 가이드 버전. 최신 행이 현재 가이드, 비어 있으면 lib/blog/guide.md를 쓴다
create table if not exists blog.guides (
    id         bigserial primary key,
    body_md    text not null,
    note       text,
    created_at timestamptz not null default now()
);

-- 같은 테이블에 팩트 시트 버전도 둔다(kind = 'facts')
alter table blog.guides add column if not exists kind text not null default 'guide';
do $$ begin
    alter table blog.guides add constraint guides_kind check (kind in ('guide', 'facts'));
exception when duplicate_object then null; end $$;

-- Claude 호출마다 토큰·검색 수와 정가 기준 비용(USD)
create table if not exists blog.usage (
    id          bigserial primary key,
    at          timestamptz not null default now(),
    topic_id    bigint,
    draft_id    bigint,
    phase       text not null,
    model       text not null,
    input       int not null default 0,
    output      int not null default 0,
    cache_write int not null default 0,
    cache_read  int not null default 0,
    searches    int not null default 0,
    cost_usd    numeric(10, 4) not null default 0
);
create index if not exists usage_draft on blog.usage (draft_id);

-- 글 관리(CMS): 주제 보관, 초안 발행 기록
alter table blog.topics drop constraint if exists topics_status_check;
alter table blog.topics add constraint topics_status_check
    check (status in ('proposed', 'approved', 'rejected', 'writing', 'drafted', 'failed', 'archived'));
alter table blog.topics add column if not exists archived_from text;   -- 보관 전 상태(보관 해제 때 되돌린다)
alter table blog.drafts add column if not exists published_url text;   -- 실제로 올린 주소
alter table blog.drafts add column if not exists published_at timestamptz;
alter table blog.drafts add column if not exists manual boolean not null default false;  -- 사람이 직접 고친 버전

-- 실제로 있는 글: blog.infocz.ai RSS에서 가져온 글(site) + 우리가 발행한 초안(ours).
-- 새 글을 쓸 때 서로 참조할 링크 후보는 여기 있는 것뿐이다
create table if not exists blog.posts (
    id           bigserial primary key,
    url          text not null unique,
    title        text not null,
    summary      text,
    category     text,
    image        text,
    lang         text not null default 'ko' check (lang in ('ko', 'en')),
    published_at timestamptz,
    source       text not null check (source in ('site', 'ours')),
    draft_id     bigint references blog.drafts (id) on delete set null,
    synced_at    timestamptz not null default now()
);

-- PostgREST(anon/authenticated)로는 닿지 않게 한다
revoke all on schema blog from public;

-- blog_rw는 이 파일 밖에서 한 번 만든다 (dashboard/README.md)
do $$ begin
    if exists (select 1 from pg_roles where rolname = 'blog_rw') then
        grant usage on schema blog to blog_rw;
        grant select, insert, update on all tables in schema blog to blog_rw;
        grant usage on all sequences in schema blog to blog_rw;
        grant delete on blog.posts to blog_rw;  -- 발행 취소
    end if;
end $$;

-- 편집 검토: 초안 뒤 구성·흐름 자가 점검 결과 {summary, issues, applied, error?} (lib/blog/types.ts Review)
alter table blog.drafts add column if not exists review jsonb;

-- 사이트 글 본문(div.tiptap → 마크다운)과 요점 요약. 본문이 바뀌면(body_hash) digest를 비워 다시 만든다 (lib/blog/posts.ts syncSite)
alter table blog.posts add column if not exists body_md   text;
alter table blog.posts add column if not exists body_hash text;
alter table blog.posts add column if not exists digest    jsonb;   -- lib/blog/types.ts Digest

-- 인블로그(blog.infocz.ai) 발행 항목: 제목·부제·메타 제목·메타 설명·슬러그·카테고리·대표 이미지 설명·CTA (lib/blog/inblog.ts Inblog).
-- 생성 결과의 frontmatter에서 꺼내 저장하고, 화면에서 고친 값도 여기 둔다. 본문 HTML과 JSON-LD는 본문에서 그때그때 만든다
alter table blog.drafts add column if not exists inblog jsonb;
-- "인블로그에 임시 저장"으로 만든 인블로그 글 id. 다음 버전은 이 글을 고친다(PATCH)
alter table blog.drafts add column if not exists inblog_post_id text;
alter table blog.drafts add column if not exists inblog_synced_at timestamptz;

-- 링크 추천(벡터 검색): 글 본문을 소제목·문단 단위 조각으로 나눠 Voyage 임베딩을 저장한다 (lib/blog/embed.ts, posts.ts syncSite·suggestLinks).
-- pgvector는 Supabase의 extensions 스키마에 있다. 본문이 바뀌면(body_hash ≠ embed_hash) 다시 만든다
create extension if not exists vector with schema extensions;
alter table blog.posts add column if not exists embed_hash text;
create table if not exists blog.chunks (
    post_id   bigint not null references blog.posts (id) on delete cascade,
    i         int not null,
    text      text not null,
    embedding extensions.vector(1024) not null,  -- voyage-4
    primary key (post_id, i)
);
create index if not exists chunks_embedding on blog.chunks using hnsw (embedding extensions.vector_cosine_ops);
do $$ begin
    if exists (select 1 from pg_roles where rolname = 'blog_rw') then
        grant usage on schema extensions to blog_rw;  -- vector 타입·연산자
        grant select, insert, delete on blog.chunks to blog_rw;
    end if;
end $$;
