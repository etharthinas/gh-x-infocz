"use client";
import { useState } from "react";
import { INBLOG_TAGS } from "@/lib/blog/inblog-config";
import {
  emptyInblog, faqItems, h1Of, INBLOG_FIELDS, inblogHtml, inblogJsonLd, len, normalizeInblog, TAGS_MAX, type Inblog,
} from "@/lib/blog/inblog";
import type { Channel } from "@/lib/blog/types";

type Props = {
  draft: { id: string; channel: Channel; body_md: string; inblog: Inblog | null; inblog_post_id: string | null; inblog_synced_at: string | null };
  apiEnabled: boolean;
  busy: boolean;
  onSave: (x: Inblog) => Promise<boolean>;
  onPush: () => Promise<boolean>;
  onError: (m: string) => void;
};

// 인블로그 발행 항목: 칸마다 글자 수와 복사. 칸은 평소엔 글처럼 보이고, 누르면 고치고, 벗어나면 저장한다
export function InblogPanel({ draft, apiEnabled, busy, onSave, onPush, onError }: Props) {
  const saved = normalizeInblog(draft.inblog) ?? { ...emptyInblog(), title: h1Of(draft.body_md) };
  const [x, setX] = useState<Inblog>(saved);
  const [copied, setCopied] = useState<string | null>(null);
  const lang = draft.channel === "blog_en" ? "en" : "ko";

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((k) => (k === key ? null : k)), 1500);
    } catch { onError("복사 실패"); }
  }
  const save = async (next: Inblog) => {
    if (JSON.stringify(next) === JSON.stringify(saved)) return;
    if (!(await onSave(next))) setX(saved);
  };
  const toggleTag = (t: string) => {
    const tags = x.tags.includes(t) ? x.tags.filter((y) => y !== t) : x.tags.length < TAGS_MAX ? [...x.tags, t] : x.tags;
    const next = { ...x, tags };
    setX(next);
    save(next);
  };
  const faq = faqItems(draft.body_md).length;
  const copyBtn = (key: string, text: string) => (
    <button type="button" onClick={() => copy(key, text)} disabled={!text} className="btn-text justify-self-end disabled:opacity-40">
      {copied === key ? "복사됨" : "복사"}
    </button>
  );
  // 좁은 화면에서는 항목 이름을 값 위에 둔다
  const row = "grid grid-cols-[minmax(0,1fr)_56px_40px] items-start gap-x-3 border-b border-line py-2.5 md:grid-cols-[112px_minmax(0,1fr)_60px_44px]";
  const label = "col-span-3 px-2 text-[13px] text-ink-3 md:col-span-1 md:px-0";

  return (
    <section id="inblog" className="mt-16 scroll-mt-6 border-t border-line pt-6 font-sans text-[14px] text-ink">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-[15px] font-semibold">인블로그</h2>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          {draft.inblog_post_id && draft.inblog_synced_at && (
            <span className="text-[13px] text-ink-3">임시 저장 {new Date(draft.inblog_synced_at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
          )}
          <button type="button" onClick={() => copy("html", inblogHtml(draft.body_md))} className="btn-text">{copied === "html" ? "복사됨" : "본문 HTML 복사"}</button>
          {apiEnabled && (
            <button type="button" disabled={busy || !x.title || !x.slug} onClick={onPush} className="btn btn-line">
              {draft.inblog_post_id ? "인블로그 임시 글 갱신" : "인블로그에 임시 저장"}
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 border-t border-line">
        {INBLOG_FIELDS.map((f) => {
          const n = len(x[f.key]);
          const over = n > f.max;
          return (
            <div key={f.key} className={row}>
              <label htmlFor={`ib-${f.key}`} className={`${label} md:pt-1.5`}>{f.label}</label>
              <textarea
                id={`ib-${f.key}`}
                rows={1}
                value={x[f.key]}
                spellCheck={false}
                placeholder={f.required ? "비어 있음" : ""}
                onChange={(e) => setX({ ...x, [f.key]: e.target.value.replace(/\n/g, " ") })}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } if (e.key === "Escape") { setX(saved); e.currentTarget.blur(); } }}
                onBlur={() => save(normalizeInblog(x)!)}
                className={`field-sizing-content min-h-8 w-full resize-none rounded-lg bg-transparent px-2 py-1.5 leading-[1.45] outline-none transition-colors placeholder:text-ink-3 hover:bg-surface-2 focus:bg-surface-2 focus:shadow-[inset_0_0_0_1px_var(--ink-3)]`}
              />
              <span className="pt-1.5 text-right text-[12px] tabular-nums text-ink-3">
                <span className={over ? "font-medium text-red-600 dark:text-red-400" : ""}>{n}</span>/{f.max}
              </span>
              <span className="pt-1">{copyBtn(f.key, x[f.key])}</span>
            </div>
          );
        })}
        <div className={row}>
          <span className={`${label} mb-1 md:mb-0 md:pt-1`}>카테고리</span>
          <div className="flex flex-wrap gap-1.5 px-2 pt-0.5">
            {Object.keys(INBLOG_TAGS).map((t) => {
              const on = x.tags.includes(t);
              return (
                <button key={t} type="button" aria-pressed={on} disabled={busy} onClick={() => toggleTag(t)}
                  className={`rounded-md px-2 py-0.5 text-[13px] transition-colors ${on ? "bg-accent-soft font-medium text-accent" : "text-ink-3 hover:bg-surface-2 hover:text-ink"}`}>
                  {t}
                </button>
              );
            })}
          </div>
          <span className="pt-1 text-right text-[12px] tabular-nums text-ink-3">{x.tags.length}/{TAGS_MAX}</span>
          <span className="pt-0.5">{copyBtn("tags", x.tags.join(", "))}</span>
        </div>
        <div className={row}>
          <span className={`${label} mb-1 md:mb-0 md:pt-0.5`}>구조화 데이터</span>
          <span className="px-2 pt-0.5 text-ink-2">BlogPosting{faq > 0 && <>, 자주 묻는 질문 {faq}개</>}</span>
          <span />
          <span>{copyBtn("ld", JSON.stringify(inblogJsonLd(x, draft.body_md, lang), null, 2))}</span>
        </div>
      </div>
    </section>
  );
}
