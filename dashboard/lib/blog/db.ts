import "server-only";
import postgres from "postgres";

// blog_rw: blog 스키마 읽기·쓰기 전용. 트랜잭션 풀러라 prepare 끔. 캐시하지 않는다(상태가 계속 바뀜).
const g = globalThis as unknown as { _bsql?: postgres.Sql };
export const bsql = (g._bsql ??= postgres(process.env.BLOG_DATABASE_URL!, { prepare: false, max: 3, idle_timeout: 20, ssl: "require" }));
