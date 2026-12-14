import { Suspense } from "react";
import { Blog } from "@/components/Blog";

export const metadata = { title: "글 작업" };

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-8 md:px-8">
      <Suspense><Blog /></Suspense>
    </main>
  );
}
