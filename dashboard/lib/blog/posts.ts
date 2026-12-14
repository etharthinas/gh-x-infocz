import "server-only";
import { bsql } from "./db";
import { titleAndSummary, type Post } from "./links";
import { parseRss } from "./rss";
import type { Channel } from "./types";

const RSS = "https://blog.infocz.ai/rss";
const STALE_MS = 6 * 3600_000;

// blog.infocz.ai RSS를 받아 site 글을 덮어쓴다. 사이트에서 내려간 글은 지운다
export async function syncSite() {
  const r = await fetch(RSS, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`RSS ${r.status}`);
  const items = parseRss(await r.text());
  if (!items.length) throw new Error("RSS에 글이 없습니다");
  await bsql.begin(async (tx) => {
    for (const p of items) {
      await tx`insert into blog.posts (url, title, summary, category, image, lang, published_at, source, synced_at)
        values (${p.url}, ${p.title}, ${p.summary}, ${p.category}, ${p.image}, 'ko', ${p.published_at ? new Date(p.published_at) : null}, 'site', now())
        on conflict (url) do update set title = excluded.title, summary = excluded.summary, category = excluded.category,
          image = excluded.image, published_at = excluded.published_at, synced_at = now()
        where blog.posts.source = 'site'`;
    }
    await tx`delete from blog.posts where source = 'site' and url <> all(${items.map((p) => p.url)}::text[])`;
  });
  return items.length;
}

// 링크 후보 목록. 6시간 넘게 안 받았으면 먼저 받는다(실패해도 있는 목록으로 간다)
export async function library(opts: { lang?: "ko" | "en"; excludeTopic?: number } = {}): Promise<Post[]> {
  const [last] = await bsql<{ at: Date | null }[]>`select max(synced_at) at from blog.posts where source = 'site'`;
  if (!last?.at || Date.now() - new Date(last.at).getTime() > STALE_MS) {
    try { await syncSite(); } catch (e) { console.error("blog posts sync failed:", e); }
  }
  // 같은 주제의 다른 버전(자기 자신)은 후보에서 뺀다
  return bsql<Post[]>`select p.url, p.title, p.summary, p.category, p.lang, p.source from blog.posts p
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
