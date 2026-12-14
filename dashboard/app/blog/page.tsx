import { Suspense } from "react";
import { Blog } from "@/components/Blog";

export const metadata = { title: "글 작업 | 인포시즈 GEO" };

export default function Page() {
  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-24 pt-10 md:px-8 md:pt-14">
      <Suspense><Blog /></Suspense>
    </main>
  );
}
