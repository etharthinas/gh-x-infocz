import "server-only";
import { bsql } from "./db";
import { authorId, inblogError, inblogRequest, isPublished, normalizeInblog } from "./inblog";
import { publishDraft } from "./posts";
import { INBLOG_API, INBLOG_SITE } from "./inblog-config";
import type { Channel } from "./types";

// blog.infocz.ai는 실제 운영 블로그다. 본문은 임시 저장(published: false)으로만 보낸다:
// 새 글은 POST, 이미 보낸 글은 GET으로 발행 여부를 확인한 뒤 발행 전일 때만 PATCH.
// 발행은 사람이 화면에서 확인을 누를 때만 publishToInblog가 한다. 삭제 요청은 없다.
export const inblogEnabled = () => !!process.env.INBLOG_API_KEY;

type Row = { id: number; topic_id: number; channel: Channel; body_md: string | null; inblog: unknown; inblog_post_id: string | null };

const call = (path: string, init: { method: "GET" | "POST" | "PATCH"; body?: unknown }) =>
  fetch(`${INBLOG_API}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${process.env.INBLOG_API_KEY}`,
      Accept: "application/vnd.api+json",
      ...(init.body ? { "Content-Type": "application/vnd.api+json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });

type Fail = { ok: false; error: string; status: number };

export async function pushDraft(id: number): Promise<{ ok: true; post_id: string; created: boolean; slug: string; warning?: string } | Fail> {
  if (!inblogEnabled()) return { ok: false, error: "인블로그 API 키가 설정되지 않았어요", status: 400 };
  const [d] = await bsql<Row[]>`select id, topic_id, channel, body_md, inblog, inblog_post_id::text from blog.drafts where id = ${id}`;
  if (!d?.body_md) return { ok: false, error: "본문이 없어요", status: 409 };
  const x = normalizeInblog(d.inblog);
  if (!x?.title || !x.slug) return { ok: false, error: "제목과 슬러그를 먼저 채워 주세요", status: 400 };
  // 같은 주제·채널의 이전 버전에서 이미 보냈다면 그 글을 고친다(중복 글을 만들지 않는다)
  const [prev] = d.inblog_post_id ? [{ inblog_post_id: d.inblog_post_id }]
    : await bsql<{ inblog_post_id: string }[]>`select inblog_post_id::text from blog.drafts
        where topic_id = ${d.topic_id} and channel = ${d.channel} and inblog_post_id is not null order by version desc limit 1`;
  const lang = d.channel === "blog_en" ? "en" : "ko";
  const payload = inblogRequest(x, d.body_md, lang);
  const json = async (r: Response) => r.json().catch(() => null);

  let postId: string | null = prev?.inblog_post_id ?? null;
  let created = false;
  if (postId) {
    const g = await call(`/posts/${encodeURIComponent(postId)}`, { method: "GET" });
    if (g.status === 404) postId = null; // 인블로그에서 지운 글: 새로 만든다
    else if (!g.ok) return { ok: false, error: inblogError(g.status, await json(g)), status: 502 };
    else if (isPublished(await json(g))) return { ok: false, error: "인블로그에서 이미 발행된 글이라 덮어쓰지 않았어요. 인블로그에서 직접 고쳐 주세요.", status: 409 };
  }
  let r: Response;
  if (postId) r = await call(`/posts/${encodeURIComponent(postId)}`, { method: "PATCH", body: payload });
  else {
    r = await call("/posts", { method: "POST", body: payload });
    created = true;
  }
  const body = await json(r);
  if (!r.ok) return { ok: false, error: inblogError(r.status, body), status: r.status === 409 ? 409 : 502 };
  const newId = (body as { data?: { id?: string | number } })?.data?.id;
  if (newId == null) return { ok: false, error: "인블로그 응답에 글 id가 없어요", status: 502 };
  await bsql`update blog.drafts set inblog_post_id = ${String(newId)}, inblog_synced_at = now() where id = ${id}`;
  // 글 고치기(PATCH)는 작성자를 받지 않는다. 작성자는 따로 바꾼다(authors:write 권한이 필요)
  let warning: string | undefined;
  if (!created) {
    const a = await call(`/posts/${encodeURIComponent(String(newId))}/authors`, {
      method: "PATCH", body: { jsonapi: { version: "1.0" }, data: [{ type: "authors", id: authorId(x) }] },
    });
    if (!a.ok) warning = a.status === 401 || a.status === 403
      ? "본문은 저장했지만 API 키에 작성자 변경 권한이 없어 작성자는 그대로예요. 인블로그 API 키에 authors:write를 켜 주세요."
      : `본문은 저장했지만 작성자를 바꾸지 못했어요 (${inblogError(a.status, await json(a))})`;
  }
  return { ok: true, post_id: String(newId), created, slug: x.slug, warning };
}

// 최신 본문을 임시 저장한 뒤 바로 발행하고, 발행 주소를 대시보드 발행 기록에 남긴다
export async function publishToInblog(id: number): Promise<{ ok: true; url: string; warning?: string } | Fail> {
  const p = await pushDraft(id);
  if (!p.ok) return p;
  const r = await call(`/posts/${encodeURIComponent(p.post_id)}/publish`, {
    method: "PATCH", body: { jsonapi: { version: "1.0" }, data: { type: "publish_action", attributes: { action: "publish" } } },
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) return { ok: false, error: inblogError(r.status, body), status: 502 };
  const slug = (body as { data?: { attributes?: { slug?: string } } })?.data?.attributes?.slug || p.slug;
  const url = `${INBLOG_SITE}/${slug}`;
  await publishDraft(id, url);
  return { ok: true, url, warning: p.warning };
}
