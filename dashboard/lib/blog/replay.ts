import { checkDraft, measure, verifyFlags } from "./check.ts";
import type { Trace } from "./guide-items.ts";
import { draftBlocks } from "./md.ts";
import type { Source } from "./sources.ts";
import { CHANNEL_LABEL, type Channel, type TopicSpec } from "./types.ts";

// 작성 과정 재생: DB에 남은 기록(주제·초안·조사 메모·추적)만으로 단계를 다시 보여 준다. 모델 호출 없음.
export type Seg = { market: string; stage: string; topic: string; responses: number; mention_rate: number };
export type GapRow = Seg & { top_domains: string[] | null; sample_queries: string[] | null };
export type RDraft = {
  id: string; channel: Channel; version: number; parent_id: string | null; body_md: string | null; notes: string | null;
  sources: Source[]; trace: Trace | null; fixed: boolean; status: string; created_at: string; updated_at: string;
};
export type ReplayData = {
  topic: { id: string; spec: TopicSpec; created_at: string };
  batch: { id: string; spec: TopicSpec }[];
  drafts: RDraft[];
  segs: Seg[];
  gaps: GapRow[];
};

export const segKey = (s: Pick<Seg, "market" | "stage" | "topic">) => `${s.market}|${s.stage}|${s.topic}`;

// 주제가 나온 빈자리: 같은 시장·단계에서 근거 질의가 가장 많이 겹치는 곳, 없으면 그 시장·단계의 1위
export function matchGap(spec: TopicSpec, gaps: GapRow[]): GapRow | null {
  let best: GapRow | null = null, score = -1;
  for (const g of gaps) {
    if (g.market !== spec.market || g.stage !== spec.stage) continue;
    const s = spec.queries.filter((q) => g.sample_queries?.includes(q)).length;
    if (s > score) { best = g; score = s; }
  }
  return best;
}

