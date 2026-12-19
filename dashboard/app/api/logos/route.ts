import { NextResponse } from "next/server";
import { logoDomains } from "@/lib/entity";

// 업체 이름(별칭 포함) → 대표 도메인. 로고 컴포넌트가 화면마다 한 번 받는다
export async function GET() {
  return NextResponse.json(await logoDomains(), { headers: { "Cache-Control": "private, max-age=3600" } });
}
