import { NextRequest, NextResponse } from "next/server";
import { crossSiteWrite } from "@/lib/blog/csrf";

// 고객사 데이터라 공개하지 않는다. DASHBOARD_PASSWORD가 있으면 Basic 인증(아이디는 아무거나).
export function proxy(req: NextRequest) {
  if (crossSiteWrite(req.method, req.headers.get("sec-fetch-site"))) return new NextResponse("cross-site request blocked", { status: 403 });
  const pw = process.env.DASHBOARD_PASSWORD;
  if (!pw) return process.env.NODE_ENV === "production" ? new NextResponse("DASHBOARD_PASSWORD not set", { status: 500 }) : NextResponse.next();
  const auth = req.headers.get("authorization") ?? "";
  const [scheme, encoded] = auth.split(" ");
  if (scheme === "Basic" && encoded) {
    const decoded = atob(encoded);
    if (decoded.slice(decoded.indexOf(":") + 1) === pw) return NextResponse.next();
  }
  return new NextResponse("인증이 필요합니다", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="infocz-geo", charset="UTF-8"' } });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
