import { Suspense } from "react";
import { Overview } from "@/components/Overview";

export const metadata = { title: "현황" };

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-8 md:px-8">
      <Suspense>
        <Overview />
      </Suspense>
    </main>
  );
}
