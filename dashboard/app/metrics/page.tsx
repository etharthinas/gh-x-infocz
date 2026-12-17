import { readFileSync } from "node:fs";
import path from "node:path";
import { DocLayout } from "@/components/DocLayout";
import { docHeads } from "@/lib/doc-heads";
import { renderMd } from "@/lib/blog/md";

export const metadata = { title: "지표 설명" };

// 현황 지표의 정의와 계산 기준 (lib/metrics.md). 계산을 바꾸면 이 문서도 같이 고친다
const body = readFileSync(path.join(process.cwd(), "lib/metrics.md"), "utf8");

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-32 pt-0 md:px-8">
      <DocLayout heads={docHeads(body)}>
        <article className="prose-blog" dangerouslySetInnerHTML={{ __html: renderMd(body) }} />
      </DocLayout>
    </main>
  );
}
