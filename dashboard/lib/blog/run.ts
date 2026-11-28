import "server-only";
import { after } from "next/server";
import type postgres from "postgres";
import { checkDraft } from "./check";
import { generate, OPUS, SONNET } from "./claude";
import { bsql } from "./db";
import { derivePrompt, revisePrompt, systemPrompt, writePrompt } from "./prompts";
import type { Channel, TopicSpec } from "./types";

type DraftRow = { id: number; topic_id: number; channel: Channel; parent_id: number | null; feedback: string | null };

// 초안 한 건을 생성한다. 부모가 없으면 원본 작성, 부모가 같은 채널이면 수정, 다른 채널이면 파생.
export async function runDraft(id: number) {
  try {
    const [d] = await bsql<DraftRow[]>`select id, topic_id, channel, parent_id, feedback from blog.drafts where id = ${id}`;
    if (!d) return console.error("runDraft: draft not found", id);
    const [t] = await bsql<{ spec: TopicSpec }[]>`select spec from blog.topics where id = ${d.topic_id}`;
    const parent = d.parent_id
      ? (await bsql<{ channel: Channel; body_md: string }[]>`select channel, body_md from blog.drafts where id = ${d.parent_id}`)[0]
      : null;
    const derived = d.channel === "naver" || d.channel === "linkedin";
    const { model, user, webSearch } = !parent
      ? { model: OPUS, user: writePrompt(t.spec, d.channel), webSearch: true }
      : parent.channel === d.channel
        ? derived
          ? { model: SONNET, user: revisePrompt(t.spec, d.channel, parent.body_md, d.feedback ?? ""), webSearch: false }
          : { model: OPUS, user: revisePrompt(t.spec, d.channel, parent.body_md, d.feedback ?? ""), webSearch: true }
        : { model: SONNET, user: derivePrompt(t.spec, d.channel, parent.body_md), webSearch: false };
    const out = await generate({ model, system: systemPrompt(), user, webSearch });
    const checks = checkDraft(out.text, d.channel);
    await bsql`update blog.drafts set body_md = ${out.text}, sources = ${bsql.json(out.sources)}, checks = ${bsql.json(checks)},
               status = 'ready', error = null, updated_at = now() where id = ${id}`;
    await bsql`update blog.topics set status = 'drafted', error = null, updated_at = now() where id = ${d.topic_id} and status in ('writing', 'failed')`;
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    const msg = (e as Error)?.name === "AbortError" || /aborted/i.test(raw) ? "생성 시간 초과 (700초). 다시 시도하세요." : raw;
    console.error("runDraft", id, msg);
    try {
      await bsql`update blog.drafts set status = 'failed', error = ${msg}, updated_at = now() where id = ${id}`;
      await bsql`update blog.topics set status = 'failed', error = ${msg}, updated_at = now()
                 where id = (select topic_id from blog.drafts where id = ${id}) and status = 'writing'`;
    } catch (e2) {
      console.error("runDraft: could not record failure", id, e2);
    }
  }
}

// 초안 행만 만든다(트랜잭션 핸들을 받을 수 있다). 생성은 커밋 뒤에 queueDraft로 건다.
export async function startDraft(
  topicId: number, channel: Channel, parentId: number | null, feedback: string | null, sql: postgres.Sql | postgres.TransactionSql = bsql,
) {
  const [row] = await (sql as postgres.Sql)<{ id: number }[]>`
    insert into blog.drafts (topic_id, channel, version, parent_id, feedback)
    values (${topicId}, ${channel},
            (select coalesce(max(version), 0) + 1 from blog.drafts where topic_id = ${topicId} and channel = ${channel}),
            ${parentId}, ${feedback})
    returning id`;
  return row.id;
}

export const queueDraft = (id: number) => after(() => runDraft(id));
