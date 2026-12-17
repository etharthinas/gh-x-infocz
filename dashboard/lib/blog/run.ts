import "server-only";
import { after } from "next/server";
import type postgres from "postgres";
import { checkDraft, fixFeedback } from "./check";
import { generate, OPUS, reviewDraft, SONNET, traceBlocks, type UsageTag } from "./claude";
import { bsql } from "./db";
import { forbidden, getGuide } from "./guide";
import { buildTrace, guideItems, numberedGuide, type Trace } from "./guide-items";
import { chainStep } from "./internal";
import { fromModelOutput, isInblogChannel, normalizeInblog, withFrontmatter, type Inblog } from "./inblog";
import { draftBlocks } from "./md";
import { derivePrompt, REFRESH_RULES, researchPrompt, reviewFeedback, reviewPrompt, revisePrompt, systemPrompt, tracePrompt, writePrompt } from "./prompts";
import type { Source } from "./sources";
import { library } from "./posts";
import { deriveLang, REFRESH_NOTE, type Channel, type Review, type TopicSpec } from "./types";

type DraftRow = {
  id: number; topic_id: number; channel: Channel; parent_id: number | null; feedback: string | null; notes: string | null; sources: Source[];
  body_md: string | null; fixed: boolean; review: Review | null; inblog: Inblog | null;
};
type ParentRow = { channel: Channel; body_md: string; notes: string | null; sources: Source[]; inblog: Inblog | null };

const merge = (...lists: Source[][]) => [...new Map(lists.flat().map((x) => [x.url, x])).values()];

// 본문을 블록으로 나눠 블록별로 따른 가이드 항목을 고른다(SONNET 한 번)
export async function traceDraft(body: string, tag?: UsageTag): Promise<Trace> {
  const g = await getGuide();
  const blocks = draftBlocks(body);
  const raw = await traceBlocks(tracePrompt(numberedGuide(g.body_md), blocks), tag);
  return buildTrace(raw, guideItems(g.body_md), blocks.length, g.id);
}

// 완료된 초안의 추적만 다시 계산한다(상태는 그대로). 실패는 로그만 남긴다
export async function retrace(id: number) {
  try {
    const [d] = await bsql<{ body_md: string | null }[]>`select body_md from blog.drafts where id = ${id} and status in ('ready', 'approved')`;
    if (!d?.body_md) return;
    const trace = await traceDraft(d.body_md, { phase: "retrace", draft_id: id });
    await bsql`update blog.drafts set trace = ${bsql.json(trace)} where id = ${id} and status in ('ready', 'approved')`;
    console.log(`retrace ${id}: ${trace.blocks.length} blocks`);
  } catch (e) {
    console.error(`retrace ${id} failed:`, e);
  }
}

