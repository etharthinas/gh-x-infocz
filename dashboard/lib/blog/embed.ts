import "server-only";

// Voyage 임베딩 (링크 추천 벡터 검색). 글 조각은 "document", 편집기에서 선택한 문장은 "query"로 만든다.
// 모델·차원을 바꾸면 db/blog.sql의 vector(1024)와 저장된 조각을 모두 다시 만들어야 한다
export const EMBED_MODEL = "voyage-4";

// retries: 분당 한도(429)에 걸리면 1분 기다렸다 다시 보내는 횟수. 편집기 추천(query)은 기다리지 않는다
export async function embed(input: string[], input_type: "query" | "document", retries = 0): Promise<number[][]> {
  if (!input.length) return [];
  const r = await fetch("https://api.voyageai.com/v1/embeddings", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.VOYAGE_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ input, model: EMBED_MODEL, input_type }),
    signal: AbortSignal.timeout(60_000),
  });
  if (r.status === 429 && retries > 0) {
    await new Promise((ok) => setTimeout(ok, 61_000));
    return embed(input, input_type, retries - 1);
  }
  if (!r.ok) throw new Error(`voyage ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = (await r.json()) as { data: { embedding: number[]; index: number }[]; usage: { total_tokens: number } };
  if (input_type === "document") console.log(`voyage: ${input.length} chunks, ${j.usage.total_tokens} tokens`);
  return j.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

// pgvector 입력 형식 '[0.1,0.2,…]'
export const vec = (v: number[]) => `[${v.join(",")}]`;
