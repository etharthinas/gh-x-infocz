import "server-only";
import { after } from "next/server";
import type postgres from "postgres";
import { checkDraft } from "./check";
import { generate, OPUS, SONNET } from "./claude";
import { bsql } from "./db";
import { chainStep } from "./internal";
import { derivePrompt, researchPrompt, revisePrompt, systemPrompt, writePrompt } from "./prompts";
import type { Source } from "./sources";
import type { Channel, TopicSpec } from "./types";

type DraftRow = {
  id: number; topic_id: number; channel: Channel; parent_id: number | null; feedback: string | null; notes: string | null; sources: Source[];
};
type ParentRow = { channel: Channel; body_md: string; notes: string | null; sources: Source[] };

const merge = (...lists: Source[][]) => [...new Map(lists.flat().map((x) => [x.url, x])).values()];

// 초안 한 건의 다음 한 단계만 실행한다(Vercel Hobby 300초 한도).
// 원본: notes 없으면 조사(웹 검색) → 저장 후 내부 호출로 다음 함수에서 집필. notes 있으면 집필(검색 없음).
// 같은 채널 원본 수정: 부모 notes로 집필 한 번. 파생·파생 수정: SONNET 한 번.
export async function runDraft(id: number, origin: string) {
  const t0 = Date.now();
  let phase = "load";
  try {
    const [d] = await bsql<DraftRow[]>`select id, topic_id, channel, parent_id, feedback, notes, sources from blog.drafts where id = ${id}`;
    if (!d) return console.error("runDraft: draft not found", id);
    const [t] = await bsql<{ spec: TopicSpec }[]>`select spec from blog.topics where id = ${d.topic_id}`;
    const parent = d.parent_id
      ? (await bsql<ParentRow[]>`select channel, body_md, notes, sources from blog.drafts where id = ${d.parent_id}`)[0]
      : null;
    const derived = d.channel === "naver" || d.channel === "linkedin";
    const system = systemPrompt();

    if (!parent && d.notes == null) {
      phase = "research";
      const out = await generate({ model: OPUS, system, user: researchPrompt(t.spec, d.channel), webSearch: true, maxUses: 6, effort: "medium" });
      if (!out.text.trim()) throw new Error("empty research notes");
      await bsql`update blog.drafts set notes = ${out.text}, sources = ${bsql.json(out.sources)}, updated_at = now() where id = ${id}`;
      console.log(`runDraft ${id} research ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      phase = "chain";
      await chainStep(id, origin);
      return;
    }

    let model = SONNET, user: string, base: Source[] = [];
    if (!parent) {
      phase = "write";
      model = OPUS; user = writePrompt(t.spec, d.channel, d.notes!); base = d.sources;
    } else if (parent.channel === d.channel && !derived) {
      phase = "revise";
      await bsql`update blog.drafts set notes = ${parent.notes} where id = ${id}`;
      model = OPUS; user = revisePrompt(t.spec, d.channel, parent.body_md, d.feedback ?? "", parent.notes); base = parent.sources;
    } else if (parent.channel === d.channel) {
      phase = "revise-derived";
      user = revisePrompt(t.spec, d.channel, parent.body_md, d.feedback ?? "", null);
    } else {
      phase = "derive";
      user = derivePrompt(t.spec, d.channel, parent.body_md, parent.channel);
    }
    const out = await generate({ model, system, user, webSearch: false });
    const checks = checkDraft(out.text, d.channel);
    // status = 'writing' 조건: 중복 실행이 이미 끝난 결과를 덮어쓰지 않게
    const [done] = await bsql`update blog.drafts set body_md = ${out.text}, sources = ${bsql.json(merge(base, out.sources))}, checks = ${bsql.json(checks)},
               status = 'ready', error = null, updated_at = now() where id = ${id} and status = 'writing' returning id`;
    if (!done) return console.warn(`runDraft ${id} ${phase}: draft no longer writing, result dropped`);
    await bsql`update blog.topics set status = 'drafted', error = null, updated_at = now() where id = ${d.topic_id} and status in ('writing', 'failed')`;
    console.log(`runDraft ${id} ${phase} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    const msg = (e as Error)?.name === "AbortError" || /aborted/i.test(raw) ? "생성 시간 초과 (270초). 다시 시도하세요." : raw;
    console.error(`runDraft ${id} ${phase} failed after ${((Date.now() - t0) / 1000).toFixed(1)}s:`, msg);
    try {
      const [f] = await bsql`update blog.drafts set status = 'failed', error = ${msg}, updated_at = now() where id = ${id} and status = 'writing' returning id`;
      if (f) await bsql`update blog.topics set status = 'failed', error = ${msg}, updated_at = now()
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

export const queueDraft = (id: number, origin: string) => after(() => runDraft(id, origin));
