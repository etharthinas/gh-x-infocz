import { NextRequest, NextResponse } from "next/server";
import { saveDoc } from "@/lib/blog/guide";

const bad = (m: string) => NextResponse.json({ error: m }, { status: 400 });

export async function PUT(req: NextRequest) {
  if (!req.headers.get("content-type")?.includes("application/json")) return bad("content-type must be application/json");
  const b = (await req.json().catch(() => null)) as { kind?: unknown; body_md?: unknown; note?: unknown } | null;
  const kind = b?.kind ?? "guide";
  if (kind !== "guide" && kind !== "facts") return bad("kind must be guide or facts");
  if (!b || typeof b.body_md !== "string" || b.body_md.length < 1 || b.body_md.length > 60000) return bad("body_md must be 1-60000 chars");
  if (b.note != null && (typeof b.note !== "string" || b.note.length > 200)) return bad("note must be at most 200 chars");
  const r = await saveDoc(kind, b.body_md, b.note?.trim() || null);
  return NextResponse.json({ ok: true, id: r.id });
}
