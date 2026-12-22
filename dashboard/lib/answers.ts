import "server-only";
import { gunzipSync } from "node:zlib";

// 베이스라인 답변 본문은 DB 용량 때문에 Supabase Storage(비공개 버킷 answers)에 있다. DB에는 빈 문자열만 남는다.
// 파일 하나 = 답변 id 100개 묶음, gzip JSON {id: 본문}. 만드는 곳: scripts/answers_storage.py
export async function archivedAnswer(id: number): Promise<string | null> {
  const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!base || !key) throw new Error("SUPABASE_URL, SUPABASE_SECRET_KEY required");
  const res = await fetch(`${base}/storage/v1/object/authenticated/answers/${Math.floor(id / 100)}.json.gz`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`storage ${res.status}`);
  const texts = JSON.parse(gunzipSync(Buffer.from(await res.arrayBuffer())).toString("utf8")) as Record<string, string>;
  return texts[id] ?? null;
}
