import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { bsql } from "@/lib/blog/db";
import { startDraft } from "@/lib/blog/run";
import { channelFor, type TopicSpec } from "@/lib/blog/types";

export const maxDuration = 800;

export async function GET(_: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const id = Number((await ctx.params).id);
  const [topic] = await bsql`select * from blog.topics where id = ${id}`;
  if (!topic) return NextResponse.json({ error: "not found" }, { status: 404 });
  const drafts = await bsql`select * from blog.drafts where topic_id = ${id} order by channel, version`;
  return NextResponse.json({ topic, drafts });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  const { action } = (await req.json()) as { action: "approve" | "reject" };
  if (action === "reject") {
    await bsql`update blog.topics set status = 'rejected', updated_at = now() where id = ${id} and status = 'proposed'`;
    return NextResponse.json({ ok: true });
  }
  if (action !== "approve") return NextResponse.json({ error: "bad action" }, { status: 400 });
  const [t] = await bsql<{ spec: TopicSpec }[]>`
    update blog.topics set status = 'writing', updated_at = now() where id = ${id} and status = 'proposed' returning spec`;
  if (!t) return NextResponse.json({ error: "not in proposed state" }, { status: 409 });
  const draftId = await startDraft(id, channelFor(t.spec.market), null, null);
  return NextResponse.json({ ok: true, draft_id: draftId });
}
