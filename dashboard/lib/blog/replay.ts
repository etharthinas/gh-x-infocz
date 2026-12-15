import { checkDraft, measure } from "./check.ts";
import type { Trace } from "./guide-items.ts";
import { draftBlocks } from "./md.ts";
import type { Source } from "./sources.ts";
import { CHANNEL_LABEL, type Channel, type Review, type TopicSpec } from "./types.ts";
import { RULES } from "./check.ts";
import { kwChecks, topicKeywords } from "./replay-keywords.ts";

// 작성 과정 재생: DB에 남은 기록(주제·초안·조사 메모·추적)만으로 단계를 다시 보여 준다. 모델 호출 없음.
export type Seg = { market: string; stage: string; topic: string; responses: number; mention_rate: number };
export type GapRow = Seg & { missed?: number; top_domains: string[] | null; sample_queries: string[] | null };
export type RDraft = {
  id: string; channel: Channel; version: number; parent_id: string | null; body_md: string | null; notes: string | null;
  sources: Source[]; trace: Trace | null; fixed: boolean; review?: Review | null; status: string; created_at: string; updated_at: string;
};
export type ReplayData = {
  topic: { id: string; spec: TopicSpec; created_at: string };
  batch: { id: string; spec: TopicSpec }[];
  drafts: RDraft[];
  segs: Seg[];
  gaps: GapRow[];
  rules: { id: string; text: string }[]; // 작성 가이드 6절(매체별 규칙) 항목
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

export const plain = (md: string) => md.replace(/^#+\s+/gm, "").replace(/^\s*([-*+]|\d+\.)\s+/gm, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
// 매체 카드에 보일 첫 문단: 제목·소제목을 건너뛴 첫 블록
export const opening = (raw: string) => plain(draftBlocks(raw).find((b) => !/^(#|\||[-*] |\d+\. |>|---)/.test(b)) ?? "");

// [확인 필요]/[verify] 표시는 점검 단계에서 붙는 주석이라 집필 화면에서는 뺀다
const FLAG = /\[(?:확인 필요|verify)[^\]<]*\]/g;
export const stripFlags = (md: string) => md.replace(/[ \t]*\[(?:확인 필요|verify)[^\]<]*\]/g, "");

// 표시마다 그 앞 문장(평문, 최대 110자)
export function flagContexts(raw: string) {
  const out: { before: string; flag: string }[] = [];
  for (const m of raw.matchAll(FLAG)) {
    const parts = stripFlags(raw.slice(0, m.index)).split(/(?<=[.!?])\s+|\n+/).map((x) => plain(x)).filter(Boolean);
    const s = parts[parts.length - 1] ?? "";
    out.push({ before: s.length > 110 ? "…" + s.slice(-110) : s, flag: m[0] });
  }
  return out;
}

// 가이드 항목 문장의 첫 마디: "첫 문단에 답을 둔다. 정의형 …" → "첫 문단에 답을 둔다"
export function shortRule(text: string) {
  const s = plain(text).split(/(?<=[.。])\s/)[0].replace(/[.。]$/, "");
  return s.length > 40 ? s.slice(0, 38) + "…" : s;
}

export type Beat = { stage: number; key: string; ms: number; cap: string; focus?: string };

// 재생 계획: 단계별 비트(1× 기준 ms). 기록이 없는 단계는 비트가 없다
export function plan(d: ReplayData) {
  const root = d.drafts.filter((x) => !x.parent_id).sort((a, b) => Number(a.id) - Number(b.id))[0] ?? null;
  const body = root?.body_md ?? null;
  const blocks = body ? draftBlocks(body) : [];
  const secs = sections(blocks);
  const notes = root?.notes ? parseNotes(root.notes) : [];
  const kws = topicKeywords(d.topic.spec); // 키워드 이전 주제는 빈 배열 → 키워드 비트 없음
  const checks = body && root ? [...checkDraft(body, root.channel), ...kwChecks(body, root.channel, kws)] : [];
  const flags = body ? flagContexts(body) : [];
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
  if (kws.length) {
    const pk = kws.find((k) => k.role === "primary");
    b.push({ stage: 1, key: "kw", ms: Math.min(5200, 1800 + kws.length * 550), cap: `키워드 고르기, 엔진이 이 질문군에서 실제로 검색한 말 ${kws.length}개`, focus: "rp-kw" });
    b.push({ stage: 1, key: "kw-pick", ms: 3400, cap: pk ? `주 키워드는 ${pk.term}, 키워드마다 들어갈 자리를 정했어요` : "키워드마다 들어갈 자리를 정했어요" });
  }

  if (notes.length) {
    b.push({ stage: 2, key: "search", ms: 1800, cap: "Opus가 웹 검색을 시작해요 (최대 6번)", focus: "rp-s2" });
    b.push({ stage: 2, key: "sources", ms: Math.min(4000, 1200 + (root?.sources.length ?? 0) * 220), cap: `출처 ${root?.sources.length ?? 0}곳을 찾았어요` });
    notes.forEach((s, i) => b.push({ stage: 2, key: `note-${i}`, ms: Math.min(3600, 1200 + s.items.length * 450), cap: `조사 메모 정리 중, ${s.title || "메모"}` }));
  }
  if (body && root) {
    b.push({ stage: 3, key: "outline", ms: 2200, cap: `소제목 ${secs.length - 1}개로 뼈대를 잡았어요`, focus: "rp-s3" });
    const text = new Map(root.trace?.items.map((x) => [x.id, x.text]) ?? []);
    secs.forEach((s, i) => {
      const len = blocks.slice(s.from, s.to).join("").length;
      const rule = root.trace?.blocks.find((t) => t.i >= s.from && t.i < s.to)?.ids[0];
      b.push({ stage: 3, key: `write-${i}`, ms: Math.min(5200, Math.max(2000, 800 + len * 1.1 + (s.to - s.from) * 450)),
        cap: `${s.title} 쓰는 중${rule && text.has(rule) ? `, ${rule} ${shortRule(text.get(rule)!)}` : ""}` });
    });
    if (root.review?.issues.length) b.push({ stage: 4, key: "review", ms: 2800, cap: `편집 검토에서 구성·흐름 문제 ${root.review.issues.length}곳을 찾아 고쳐 썼어요` });
    b.push({ stage: 4, key: "checks", ms: 3200, cap: `자동 점검 ${checks.length}개 항목, 통과 ${checks.filter((c) => c.ok).length}개`, focus: "rp-s4" });
    if (root.fixed) b.push({ stage: 4, key: "fix", ms: 2400, cap: "기준에 안 맞는 항목이 있어 한 번 고쳐 썼어요" });
    b.push({ stage: 4, key: "flags", ms: 2600, cap: flags.length ? `팩트 시트에 없는 주장 ${flags.length}곳에 [확인 필요]를 붙였어요` : "팩트 시트와 어긋나는 주장은 없었어요" });
  }
  if (trace?.blocks.length) {
    const count = new Map<string, number>();
    for (const t of trace.blocks) for (const id of t.ids) count.set(id, (count.get(id) ?? 0) + 1);
    const best = trace.items.reduce((a, x) => ((count.get(x.id) ?? 0) > (count.get(a.id) ?? 0) ? x : a), trace.items[0]);
    b.push({ stage: 5, key: "summary", ms: 4800, cap: `가장 많이 따른 규칙: ${best.id} ${shortRule(best.text)} (${count.get(best.id)}곳)`, focus: "rp-s5" });
  }
  if (children.length) {
    b.push({ stage: 6, key: "fan", ms: 2600, cap: `원본을 매체별로 다시 썼어요, ${children.map((c) => CHANNEL_LABEL[c.channel]).join(", ")}`, focus: "rp-s6" });
    children.forEach((c, i) => b.push({ stage: 6, key: `why-${i}`, ms: 4200, cap: `${CHANNEL_LABEL[c.channel]}: 매체 규칙에 맞춰 바꾼 곳` }));
  }
  b.push({ stage: b[b.length - 1].stage, key: "done", ms: 1500, cap: `끝났어요${body ? `, 원본 1편${children.length ? `, 매체 변환 ${children.length}편` : ""}` : ""}` });

  return { beats: b, root, blocks, secs, notes, kws, checks, flags, size, children, revisions, trace };
}
export type Plan = ReturnType<typeof plan>;

// ── 매체 변환: 원본 → 변형 비교 (저장된 두 본문과 가이드 6절만 사용) ──
const REFS = /^##\s*(참고 자료|References|Sources)\s*$/;
export function stats(raw: string, ch: Channel) {
  const blocks = draftBlocks(raw);
  const paras = blocks.filter((b) => !/^(#|\||[-*] |\d+\. |>|---)/.test(b));
  const body = splitBody(raw);
  return {
    size: measure(raw, ch).size, unit: RULES[ch].unit === "words" ? "단어" : "자",
    h2: blocks.filter((b) => /^##\s/.test(b) && !REFS.test(b)).length,
    tables: blocks.filter((b) => /^\|/.test(b)).length,
    paras: paras.length,
    avg: paras.length ? Math.round(paras.reduce((a, b) => a + plain(b).length, 0) / paras.length) : 0,
    lang: (body.match(/[가-힣]/g)?.length ?? 0) > body.length * 0.1 ? "한국어" : "영어",
    tags: body.match(/(?:^|\s)#[^\s#]+/g)?.length ?? 0,
    link: /https?:\/\/\S+\s*$/.test(body.trim()) || /원본|original/i.test(blocks.slice(-3).join(" ")),
    first: plain(blocks.find((b) => !/^#/.test(b)) ?? ""),
  };
}
const splitBody = (raw: string) => draftBlocks(raw).join("\n\n");
export type Stats = ReturnType<typeof stats>;

// 문자 2-gram 겹침으로 변형 문단이 원본 어느 블록에서 왔는지 찾는다(번역은 겹침이 낮아 null)
export function sourceBlock(blocks: string[], text: string): number | null {
  const grams = (t: string) => { const s = plain(t).replace(/\s/g, ""), g = new Set<string>(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };
  const a = grams(text);
  let best = -1, score = 0;
  blocks.forEach((b, i) => {
    const g = grams(b); let n = 0;
    for (const x of a) if (g.has(x)) n++;
    const sc = n / Math.max(1, a.size); // 변형 문장의 2-gram 가운데 원본 블록에 있는 비율
    if (sc > score) { score = sc; best = i; }
  });
  return score >= 0.35 ? best : null;
}

const SECTION: Record<Channel, string> = { blog_ko: "6.1", naver: "6.2", linkedin: "6.3", blog_en: "6.4" };
export type Change = { id: string; rule: string; effect: string; ok?: boolean; traced: boolean };

// 매체 규칙 → 원본 대비 바뀐 점. 수치로 잴 수 있는 규칙은 측정값, 아니면 변형 초안 추적의 이유
export function changes(root: RDraft, child: RDraft, rules: { id: string; text: string }[]): Change[] {
  const a = stats(root.body_md!, root.channel), b = stats(child.body_md!, child.channel), R = RULES[child.channel];
  const used = new Map<string, string>();
  for (const t of child.trace?.blocks ?? []) for (const id of t.ids) if (!used.has(id)) used.set(id, t.why);
  const n = (x: number) => x.toLocaleString("ko-KR");
  const out: Change[] = [];
  for (const r of rules.filter((x) => x.id.startsWith(SECTION[child.channel] + "-"))) {
    const t = r.text;
    let effect = "", ok: boolean | undefined;
    if (/[\d,]+\s*~\s*[\d,]+\s*(자|words)/i.test(t)) { effect = `${n(a.size)}${a.unit} → ${n(b.size)}${b.unit}`; ok = b.size >= R.min && b.size <= R.max; }
    else if (/소제목|H2/.test(t)) { effect = `소제목 ${a.h2}개 → ${b.h2}개`; ok = b.h2 >= R.h2[0] && b.h2 <= R.h2[1]; }
    else if (/표 ?1개|비교 표/.test(t)) { effect = `표 ${a.tables}개 → ${b.tables}개`; ok = b.tables >= 1; }
    else if (/태그/.test(t)) { effect = `태그 ${b.tags}개`; ok = b.tags > 0; }
    else if (/문단은|짧은 문단/.test(t)) effect = `문단 평균 ${n(a.avg)}자 → ${n(b.avg)}자`;
    else if (/첫 (두|2~3) ?(줄|문장)|Answer-first/i.test(t)) {
      const paras = draftBlocks(root.body_md!).filter((x) => !/^(#|\||---)/.test(x));
      const k = b.lang !== a.lang ? null : sourceBlock(paras, b.first);
      effect = `“${b.first.slice(0, 34)}${b.first.length > 34 ? "…" : ""}”${k != null ? ` ← 원본 ${k + 1}번째 문단` : ""}`;
    }
    else if (/원본 링크/.test(t)) { effect = b.link ? "끝에 원본 링크" : "원본 링크 없음"; ok = b.link; }
    else if (/영문으로|English/i.test(t) && a.lang !== b.lang) effect = `${a.lang} → ${b.lang}`;
    else if (used.has(r.id)) effect = used.get(r.id)!;
    if (effect) out.push({ id: r.id, rule: shortRule(t), effect, ok, traced: used.has(r.id) });
  }
  if (a.lang !== b.lang && !out.some((x) => x.effect.includes("→ 영어") || x.effect.includes("→ 한국어")))
    out.unshift({ id: "", rule: "독자 언어에 맞춰 다시 쓰기", effect: `${a.lang} → ${b.lang}`, traced: false });
  return out;
}