// 초안 한 건의 다음 한 단계만 실행한다(Vercel Hobby 300초 한도). 마지막 단계 전까지 status는 writing.
// 1) 원본이고 notes 없음 → 조사(웹 검색)  2) body_md 없음 → 집필·수정·파생
// 3) 새 원본이면 편집 검토(구성·흐름 진단) → 문제가 있으면 고쳐 쓰기 한 번  4) 점검 실패가 있고 아직 안 고침 → 자동 수정 한 번
// 5) 가이드 추적 → ready. 단계마다 저장 후 내부 호출로 다음 함수를 띄우므로 재시도는 멈춘 단계부터 이어진다.
export async function runDraft(id: number, origin: string) {
  const t0 = Date.now();
  let phase = "load";
  try {
    const [d] = await bsql<DraftRow[]>`
      select id, topic_id, channel, parent_id, feedback, notes, sources, body_md, fixed, review, inblog from blog.drafts where id = ${id}`;
    if (!d) return console.error("runDraft: draft not found", id);
    const [t] = await bsql<{ spec: TopicSpec }[]>`select spec from blog.topics where id = ${d.topic_id}`;
    const parent = d.parent_id
      ? (await bsql<ParentRow[]>`select channel, body_md, notes, sources, inblog from blog.drafts where id = ${d.parent_id}`)[0]
      : null;
    const derived = d.channel === "naver" || d.channel === "linkedin";
    // 새 기준 반영: 본문을 복사해 둔 버전. 원본은 편집 검토 + 새 기준 고쳐 쓰기, 변형은 점검 수정 + 새 기준
    const refresh = d.feedback === REFRESH_NOTE;
    // 서로 참조할 블로그 글 후보(같은 언어, 이 주제 제외). 조사 단계에는 필요 없다
    const posts = !parent && d.notes == null ? [] : await library({ lang: deriveLang(d.channel, parent?.channel ?? d.channel), excludeTopic: d.topic_id });
    const urls = posts.map((p) => p.url);
    const names = await forbidden();
    const log = () => console.log(`runDraft ${id} ${phase} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    // status = 'writing' 조건으로 저장: 중복 실행이 이미 끝난 결과를 덮어쓰지 않게
    const saved = (rows: readonly unknown[]) => {
      if (!rows.length) console.warn(`runDraft ${id} ${phase}: draft no longer writing, result dropped`);
      return rows.length > 0;
    };
    // 인블로그 항목(원본만): 모델 출력의 frontmatter에서 꺼내 inblog 열에 두고, 본문은 frontmatter를 뗀 채 저장한다.
    // 모델에게 기존 본문을 줄 때는 지금 항목을 frontmatter로 붙여 사람이 고친 값도 이어지게 한다
    const ib = isInblogChannel(d.channel);
    const split = (text: string, base: Inblog | null) =>
      ib ? fromModelOutput(text, normalizeInblog(base)) : { body: text, inblog: null };
    const shown = (body: string, x: Inblog | null) => (ib ? withFrontmatter(body, normalizeInblog(x)) : body);
    const check = (body: string, x: Inblog | null) => checkDraft(body, d.channel, t.spec.keywords, urls, names, x);
    const next = async () => {
      log();
      phase = "chain";
      await chainStep(id, origin);
    };

    if (!parent && d.notes == null) {
      phase = "research";
      const out = await generate({ model: OPUS, system: await systemPrompt(), user: researchPrompt(t.spec, d.channel), webSearch: true, maxUses: 6, effort: "medium", tag: { phase: "research", topic_id: d.topic_id, draft_id: id } });
      if (!out.text.trim()) throw new Error("empty research notes");
      if (!saved(await bsql`update blog.drafts set notes = ${out.text}, sources = ${bsql.json(out.sources)}, updated_at = now()
                 where id = ${id} and status = 'writing' returning id`)) return;
      return await next();
    }

    if (d.body_md == null) {
      let model = SONNET, user: string, base: Source[] = [];
      // 같은 채널 수정본은 부모 항목을 잇고, 다른 채널·언어로 파생할 때는 카테고리만 잇는다
      const baseIb: Inblog | null = parent?.channel === d.channel ? parent.inblog
        : parent?.inblog ? ({ tags: normalizeInblog(parent.inblog)?.tags ?? [] } as unknown as Inblog) : null;
      if (!parent) {
        phase = "write";
        model = OPUS; user = writePrompt(t.spec, d.channel, d.notes!, posts); base = d.sources;
      } else if (parent.channel === d.channel && !derived) {
        phase = "revise";
        await bsql`update blog.drafts set notes = ${parent.notes} where id = ${id}`;
        model = OPUS; user = revisePrompt(t.spec, d.channel, shown(parent.body_md, parent.inblog), d.feedback ?? "", parent.notes, posts); base = parent.sources;
      } else if (parent.channel === d.channel) {
        phase = "revise-derived";
        user = revisePrompt(t.spec, d.channel, parent.body_md, d.feedback ?? "", null, posts);
      } else {
        phase = "derive";
        user = derivePrompt(t.spec, d.channel, parent.body_md, parent.channel, posts); base = parent.sources;
      }
      const out = await generate({ model, system: await systemPrompt(), user, webSearch: false, tag: { phase, topic_id: d.topic_id, draft_id: id } });
      const o = split(out.text, baseIb);
      if (!saved(await bsql`update blog.drafts set body_md = ${o.body}, inblog = ${o.inblog ? bsql.json(o.inblog) : null}, sources = ${bsql.json(merge(base, out.sources))},
                 checks = ${bsql.json(check(o.body, o.inblog))}, updated_at = now()
                 where id = ${id} and status = 'writing' and body_md is null returning id`)) return;
      return await next();
    }

    // 편집 검토(새로 쓴 원본만): 진단 한 단계 → 문제가 있으면 고쳐 쓰기 한 단계. 사용자 수정·파생은 요청을 지키려고 건너뛴다
    // 선택 단계: 실패하면 기록만 하고 다음으로 넘어간다
    if ((!parent || (refresh && !derived)) && d.review == null) {
      phase = "review";
      let review: Review;
      try {
        const r = await reviewDraft(await systemPrompt(), reviewPrompt(t.spec, d.channel, d.body_md), { phase: "review", topic_id: d.topic_id, draft_id: id });
        review = { ...r, applied: !refresh && r.issues.length === 0 };
      } catch (e) {
        console.error(`runDraft ${id} review failed, skipping:`, e);
        review = { summary: "", issues: [], applied: !refresh, error: e instanceof Error ? e.message : String(e) };
      }
      if (!saved(await bsql`update blog.drafts set review = ${bsql.json(review)}, updated_at = now()
                 where id = ${id} and status = 'writing' and review is null returning id`)) return;
      return await next();
    }
    if ((!parent || (refresh && !derived)) && d.review && !d.review.applied) {
      phase = "review-fix";
      let out: Awaited<ReturnType<typeof generate>> | null = null;
      try {
        out = await generate({
          model: OPUS, system: await systemPrompt(), webSearch: false, tag: { phase, topic_id: d.topic_id, draft_id: id },
          user: revisePrompt(t.spec, d.channel, shown(d.body_md, d.inblog), reviewFeedback(d.review.issues, refresh), d.notes, posts),
        });
      } catch (e) {
        console.error(`runDraft ${id} review-fix failed, keeping body:`, e);
      }
      const review = { ...d.review, applied: true, ...(out ? {} : { error: "고쳐 쓰기 실패" }) };
      const o = out && split(out.text, d.inblog);
      if (!saved(o && out
        ? await bsql`update blog.drafts set body_md = ${o.body}, inblog = ${o.inblog ? bsql.json(o.inblog) : null}, sources = ${bsql.json(merge(d.sources, out.sources))},
                 checks = ${bsql.json(check(o.body, o.inblog))}, review = ${bsql.json(review)}, updated_at = now()
                 where id = ${id} and status = 'writing' and not (review->>'applied')::boolean returning id`
        : await bsql`update blog.drafts set review = ${bsql.json(review)}, updated_at = now()
                 where id = ${id} and status = 'writing' and not (review->>'applied')::boolean returning id`)) return;
      return await next();
    }

    const checks = check(d.body_md, d.inblog);
    if (!d.fixed && (checks.some((c) => !c.ok) || (refresh && derived))) {
      // 2단계와 같은 모델: 원본·원본 수정은 OPUS + 조사 메모(수정본은 2단계에서 부모 notes를 복사해 둠), 파생은 SONNET
      phase = "fix";
      // 선택 단계: 실패·시간 초과면 2단계 본문을 그대로 두고 추적으로 넘어간다
      let out: Awaited<ReturnType<typeof generate>> | null = null;
      try {
        out = await generate({
          model: derived ? SONNET : OPUS, system: await systemPrompt(), webSearch: false, tag: { phase: "fix", topic_id: d.topic_id, draft_id: id },
          user: revisePrompt(t.spec, d.channel, shown(d.body_md, d.inblog), [refresh && derived ? REFRESH_RULES : "", checks.some((c) => !c.ok) ? fixFeedback(checks) : ""].filter(Boolean).join("\n\n"), derived ? null : d.notes, posts),
        });
      } catch (e) {
        console.error(`runDraft ${id} fix failed, keeping unfixed body:`, e);
      }
      // and not fixed: 늦게 끝난 중복 실행이 이미 고친 본문을 덮어쓰지 않게
      const o = out && split(out.text, d.inblog);
      if (!saved(o && out
        ? await bsql`update blog.drafts set body_md = ${o.body}, inblog = ${o.inblog ? bsql.json(o.inblog) : null}, sources = ${bsql.json(merge(d.sources, out.sources))},
                 checks = ${bsql.json(check(o.body, o.inblog))}, fixed = true, updated_at = now()
                 where id = ${id} and status = 'writing' and not fixed returning id`
        : await bsql`update blog.drafts set fixed = true, updated_at = now() where id = ${id} and status = 'writing' and not fixed returning id`)) return;
      return await next();
    }

    phase = "trace";
    let trace: Trace | null = null;
    try {
      trace = await traceDraft(d.body_md, { phase: "trace", topic_id: d.topic_id, draft_id: id });
    } catch (e) {
      console.error(`runDraft ${id} trace failed, finishing without trace:`, e);
    }
    if (!saved(await bsql`update blog.drafts set trace = ${trace ? bsql.json(trace) : null}, status = 'ready', error = null, updated_at = now()
               where id = ${id} and status = 'writing' returning id`)) return;
    await bsql`update blog.topics set status = 'drafted', error = null, updated_at = now() where id = ${d.topic_id} and status in ('writing', 'failed')`;
    log();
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

// 새 기준 반영: 본문·조사 메모·출처를 복사한 새 버전을 만든다. runDraft는 집필을 건너뛰고 검토·수정부터 한다
export async function startRefresh(parentId: number) {
  const [row] = await bsql<{ id: number }[]>`
    insert into blog.drafts (topic_id, channel, version, parent_id, feedback, body_md, notes, sources, inblog)
    select topic_id, channel, (select max(version) + 1 from blog.drafts x where x.topic_id = d.topic_id and x.channel = d.channel),
           id, ${REFRESH_NOTE}, body_md, notes, sources, inblog
    from blog.drafts d where id = ${parentId} and body_md is not null
    returning id`;
  return row?.id ?? null;
}