const URL_RE = /https?:\/\/[^\s<>"'\])]+/g;
export const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

// 조사 메모(마크다운 목록)를 절·항목으로. 항목의 URL은 떼어 출처 칩으로 쓴다
export function parseNotes(md: string) {
  const out: { title: string; items: { text: string; urls: string[] }[] }[] = [];
  for (const line of md.split("\n")) {
    const h = line.match(/^#{1,4}\s+(.*)/);
    if (h) { out.push({ title: h[1].replace(/\*\*/g, "").trim(), items: [] }); continue; }
    const b = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/);
    if (!b) continue;
    if (!out.length) out.push({ title: "", items: [] });
    const urls: string[] = [];
    const text = b[1]
      .replace(/\[([^\]]*)\]\((https?:[^)\s]+)\)/g, (_, t, u) => (urls.push(u), t))
      .replace(URL_RE, (u) => (urls.push(u.replace(/[.,;:!?]+$/, "")), ""))
      .replace(/\*\*|`/g, "")
      .replace(/[\s,]+$/, "")
      .trim();
    out[out.length - 1].items.push({ text, urls: [...new Set(urls)] });
  }
  return out.filter((s) => s.items.length);
}

// 본문 블록을 H2 기준 절로 나눈다. 첫 절은 제목과 도입
export function sections(blocks: string[]) {
  const out: { title: string; from: number; to: number }[] = [];
  blocks.forEach((b, i) => {
    if (i === 0 || /^##\s/.test(b)) out.push({ title: b.replace(/^#{1,2}\s+/, "").split("\n")[0], from: i, to: i + 1 });
    else out[out.length - 1].to = i + 1;
  });
  if (out[0] && !/^##\s/.test(blocks[0])) out[0].title = "도입";
  return out;
}

export const plain = (md: string) => md.replace(/^#+\s+/gm, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
// 매체 카드에 보일 첫 문단: 제목·소제목을 건너뛴 첫 블록
export const opening = (raw: string) => plain(draftBlocks(raw).find((b) => !/^(#|\||[-*] |\d+\. |>|---)/.test(b)) ?? "");

export type Beat = { stage: number; key: string; ms: number; cap: string; focus?: string };

// 재생 계획: 단계별 비트(1× 기준 ms). 기록이 없는 단계는 비트가 없다
export function plan(d: ReplayData) {
  const root = d.drafts.filter((x) => !x.parent_id).sort((a, b) => Number(a.id) - Number(b.id))[0] ?? null;
  const body = root?.body_md ?? null;
  const blocks = body ? draftBlocks(body) : [];
  const secs = sections(blocks);
  const notes = root?.notes ? parseNotes(root.notes) : [];
  const checks = body && root ? checkDraft(body, root.channel) : [];
  const flags = body ? verifyFlags(body) : [];
  const size = body && root ? measure(body, root.channel).size : 0;
  const latest = new Map<Channel, RDraft>();
  for (const x of d.drafts)
    if (root && x.channel !== root.channel && x.body_md && (latest.get(x.channel)?.version ?? 0) < x.version) latest.set(x.channel, x);
  const children = [...latest.values()].sort((a, b) => Number(a.id) - Number(b.id));
  const revisions = root ? d.drafts.filter((x) => x.channel === root.channel && x.id !== root.id).length : 0;
  const trace = body ? root?.trace ?? null : null;

  const b: Beat[] = [];
  const top = d.gaps.length;
  if (d.segs.length) {
    b.push({ stage: 1, key: "map", ms: 2600, cap: `AI 답변의 인용 페이지를 시장 × 인지 단계 × 주제로 나눈 질문군 ${d.segs.length}개를 펼쳤어요`, focus: "rp-s1" });
    b.push({ stage: 1, key: "scan", ms: 3400, cap: "답변 수 × (1 − 인포시즈 언급률)로 빈자리 점수를 매기는 중" });
    b.push({ stage: 1, key: "top", ms: 2600, cap: `빈자리 상위 ${top}곳을 대표 질의·인용 도메인과 함께 골랐어요`, focus: "rp-tray" });
    b.push({ stage: 1, key: "read", ms: 3200, cap: `Claude Opus가 작성 가이드와 함께 ${top}곳을 읽는 중`, focus: "rp-tray" });
  }
  b.push({ stage: 1, key: "propose", ms: 3000, cap: `주제 ${d.batch.length}개를 제안했어요`, focus: "rp-topics" });
  b.push({ stage: 1, key: "pick", ms: 5000, cap: `이 글의 주제: ${d.topic.spec.title}`, focus: "rp-topics" });

  if (notes.length) {
    b.push({ stage: 2, key: "search", ms: 1800, cap: "Opus가 웹 검색을 시작해요 (최대 6번)", focus: "rp-s2" });
    b.push({ stage: 2, key: "sources", ms: Math.min(4000, 1200 + (root?.sources.length ?? 0) * 220), cap: `출처 ${root?.sources.length ?? 0}곳을 찾았어요` });
    notes.forEach((s, i) => b.push({ stage: 2, key: `note-${i}`, ms: Math.min(3600, 1200 + s.items.length * 450), cap: `조사 메모 정리 중 · ${s.title || "메모"}` }));
  }
  if (body && root) {
    b.push({ stage: 3, key: "outline", ms: 2200, cap: `소제목 ${secs.length - 1}개로 뼈대를 잡았어요`, focus: "rp-s3" });
    secs.forEach((s, i) => {
      const len = blocks.slice(s.from, s.to).join("").length;
      b.push({ stage: 3, key: `write-${i}`, ms: Math.min(3400, Math.max(1500, 900 + len * 1.6)), cap: `${s.title} 쓰는 중` });
    });
    b.push({ stage: 4, key: "checks", ms: 3200, cap: `자동 점검 ${checks.length}개 항목 · 통과 ${checks.filter((c) => c.ok).length}개`, focus: "rp-s4" });
    if (root.fixed) b.push({ stage: 4, key: "fix", ms: 2400, cap: "기준에 안 맞는 항목이 있어 한 번 고쳐 썼어요" });
    b.push({ stage: 4, key: "flags", ms: 2600, cap: flags.length ? `사람이 확인할 문장 ${flags.length}곳에 [확인 필요]를 달았어요` : "확인이 필요한 문장은 없었어요" });
  }
  if (trace?.blocks.length) {
    b.push({ stage: 5, key: "badges", ms: 5200, cap: `블록 ${blocks.length}개를 다시 읽고 따른 가이드 항목을 붙이는 중`, focus: "rp-s5" });
    b.push({ stage: 5, key: "summary", ms: 2800, cap: `가이드 항목 ${trace.items.length}개가 쓰였어요` });
  }
  if (children.length) b.push({ stage: 6, key: "fan", ms: 4200, cap: `원본을 매체별로 다시 썼어요 · ${children.map((c) => CHANNEL_LABEL[c.channel]).join(", ")}`, focus: "rp-s6" });
  b.push({ stage: b[b.length - 1].stage, key: "done", ms: 1500, cap: `끝났어요${body ? ` · 원본 1편${children.length ? `, 매체 변환 ${children.length}편` : ""}` : ""}` });

  return { beats: b, root, blocks, secs, notes, checks, flags, size, children, revisions, trace };
}
export type Plan = ReturnType<typeof plan>;
