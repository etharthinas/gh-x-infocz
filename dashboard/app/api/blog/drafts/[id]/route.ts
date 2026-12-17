import { after, connection, NextRequest, NextResponse } from "next/server";
import { checkDraft, fixFeedback } from "@/lib/blog/check";
import type { Keyword } from "@/lib/blog/keywords";
import { bsql } from "@/lib/blog/db";
import { forbidden } from "@/lib/blog/guide";
import { queueDraft, retrace, startDraft, startRefresh } from "@/lib/blog/run";
import { library, publishDraft, unpublishDraft } from "@/lib/blog/posts";
import { deriveLang, type Channel } from "@/lib/blog/types";
import { isInblogChannel, normalizeInblog, type Inblog } from "@/lib/blog/inblog";
import { publishToInblog, pushDraft } from "@/lib/blog/inblog-api";

export const maxDuration = 300;

type Body =
  | { action: "revise"; feedback: string }
  | { action: "approve" }
  | { action: "derive"; channel: Channel }
  | { action: "retry" }
  | { action: "fix" }
  | { action: "refresh" }
  | { action: "trace" }
  | { action: "edit"; body_md: string }
  | { action: "inblog"; inblog: Inblog }
  | { action: "inblog_push" }
  | { action: "inblog_publish" }
  | { action: "publish"; url: string }
  | { action: "unpublish" };

const bad = (m: string, status = 400) => NextResponse.json({ error: m }, { status });
const isUnique = (e: unknown) => (e as { code?: string })?.code === "23505";

// 같은 (topic, channel, version)을 동시에 만들면 unique 위반 → 이미 진행 중
async function start(origin: string, ...a: Parameters<typeof startDraft>) {
  try {
    const draftId = await startDraft(...a);
    queueDraft(draftId, origin);
    return NextResponse.json({ ok: true, draft_id: draftId });
  } catch (e) {
    if (isUnique(e)) return bad("already in progress", 409);
    throw e;
  }
}

// 이 초안이 링크할 수 있는 블로그 글 주소 (같은 언어, 같은 주제 제외)
async function urlsFor(d: { topic_id: number; channel: Channel; parent_channel: Channel | null }) {
  return (await library({ lang: deriveLang(d.channel, d.parent_channel ?? d.channel), excludeTopic: d.topic_id })).map((p) => p.url);
}

