import { NextRequest, NextResponse } from "next/server";
import { AXIS } from "@/lib/axes";
import { TABLE, col, run } from "@/lib/db";

// 값 목록이 정해지지 않은 축(도메인·회차)의 필터 후보: 많은 순 상위 60개.
export async function GET(req: NextRequest) {
  const key = req.nextUrl.searchParams.get("axis") ?? "";
  const axis = AXIS[key];
  if (!axis) return NextResponse.json({ error: "bad axis" }, { status: 400 });
  const rows = await run(
    `select ${col(key)} as v, count(*)::int as n from ${TABLE[axis.grain]} where ${key} is not null group by 1 order by 2 desc limit 60`,
  );
  return NextResponse.json(rows, { headers: { "Cache-Control": "private, max-age=3600" } });
}
