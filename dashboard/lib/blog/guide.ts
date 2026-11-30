import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { bsql } from "./db";

type Guide = { id: number | null; body_md: string; note: string | null; created_at: string | null };

// 최신 행이 현재 가이드. 테이블이 없거나 비어 있으면 번들된 guide.md
export async function getGuide(): Promise<Guide> {
  try {
    const [r] = await bsql<Guide[]>`select id, body_md, note, created_at from blog.guides order by id desc limit 1`;
    if (r) return r;
  } catch (e) {
    if ((e as { code?: string })?.code !== "42P01") throw e;
  }
  return { id: null, body_md: readFileSync(path.join(process.cwd(), "lib/blog/guide.md"), "utf8"), note: null, created_at: null };
}

export async function saveGuide(body_md: string, note: string | null) {
  const [r] = await bsql<{ id: number }[]>`insert into blog.guides (body_md, note) values (${body_md}, ${note}) returning id`;
  return r;
}
