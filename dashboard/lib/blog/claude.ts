import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { extractSources, finalText } from "./sources";
import type { TraceBlock } from "./guide-items";
import { DigestSchema, ReviewSchema, TopicSpecSchema, UploadTopicSchema, type Digest, type TopicSpec } from "./types";
import { bsql } from "./db";
import { addUsage, costUsd, ZERO, type Usage } from "./usage";

export type UsageTag = { phase: string; topic_id?: number | null; draft_id?: number | null };

// 호출 비용 기록. 실패해도 생성 흐름은 막지 않는다
async function record(tag: UsageTag | undefined, model: string, u: Usage) {
  if (!tag) return;
  try {
    await bsql`insert into blog.usage (topic_id, draft_id, phase, model, input, output, cache_write, cache_read, searches, cost_usd)
      values (${tag.topic_id ?? null}, ${tag.draft_id ?? null}, ${tag.phase}, ${model}, ${u.input}, ${u.output}, ${u.cache_write}, ${u.cache_read}, ${u.searches}, ${costUsd(model, u)})`;
  } catch (e) {
    console.error("usage record failed", e);
  }
}

const client = new Anthropic(); // ANTHROPIC_API_KEY

export const OPUS = "claude-opus-5-5";
export const SONNET = "claude-sonnet-5-5";

// 웹 검색이 길어지면 pause_turn으로 멈춘다. 같은 대화를 다시 보내면 서버가 이어서 한다.
export async function generate(opts: {
  model: string; system: string; user: string; webSearch: boolean;
  maxUses?: number; effort?: "low" | "medium" | "high"; budgetMs?: number; tag?: UsageTag;
}) {
  const { maxUses = 6, effort = "high", budgetMs = 270_000 } = opts;
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.user }];
  const allBlocks: unknown[] = [];
  const start = Date.now();
  let usage = ZERO;
  for (let i = 0; i < 6; i++) {
    // Vercel maxDuration(300s) 전에 우리 쪽에서 끊어 catch가 실패를 기록하게 한다
    const left = budgetMs - (Date.now() - start);
    if (left <= 0) throw new Error("generation timeout");
    const msg = await client.beta.messages
      .stream({
        model: opts.model,
        max_tokens: 64000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort },
        system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
        messages,
        ...(opts.webSearch ? { tools: [{ type: "web_search_20260209", name: "web_search", max_uses: maxUses }] } : {}),
      }, { signal: AbortSignal.timeout(left) })
      .finalMessage();

    allBlocks.push(...msg.content);
    usage = addUsage(usage, msg.usage);
    if (msg.stop_reason !== "pause_turn") await record(opts.tag, opts.model, usage);
    if (msg.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content });
      continue;
    }
    if (msg.stop_reason === "refusal") throw new Error(`refused: ${msg.stop_details?.category ?? "unknown"}`);
    if (msg.stop_reason === "max_tokens") throw new Error("max_tokens reached");

    const text = finalText(allBlocks);
    if (!text.trim()) throw new Error("empty response");
    return { text: text.trim(), sources: extractSources(allBlocks, text) };
  }
  throw new Error("too many pause_turn continuations");
}

export async function proposeTopics(system: string, user: string, tag?: UsageTag): Promise<TopicSpec[]> {
  // 출력이 길어(주제 5개 × 키워드 근거) 스트리밍으로 받는다. 비용은 파싱 전에 기록
  const Schema = z.object({ topics: z.array(TopicSpecSchema) });
  const msg = await client.messages.stream({
    model: OPUS,
    max_tokens: 32000,
    output_config: { effort: "high", format: zodOutputFormat(Schema) },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: user }],
  }, { signal: AbortSignal.timeout(270_000) }).finalMessage();
  await record(tag, OPUS, addUsage(ZERO, msg.usage));
  if (msg.stop_reason !== "end_turn") throw new Error(`topic proposal stopped: ${msg.stop_reason}`);
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return Schema.parse(JSON.parse(text)).topics;
}

const TraceSchema = z.object({ blocks: z.array(z.object({ i: z.number(), ids: z.array(z.string()), why: z.string() })) });

export async function traceBlocks(p: { system: string; user: string }, tag?: UsageTag): Promise<TraceBlock[]> {
  const res = await client.messages.parse({
    model: SONNET,
    max_tokens: 16000,
    output_config: { effort: "low", format: zodOutputFormat(TraceSchema) },
    system: [{ type: "text", text: p.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: p.user }],
  }, { signal: AbortSignal.timeout(270_000) });
  await record(tag, SONNET, addUsage(ZERO, res.usage));
  if (!res.parsed_output) throw new Error(`no parsed output (stop_reason: ${res.stop_reason})`);
  return res.parsed_output.blocks;
}

export type UploadImage = { media_type: "image/jpeg" | "image/png" | "image/webp"; data: string };

// 직접 올린 이미지·메모 → 주제 하나 (brief 포함)
export async function topicFromUpload(system: string, user: string, images: UploadImage[], tag?: UsageTag): Promise<TopicSpec> {
  const res = await client.messages.parse({
    model: OPUS,
    max_tokens: 16000,
    output_config: { effort: "medium", format: zodOutputFormat(UploadTopicSchema) },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: [
      ...images.map((im) => ({ type: "image" as const, source: { type: "base64" as const, media_type: im.media_type, data: im.data } })),
      { type: "text" as const, text: user },
    ] }],
  }, { signal: AbortSignal.timeout(270_000) });
  await record(tag, OPUS, addUsage(ZERO, res.usage));
  if (!res.parsed_output) throw new Error(`no parsed output (stop_reason: ${res.stop_reason})`);
  return res.parsed_output;
}

// 사이트 글 요점 요약 (prompts.ts digestPrompt)
export async function digestPost(p: { system: string; user: string }, tag?: UsageTag): Promise<Digest> {
  const res = await client.messages.parse({
    model: SONNET,
    max_tokens: 4000,
    output_config: { effort: "low", format: zodOutputFormat(DigestSchema) },
    system: [{ type: "text", text: p.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: p.user }],
  }, { signal: AbortSignal.timeout(120_000) });
  await record(tag, SONNET, addUsage(ZERO, res.usage));
  if (!res.parsed_output) throw new Error(`no parsed output (stop_reason: ${res.stop_reason})`);
  return res.parsed_output;
}

// 편집 검토: 구성·흐름 진단(구조화 출력). 고쳐 쓰기는 run.ts가 generate로 따로 한다
export async function reviewDraft(system: string, user: string, tag?: UsageTag) {
  const res = await client.messages.parse({
    model: OPUS,
    max_tokens: 16000,
    output_config: { effort: "medium", format: zodOutputFormat(ReviewSchema) },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: user }],
  }, { signal: AbortSignal.timeout(270_000) });
  await record(tag, OPUS, addUsage(ZERO, res.usage));
  if (!res.parsed_output) throw new Error(`no parsed output (stop_reason: ${res.stop_reason})`);
  return res.parsed_output;
}
