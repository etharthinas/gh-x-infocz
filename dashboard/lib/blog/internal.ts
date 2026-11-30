// 서버가 자기 자신을 부르는 내부 호출(조사 → 집필 잇기). proxy.ts에서도 쓰므로 server-only·Next를 import하지 않는다.
const HEADER = "x-blog-internal";

export const isInternalPath = (pathname: string) => pathname.startsWith("/api/blog/internal/");

export function internalAuthorized(value: string | null | undefined, secret: string | null | undefined): boolean {
  if (!secret || !value || value.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i++) diff |= value.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

// 다음 단계를 새 함수 호출로 띄운다. 2xx가 아니면 throw → runDraft가 실패로 기록(재시도 시 notes가 있어 집필부터).
export async function chainStep(id: number, origin: string) {
  // 프로덕션은 고정 도메인으로 부른다(배포별 URL은 Deployment Protection에 막힐 수 있음). VERCEL_URL은 쓰지 않는다.
  const prod = process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const base = prod ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : origin;
  const res = await fetch(base + "/api/blog/internal/step", {
    method: "POST",
    headers: { [HEADER]: process.env.BLOG_INTERNAL_SECRET ?? "", "content-type": "application/json" },
    body: JSON.stringify({ id }),
    signal: AbortSignal.timeout(15_000),
  }).catch((e) => {
    // 응답만 늦은 경우(콜드 스타트) 다음 단계는 이미 돌고 있을 수 있다. 실패로 찍지 않는다 — 정말 안 돌았으면 6분 뒤 재시도 가능
    if ((e as Error)?.name === "TimeoutError") return console.warn(`chainStep ${id}: no response in 15s, assuming next step started`);
    throw new Error("다음 단계 호출 실패 (네트워크)");
  });
  if (res && !res.ok) throw new Error(`다음 단계 호출 실패 (${res.status})`);
}
