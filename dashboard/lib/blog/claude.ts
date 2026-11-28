import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { extractSources, finalText } from "./sources";
import { TopicSpecSchema, type TopicSpec } from "./types";

const BUDGET_MS = 700_000;
const client = new Anthropic(); // ANTHROPIC_API_KEY

export const OPUS = "claude-opus-5-5";
export const SONNET = "claude-sonnet-5-5";

// 웹 검색이 길어지면 pause_turn으로 멈춘다. 같은 대화를 다시 보내면 서버가 이어서 한다.
export async function generate(opts: { model: string; system: string; user: string; webSearch: boolean }) {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.user }];
  const allBlocks: unknown[] = [];
  const start = Date.now();
  for (let i = 0; i < 6; i++) {
    // Vercel maxDuration(800s) 전에 우리 쪽에서 끊어 catch가 실패를 기록하게 한다
    const left = BUDGET_MS - (Date.now() - start);
    if (left <= 0) throw new Error("generation timeout");
    const msg = await client.beta.messages
      .stream({
        model: opts.model,
        max_tokens: 64000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "high" },
        system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
        messages,
        ...(opts.webSearch ? { tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 8 }] } : {}),
      }, { signal: AbortSignal.timeout(left) })
      .finalMessage();

    allBlocks.push(...msg.content);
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

export async function proposeTopics(system: string, user: string): Promise<TopicSpec[]> {
  const res = await client.messages.parse({
    model: OPUS,
    max_tokens: 16000,
    output_config: { effort: "high", format: zodOutputFormat(z.object({ topics: z.array(TopicSpecSchema) })) },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: user }],
  });
  if (!res.parsed_output) throw new Error(`no parsed output (stop_reason: ${res.stop_reason})`);
  return res.parsed_output.topics;
}
