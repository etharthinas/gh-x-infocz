import "server-only";
import { createHash } from "node:crypto";
import { digestPost } from "./claude";
import { chunks, extractBody, jsonLd, mapLimit, postUrls, SITE } from "./crawl";
import { bsql } from "./db";
import { embed, vec } from "./embed";
import { normUrl, titleAndSummary, type Post } from "./links";
import { digestPrompt } from "./prompts";
import { parseRss } from "./rss";
import type { Channel } from "./types";

// 한 번에 요약하는 글 수. 첫 실행(전체 요약)도 함수 제한 시간(300초) 안에 끝나게 하고, 남은 글은 다음 실행에서 한다
const DIGEST_PER_RUN = 15;
// 한 번에 임베딩하는 글 수와, Voyage 요청 하나에 담는 본문 글자 수.
// ponytail: 결제 수단이 없는 Voyage 계정(분당 1만 토큰·3회)에 맞춘 값이라 1분에 한 묶음씩 간다. 결제 수단을 등록하면 EMBED_CHARS를 200_000쯤으로 올린다
const EMBED_PER_RUN = 50;
const EMBED_CHARS = 15_000; // 실측 8천 자 ≈ 4~4.6천 토큰

const get = async (url: string) => {
  const r = await fetch(encodeURI(url), { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.text();
};

// blog.infocz.ai 글 전체(사이트맵)를 받아 본문까지 저장한다. 카테고리·요약·이미지는 RSS에서, RSS에 없는 글은 페이지 JSON-LD에서.
// 본문이 바뀐 글은 요점 요약을 다시 만든다. 주 1회 cron(vercel.json)과 '사이트에서 다시 가져오기' 버튼이 부른다
export async function syncSite() {
  const [sitemap, rss] = await Promise.all([get(SITE + "/sitemap.xml"), get(SITE + "/rss").catch((e) => (console.error("RSS failed:", e), ""))]);
  const urls = postUrls(sitemap);
  if (!urls.length) throw new Error("사이트맵에 글이 없습니다");
  const feed = new Map(parseRss(rss).map((p) => [normUrl(p.url), p]));
  const pages = await mapLimit(urls, 4, async (url) => {
    const html = await get(url).catch((e) => (console.error("crawl failed:", e), null));
    const f = feed.get(normUrl(url)), ld = html ? jsonLd(html) : null, body = html ? extractBody(html) : null;
    if (html && !body) console.error("crawl: no div.tiptap (page layout changed?)", url);
    const title = f?.title || ld?.title || "";
    return { url: f?.url ?? url, title, summary: f?.summary ?? ld?.summary ?? null, category: f?.category ?? null, image: f?.image ?? ld?.image ?? null,
      published_at: f?.published_at ?? ld?.published_at ?? null, lang: /[가-힣]/.test(title) ? "ko" : "en", body };
  });

  await bsql.begin(async (tx) => {
    for (const p of pages) {
      if (p.title) await tx`insert into blog.posts (url, title, summary, category, image, lang, published_at, source, synced_at)
        values (${p.url}, ${p.title}, ${p.summary}, ${p.category}, ${p.image}, ${p.lang}, ${p.published_at ? new Date(p.published_at) : null}, 'site', now())
        on conflict (url) do update set title = excluded.title, summary = excluded.summary, category = excluded.category,
          image = excluded.image, lang = excluded.lang, published_at = excluded.published_at, synced_at = now()
        where blog.posts.source = 'site'`;
      // 본문은 우리가 발행한 글(ours)에도 채운다. 받지 못한 글은 있던 본문을 그대로 둔다
      if (!p.body) continue;
      const hash = createHash("sha256").update(p.body).digest("hex");
      await tx`update blog.posts set digest = case when body_hash is distinct from ${hash} then null else digest end,
        body_md = ${p.body}, body_hash = ${hash} where url = ${p.url}`;
    }
    // 사이트에서 내려간 글은 지운다. 사이트맵이 덜 받아진 것 같으면(기존의 절반 미만) 지우지 않는다
    const site = await tx<{ url: string }[]>`select url from blog.posts where source = 'site'`;
    const live = new Set(pages.map((p) => normUrl(p.url)));
    const gone = site.filter((r) => !live.has(normUrl(r.url))).map((r) => r.url);
    if (gone.length && live.size >= site.length / 2) await tx`delete from blog.posts where url = any(${gone}::text[])`;
  });

  // body_hash 조건: 요약하는 사이에 본문이 또 바뀌었으면 저장하지 않는다(다음 실행에서 다시)
  const todo = await bsql<{ id: number; title: string; body_md: string; body_hash: string }[]>`
    select id, title, body_md, body_hash from blog.posts where body_md is not null and digest is null
    order by published_at desc nulls last limit ${DIGEST_PER_RUN}`;
  const ok = await mapLimit(todo, 5, async (p) => {
    try {
      const d = await digestPost(digestPrompt(p.title, p.body_md), { phase: "digest" });
      await bsql`update blog.posts set digest = ${bsql.json(d)} where id = ${p.id} and body_hash = ${p.body_hash}`;
      return true;
    } catch (e) {
      console.error("digest failed:", p.id, e);
      return false;
    }
  });
  return { posts: pages.length, digested: ok.filter(Boolean).length, embedded: await embedPosts() };
}

// 본문이 바뀐 글은 링크 추천용 조각·임베딩을 다시 만든다. 키가 없거나 실패하면 다음 실행에서 다시 한다.
// 글 몇 개씩(조각 글자 합 EMBED_CHARS 이하) 나눠 보내고 묶음마다 저장한다. 시간이 모자라면 남은 글은 다음 실행에서
async function embedPosts(deadline = Date.now() + 180_000) {
  if (!process.env.VOYAGE_API_KEY) return 0;
  type Row = { id: number; title: string; body_md: string; body_hash: string };
  let done = 0;
  try {
    const todo = await bsql<Row[]>`
      select id, title, body_md, body_hash from blog.posts where body_md is not null and embed_hash is distinct from body_hash
      order by published_at desc nulls last limit ${EMBED_PER_RUN}`;
    for (let k = 0; k < todo.length && Date.now() < deadline;) {
      const batch: Row[] = [];
      let size = 0;
      while (k < todo.length) {
        const n = todo[k].body_md.length;
        if (batch.length && size + n > EMBED_CHARS) break;
        batch.push(todo[k++]); size += n;
      }
      const parts = batch.flatMap((p) => chunks(p.title, p.body_md).map((text, i) => ({ post_id: p.id, i, text })));
      const vs = await embed(parts.map((c) => c.text), "document", 2);
      await bsql.begin(async (tx) => {
        await tx`delete from blog.chunks where post_id = any(${batch.map((p) => p.id)}::bigint[])`;
        await tx`insert into blog.chunks (post_id, i, text, embedding)
          select * from unnest(${parts.map((c) => c.post_id)}::bigint[], ${parts.map((c) => c.i)}::int[], ${parts.map((c) => c.text)}::text[], ${vs.map(vec)}::extensions.vector[])`;
        // 그사이 본문이 또 바뀐 글은 표시하지 않아 다음 실행에서 다시 만든다
        await tx`update blog.posts p set embed_hash = x.h from unnest(${batch.map((p) => p.id)}::bigint[], ${batch.map((p) => p.body_hash)}::text[]) x(id, h)
          where p.id = x.id and p.body_hash = x.h`;
      });
      done += batch.length;
    }
  } catch (e) {
    console.error("embed failed:", e);
  }
  return done;
}

export type Suggestion = { url: string; title: string; category: string | null; source: "site" | "ours"; chunk: string; score: number };

// 링크 추천: 선택한 문장과 가장 가까운 본문 조각 40개(HNSW 색인)를 찾아 글별로 가장 가까운 조각 하나만 남긴다. 같은 언어·다른 주제만
export async function suggestLinks(q: string, opts: { lang: "ko" | "en"; excludeTopic: number }) {
  const [v] = await embed([q], "query");
  const rows = await bsql<Suggestion[]>`
    with near as (
      select post_id, text, embedding operator(extensions.<=>) ${vec(v)}::extensions.vector as d
      from blog.chunks order by d limit 40)
    select * from (
      select distinct on (p.id) p.url, p.title, p.category, p.source,
             n.text as chunk, round((1 - n.d)::numeric, 3)::float8 as score
      from near n join blog.posts p on p.id = n.post_id left join blog.drafts d on d.id = p.draft_id
      where p.lang = ${opts.lang} and d.topic_id is distinct from ${opts.excludeTopic}
      order by p.id, n.d) x
    order by score desc limit 5`;
  // 조각 앞에 붙인 "# 제목"(crawl.ts chunks)은 떼고 보여 준다
  return rows.map((r) => ({ ...r, chunk: r.chunk.replace(/^# .*\n+/, "") }));
}

// 링크 후보 목록 (사이트 글은 주 1회 syncSite로 갱신)
export async function library(opts: { lang?: "ko" | "en"; excludeTopic?: number } = {}): Promise<Post[]> {
  // 같은 주제의 다른 버전(자기 자신)은 후보에서 뺀다
  return bsql<Post[]>`select p.url, p.title, p.summary, p.category, p.lang, p.source, p.digest from blog.posts p
    left join blog.drafts d on d.id = p.draft_id
    where (${opts.lang ?? null}::text is null or p.lang = ${opts.lang ?? null})
      and (${opts.excludeTopic ?? null}::bigint is null or d.topic_id is distinct from ${opts.excludeTopic ?? null})
    order by p.published_at desc nulls last, p.id desc`;
}

// 초안을 발행으로 기록하고 링크 후보에 넣는다
export async function publishDraft(id: number, url: string) {
  const [d] = await bsql<{ body_md: string | null; channel: Channel }[]>`select body_md, channel from blog.drafts where id = ${id}`;
  if (!d?.body_md) return null;
  const { title, summary } = titleAndSummary(d.body_md);
  const lang = d.channel === "blog_en" ? "en" : "ko";
  return bsql.begin(async (tx) => {
    // 같은 글의 예전 발행 기록(다른 주소)은 지운다
    await tx`delete from blog.posts where draft_id = ${id} and url <> ${url}`;
    const [owner] = await tx<{ source: string; draft_id: number | null }[]>`select source, draft_id from blog.posts where url = ${url}`;
    if (owner && (owner.source === "ours" && owner.draft_id !== id)) throw new Error("이 주소는 다른 초안에 이미 쓰였습니다");
    await tx`update blog.drafts set published_url = ${url}, published_at = coalesce(published_at, now()), status = 'approved', updated_at = now() where id = ${id}`;
    // 사이트 RSS에 이미 있으면 그 행을 우리 초안과 잇기만 한다
    await tx`insert into blog.posts (url, title, summary, lang, published_at, source, draft_id)
      values (${url}, ${title || url}, ${summary || null}, ${lang}, now(), 'ours', ${id})
      on conflict (url) do update set draft_id = ${id}`;
    return true;
  });
}

export async function unpublishDraft(id: number) {
  await bsql.begin(async (tx) => {
    await tx`delete from blog.posts where draft_id = ${id} and source = 'ours'`;
    await tx`update blog.posts set draft_id = null where draft_id = ${id}`;
    await tx`update blog.drafts set published_url = null, published_at = null, updated_at = now() where id = ${id}`;
  });
}
