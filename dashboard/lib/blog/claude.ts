import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { TopicSpecSchema, type TopicSpec } from "./types";

const client = new Anthropic(); // ANTHROPIC_API_KEY

export const OPUS = "claude-opus-5-5";
export const SONNET = "claude-sonnet-5-5";

type Source = { url: string; title: string };

// 웹 검색이 길어지면 pause_turn으로 멈춘다. 같은 대화를 다시 보내면 서버가 이어서 한다.
export async function generate(opts: { model: string; system: string; user: string; webSearch: boolean }) {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.user }];
  for (let i = 0; i < 6; i++) {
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
      })
      .finalMessage();

    if (msg.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content });
      continue;
    }
    if (msg.stop_reason === "refusal") throw new Error(`refused: ${msg.stop_details?.category ?? "unknown"}`);
    if (msg.stop_reason === "max_tokens") throw new Error("max_tokens reached");

    const sources = new Map<string, Source>();
    let text = "";
    for (const b of msg.content) {
      if (b.type !== "text") continue;
      text += b.text;
      for (const c of b.citations ?? []) {
        if (c.type === "web_search_result_location") sources.set(c.url, { url: c.url, title: c.title ?? c.url });
      }
    }
    if (!text.trim()) throw new Error("empty response");
    return { text: text.trim(), sources: [...sources.values()] };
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
