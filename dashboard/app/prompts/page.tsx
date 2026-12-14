import { Suspense } from "react";
import { Prompts } from "@/components/Prompts";

export const metadata = { title: "질문별 결과" };

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-8 md:px-8">
      <Suspense>
        <Prompts />
      </Suspense>
    </main>
  );
}
