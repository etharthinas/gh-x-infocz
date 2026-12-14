import assert from "node:assert/strict";
import { test } from "node:test";

// posts.ts는 server-only라 파서만 따로 시험한다 (같은 정규식)
test("parseRss reads items", async () => {
  const mod = await import("./rss.ts");
  const xml = `<rss><channel><item><title>제목 &amp; 부제 &apos;A&apos; &#8217;</title><link>https://blog.infocz.ai/a</link><description><![CDATA[요약]]></description><pubDate>Thu, 10 Dec 2026 05:04:33 GMT</pubDate><category>News</category><enclosure url="https://img?x=1&amp;y=2" type="image/webp"/></item></channel></rss>`;
  const [p] = mod.parseRss(xml);
  assert.equal(p.title, "제목 & 부제 'A' \u2019");
  assert.equal(p.url, "https://blog.infocz.ai/a");
  assert.equal(p.summary, "요약");
  assert.equal(p.category, "News");
  assert.equal(p.image, "https://img?x=1&y=2");
});
