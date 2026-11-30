import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { bsql } from "./db";

export type DocKind = "guide" | "facts";
type Doc = { id: number | null; body_md: string; note: string | null; created_at: string | null };

// 종류별 최신 행이 현재 문서. 테이블이 없거나 비어 있으면 번들된 lib/blog/<kind>.md
export async function getDoc(kind: DocKind): Promise<Doc> {
  try {
    const [r] = await bsql<Doc[]>`select id, body_md, note, created_at from blog.guides where kind = ${kind} order by id desc limit 1`;
    if (r) return r;
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code !== "42P01" && code !== "42703") throw e;
  }
  return { id: null, body_md: readFileSync(path.join(process.cwd(), `lib/blog/${kind}.md`), "utf8"), note: null, created_at: null };
}

export const getGuide = () => getDoc("guide");

export async function saveDoc(kind: DocKind, body_md: string, note: string | null) {
  const [r] = await bsql<{ id: number }[]>`insert into blog.guides (kind, body_md, note) values (${kind}, ${body_md}, ${note}) returning id`;
  return r;
}
