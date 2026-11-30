import type postgres from "postgres";

// Supabase 풀러가 쉬던 연결을 끊으면 그 연결로 보낸 쿼리가 CONNECTION_CLOSED로 실패한다.
// 풀은 다음 쿼리에서 새 연결을 열므로, 같은 쿼리를 잠깐 뒤 다시 보내면 된다.
const DROPPED = new Set(["CONNECTION_CLOSED", "CONNECTION_DESTROYED", "CONNECTION_ENDED", "ECONNRESET", "EPIPE", "ETIMEDOUT"]);
export const dropped = (e: unknown) => DROPPED.has((e as { code?: string } | null)?.code ?? "");

export async function retryDropped<T>(fn: () => PromiseLike<T>, tries = 3, waitMs = 200): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (!dropped(e) || i >= tries) throw e;
      console.warn(`db: connection dropped, retry ${i}/${tries - 1}`);
      await new Promise((r) => setTimeout(r, waitMs * i));
    }
  }
}

// 쓰기는 이미 반영됐는데 응답만 끊겼을 수 있어 다시 보내지 않는다(중복 insert 방지). 읽기만 재시도.
const isRead = (s: TemplateStringsArray) => !/\b(insert|update|delete|merge|truncate|alter|create|drop|grant)\b/i.test(s.join(" "));

// 태그 템플릿(sql`...`)과 sql.unsafe를 재시도로 감싼다. 나머지(json, begin 등)는 그대로.
// retry: "reads"면 쓰기 쿼리는 감싸지 않는다. 감싼 호출은 PendingQuery 대신 Promise를 돌려준다(await로만 쓴다).
export function withRetry<T extends postgres.Sql>(sql: T, { retry }: { retry: "reads" | "all" }): T {
  return new Proxy(sql, {
    apply(target, self, args) {
      const s = args[0] as TemplateStringsArray;
      const tagged = Array.isArray(s) && "raw" in s;
      if (!tagged || (retry === "reads" && !isRead(s))) return Reflect.apply(target, self, args);
      return retryDropped(() => Reflect.apply(target, self, args));
    },
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (prop === "unsafe" && retry === "all") return (...a: unknown[]) => retryDropped(() => (v as (...x: unknown[]) => PromiseLike<unknown>).apply(target, a));
      return v;
    },
  });
}