// 편집기: 초안 한 건 + 같은 언어의 링크 후보 + 다시 계산한 점검
export async function GET(_: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return bad("bad id");
  const [d] = await bsql<{ id: number; topic_id: number; channel: Channel; version: number; status: string; body_md: string | null; manual: boolean;
    published_url: string | null; updated_at: string; title: string; keywords: Keyword[] | null; parent_channel: Channel | null; inblog: Inblog | null }[]>`
    select d.id, d.topic_id, d.channel, d.version, d.status, d.body_md, d.manual, d.published_url, d.updated_at, d.inblog,
           t.spec->>'title' as title, t.spec->'keywords' as keywords, p.channel as parent_channel
    from blog.drafts d join blog.topics t on t.id = d.topic_id left join blog.drafts p on p.id = d.parent_id where d.id = ${id}`;
  if (!d) return bad("not found", 404);
  const posts = await library({ lang: deriveLang(d.channel, d.parent_channel ?? d.channel), excludeTopic: d.topic_id });
  const checks = d.body_md ? checkDraft(d.body_md, d.channel, d.keywords ?? undefined, posts.map((p) => p.url), await forbidden(), d.inblog) : [];
  return NextResponse.json({ draft: d, posts, checks });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return bad("bad id");
  if (!req.headers.get("content-type")?.includes("application/json")) return bad("content-type must be application/json");
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body || typeof body !== "object") return bad("bad body");
  const [d] = await bsql<{ topic_id: number; channel: Channel; status: string; body_md: string | null; keywords: Keyword[] | null; manual: boolean; published_url: string | null; parent_channel: Channel | null; inblog: Inblog | null }[]>`
    select d.topic_id, d.channel, d.status, d.body_md, t.spec->'keywords' as keywords, d.manual, d.published_url, p.channel as parent_channel, d.inblog
    from blog.drafts d join blog.topics t on t.id = d.topic_id left join blog.drafts p on p.id = d.parent_id where d.id = ${id}`;
  if (!d) return bad("not found", 404);

  switch (body.action) {
    case "approve":
      if (d.status !== "ready") return bad("draft not ready", 409);
      const [ok] = await bsql`update blog.drafts set status = 'approved', updated_at = now() where id = ${id} and status = 'ready' returning id`;
      if (!ok) return bad("draft not ready", 409);
      return NextResponse.json({ ok: true });
    case "revise": {
      if (typeof body.feedback !== "string") return bad("feedback required");
      const fb = body.feedback.trim();
      if (!fb || fb.length > 2000) return bad("feedback must be 1-2000 chars");
      if (!["ready", "approved"].includes(d.status)) return bad("draft not ready", 409);
      return start(req.nextUrl.origin, d.topic_id, d.channel, id, fb);
    }
    case "derive":
      // 원본(국문·영문)에서 다른 매체·언어 버전을 만든다. 검토 대기 중인 원본에서도 가능
      if (!["blog_ko", "blog_en", "naver", "linkedin"].includes(body.channel) || body.channel === d.channel) return bad("bad channel");
      if (!["ready", "approved"].includes(d.status) || !["blog_ko", "blog_en"].includes(d.channel))
        return bad("derive needs a finished original", 409);
      return start(req.nextUrl.origin, d.topic_id, body.channel, id, null);
    case "edit": {
      // 직접 수정: 사람이 고친 버전은 그 자리에서 계속 저장하고, 생성된 버전·발행된 버전을 고치면 새 버전을 만든다
      if (typeof body.body_md !== "string" || !body.body_md.trim() || body.body_md.length > 100_000) return bad("body required");
      if (!["ready", "approved"].includes(d.status)) return bad("draft not ready", 409);
      const md = body.body_md;
      const checks = checkDraft(md, d.channel, d.keywords ?? undefined, await urlsFor(d), await forbidden(), d.inblog);
      if (d.manual && !d.published_url) {
        await bsql`update blog.drafts set body_md = ${md}, checks = ${bsql.json(checks)}, trace = null, updated_at = now() where id = ${id}`;
        return NextResponse.json({ ok: true, draft_id: id, checks });
      }
      try {
        const [r] = await bsql<{ id: number }[]>`
          insert into blog.drafts (topic_id, channel, version, parent_id, feedback, body_md, sources, notes, checks, status, manual, fixed, inblog)
          select topic_id, channel, (select max(version) + 1 from blog.drafts where topic_id = ${d.topic_id} and channel = ${d.channel}),
                 id, '직접 수정', ${md}, sources, notes, ${bsql.json(checks)}, 'ready', true, true, inblog
          from blog.drafts where id = ${id} returning id`;
        return NextResponse.json({ ok: true, draft_id: r.id, checks });
      } catch (e) {
        if (isUnique(e)) return bad("다른 버전이 방금 만들어졌어요. 새로 고쳐 주세요", 409);
        throw e;
      }
    }
    case "inblog": {
      // 인블로그 항목 직접 수정: 본문 직접 수정과 같은 규칙(사람이 고친 버전은 그 자리에서, 생성·발행된 버전이면 새 버전)
      if (!isInblogChannel(d.channel)) return bad("인블로그 항목은 원본에만 있어요");
      if (!["ready", "approved"].includes(d.status) || !d.body_md) return bad("draft not ready", 409);
      const x = normalizeInblog(body.inblog);
      if (!x) return bad("inblog required");
      if (Object.values(x).some((v) => (Array.isArray(v) ? v.join("") : v).length > 1000)) return bad("too long");
      const checks = checkDraft(d.body_md, d.channel, d.keywords ?? undefined, await urlsFor(d), await forbidden(), x);
      if (d.manual && !d.published_url) {
        await bsql`update blog.drafts set inblog = ${bsql.json(x)}, checks = ${bsql.json(checks)}, updated_at = now() where id = ${id}`;
        return NextResponse.json({ ok: true, draft_id: id, checks });
      }
      try {
        const [r] = await bsql<{ id: number }[]>`
          insert into blog.drafts (topic_id, channel, version, parent_id, feedback, body_md, sources, notes, checks, status, manual, fixed, inblog, trace, review)
          select topic_id, channel, (select max(version) + 1 from blog.drafts where topic_id = ${d.topic_id} and channel = ${d.channel}),
                 id, '직접 수정', body_md, sources, notes, ${bsql.json(checks)}, 'ready', true, true, ${bsql.json(x)}, trace, review
          from blog.drafts where id = ${id} returning id`;
        return NextResponse.json({ ok: true, draft_id: r.id, checks });
      } catch (e) {
        if (isUnique(e)) return bad("다른 버전이 방금 만들어졌어요. 새로 고쳐 주세요", 409);
        throw e;
      }
    }
    case "inblog_push": {
      // 인블로그에 임시 저장(발행하지 않음)
      if (!isInblogChannel(d.channel)) return bad("인블로그 항목은 원본에만 있어요");
      if (!["ready", "approved"].includes(d.status)) return bad("draft not ready", 409);
      const r = await pushDraft(id);
      return r.ok ? NextResponse.json(r) : bad(r.error, r.status);
    }
    case "inblog_publish": {
      // 인블로그에 바로 발행(화면에서 확인을 거친 뒤에만 온다)
      if (!isInblogChannel(d.channel)) return bad("인블로그 항목은 원본에만 있어요");
      if (!["ready", "approved"].includes(d.status)) return bad("draft not ready", 409);
      const r = await publishToInblog(id);
      return r.ok ? NextResponse.json(r) : bad(r.error, r.status);
    }
    case "publish": {
      if (typeof body.url !== "string") return bad("url required");
      let url: URL;
      try { url = new URL(body.url.trim()); } catch { return bad("주소 형식이 아니에요"); }
      if (!/^https?:$/.test(url.protocol)) return bad("http(s) 주소만 됩니다");
      if (!["ready", "approved"].includes(d.status) || !d.body_md) return bad("draft not ready", 409);
      try {
        await publishDraft(id, url.toString());
      } catch (e) {
        return bad(e instanceof Error ? e.message : "발행 기록 실패", 409);
      }
      return NextResponse.json({ ok: true });
    }
    case "unpublish":
      await unpublishDraft(id);
      return NextResponse.json({ ok: true });
    case "fix": {
      // 점검 실패 항목을 고친 새 버전(revise와 같은 경로, 요청 문구만 자동 생성)
      if (!["ready", "approved"].includes(d.status) || !d.body_md) return bad("draft not ready", 409);
      const checks = checkDraft(d.body_md, d.channel, d.keywords ?? undefined, await urlsFor(d), await forbidden(), d.inblog);
      if (checks.every((c) => c.ok)) return bad("no failing checks", 409);
      return start(req.nextUrl.origin, d.topic_id, d.channel, id, fixFeedback(checks));
    }
    case "trace":
      // 가이드 반영 분석만 다시 한다(상태 그대로). 끝나면 trace 열이 채워진다
      if (!["ready", "approved"].includes(d.status) || !d.body_md) return bad("draft not ready", 409);
      after(() => retrace(id));
      return NextResponse.json({ ok: true }, { status: 202 });
    case "refresh": {
      // 바뀐 작성 기준으로 다시 쓴 새 버전 (본문 복사 → 편집 검토·점검 수정)
      if (!["ready", "approved"].includes(d.status) || !d.body_md) return bad("draft not ready", 409);
      try {
        const draftId = await startRefresh(id);
        if (!draftId) return bad("draft not ready", 409);
        queueDraft(draftId, req.nextUrl.origin);
        return NextResponse.json({ ok: true, draft_id: draftId });
      } catch (e) {
        if (isUnique(e)) return bad("already in progress", 409);
        throw e;
      }
    }
    case "retry": {
      // 원자적 선점: 더블클릭 방지. 6분 넘게 writing이면(300초 함수가 중간에 죽음) 재시도 허용
      const [r] = await bsql<{ id: number }[]>`
        update blog.drafts set status = 'writing', error = null, updated_at = now()
        where id = ${id} and (status = 'failed' or (status = 'writing' and updated_at < now() - interval '6 minutes'))
        returning id`;
      if (!r) return bad("only failed or stalled drafts", 409);
      await bsql`update blog.topics set status = 'writing', updated_at = now() where id = ${d.topic_id} and status = 'failed'`;
      queueDraft(id, req.nextUrl.origin);
      return NextResponse.json({ ok: true, draft_id: id });
    }
    default:
      return bad("bad action");
  }
}
