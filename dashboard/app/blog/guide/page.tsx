import { readFileSync } from "node:fs";
import path from "node:path";
import { renderMd } from "@/lib/blog/md";

export const metadata = { title: "작성 가이드 | 인포시즈 GEO" };

export default function Page() {
  const md = readFileSync(path.join(process.cwd(), "lib/blog/guide.md"), "utf8");
  return (
    <main className="mx-auto max-w-[860px] px-4 pb-32 pt-10 md:px-8">
      <article className="prose-blog" dangerouslySetInnerHTML={{ __html: renderMd(md) }} />
    </main>
  );
}
