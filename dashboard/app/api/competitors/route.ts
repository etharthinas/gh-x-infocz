import { revalidateTag } from "next/cache";
import { connection, NextRequest, NextResponse } from "next/server";
import { bsql } from "@/lib/blog/db";

// 설정 > 경쟁사: 경쟁사 등록, 별칭·시장·도메인 고치기, 추적 켜고 끄기 (db/competitors.sql).
// 등록하거나 별칭을 더하면 DB가 매일 측정 답변에서 바로 다시 찾고(약 1초), 베이스라인 답변은 매시 새로 고침 때 찾는다.
export const maxDuration = 60;

export type CompetitorRow = {
  id: number; name: string; aliases: string[]; markets: string[]; domains: string[]; tracked: boolean;
  rate: number | null; answers: number; panel_answers: number; pending: boolean;
};
const MARKETS = ["kr_ax", "kr_security", "us_security"];
const bad = (m: string, status = 400) => NextResponse.json({ error: m }, { status });
const msg = (e: unknown) => {
  const m = (e as { message?: string })?.message ?? "";
  return /[가-힣]/.test(m) ? m : "저장하지 못했어요";
};
const strs = (v: unknown, max: number) =>
  Array.isArray(v) && v.length <= max && v.every((x) => typeof x === "string" && x.length <= 200) ? (v as string[]) : null;

export async function GET() {
  await connection();
  const rows = await bsql<CompetitorRow[]>`
    select id, name, aliases, markets, domains, tracked, rate, answers, panel_answers, pending
    from blog.competitors order by tracked desc, rate desc nulls last, name`;
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as
    { action?: string; id?: number; name?: string; aliases?: unknown; markets?: unknown; domains?: unknown; on?: boolean } | null;
  if (!b) return bad("json required");
  const id = Number(b.id);
  try {
    let out: unknown = { ok: true };
    if (b.action === "add" || b.action === "edit") {
      const aliases = strs(b.aliases ?? [], 30), domains = strs(b.domains ?? [], 10), markets = strs(b.markets, 3);
      if (!aliases || !domains || !markets || !markets.every((m) => MARKETS.includes(m))) return bad("aliases, markets, domains required");
      if (b.action === "add") {
        if (typeof b.name !== "string" || b.name.length > 100) return bad("name required");
        const [r] = await bsql<{ r: object }[]>`select blog.competitor_add(${b.name}, ${aliases}::text[], ${markets}::text[], ${domains}::text[]) as r`;
        out = { ok: true, ...r.r };
      } else {
        if (!Number.isSafeInteger(id) || id <= 0) return bad("id required");
        const [r] = await bsql<{ r: object }[]>`select blog.competitor_edit(${id}, ${aliases}::text[], ${markets}::text[], ${domains}::text[]) as r`;
        out = { ok: true, ...r.r };
      }
    } else if (b.action === "track") {
      if (!Number.isSafeInteger(id) || id <= 0 || typeof b.on !== "boolean") return bad("id, on required");
      await bsql`select blog.competitor_track(${id}, ${b.on})`;
    } else return bad("unknown action");
    // 현황 브랜드별 언급률과 분석 > 업체의 캐시를 비운다 (다음 방문 때 새로 읽는다)
    revalidateTag("entities", { expire: 0 });
    return NextResponse.json(out);
  } catch (e) {
    return bad(msg(e), 409);
  }
}
