import "server-only";
import postgres from "postgres";
import { withRetry } from "../pgretry";

// blog_rw: blog 스키마 읽기·쓰기 전용. 트랜잭션 풀러라 prepare 끔. 캐시하지 않는다(상태가 계속 바뀜).
const g = globalThis as unknown as { _bsql?: postgres.Sql };
// 읽기 쿼리는 끊긴 연결이면 다시 보낸다(쓰기는 중복 방지로 그대로). 연결은 5분마다 새로 연다
export const bsql = (g._bsql ??= withRetry(postgres(process.env.BLOG_DATABASE_URL!, { prepare: false, max: 3, idle_timeout: 20, max_lifetime: 300, ssl: "require" }), { retry: "reads" }));
