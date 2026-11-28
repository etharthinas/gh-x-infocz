import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { bsql } from "@/lib/blog/db";
import { runDraft, startDraft } from "@/lib/blog/run";
import type { Channel } from "@/lib/blog/types";

export const maxDuration = 800;

type Body =
  | { action: "revise"; feedback: string }
  | { action: "approve" }
  | { action: "derive"; channel: "naver" | "linkedin" }
  | { action: "retry" };

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  const body = (await req.json()) as Body;
  const [d] = await bsql<{ topic_id: number; channel: Channel; status: string }[]>`
    select topic_id, channel, status from blog.drafts where id = ${id}`;
  if (!d) return NextResponse.json({ error: "not found" }, { status: 404 });

  switch (body.action) {
    case "approve":
      if (d.status !== "ready") return NextResponse.json({ error: "draft not ready" }, { status: 409 });
      await bsql`update blog.drafts set status = 'approved', updated_at = now() where id = ${id}`;
      return NextResponse.json({ ok: true });
    case "revise": {
      const fb = body.feedback?.trim();
      if (!fb) return NextResponse.json({ error: "feedback required" }, { status: 400 });
      if (!["ready", "approved"].includes(d.status)) return NextResponse.json({ error: "draft not ready" }, { status: 409 });
      return NextResponse.json({ ok: true, draft_id: await startDraft(d.topic_id, d.channel, id, fb) });
    }
    case "derive":
      if (!["naver", "linkedin"].includes(body.channel)) return NextResponse.json({ error: "bad channel" }, { status: 400 });
      if (d.status !== "approved" || !["blog_ko", "blog_en"].includes(d.channel))
        return NextResponse.json({ error: "derive needs an approved original" }, { status: 409 });
      return NextResponse.json({ ok: true, draft_id: await startDraft(d.topic_id, body.channel, id, null) });
    case "retry":
      if (d.status !== "failed") return NextResponse.json({ error: "only failed drafts" }, { status: 409 });
      await bsql`update blog.drafts set status = 'writing', error = null, updated_at = now() where id = ${id}`;
      await bsql`update blog.topics set status = 'writing', updated_at = now() where id = ${d.topic_id} and status = 'failed'`;
      after(() => runDraft(id));
      return NextResponse.json({ ok: true, draft_id: id });
    default:
      return NextResponse.json({ error: "bad action" }, { status: 400 });
  }
}
