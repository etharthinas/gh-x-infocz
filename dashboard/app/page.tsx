import { Suspense } from "react";
import { Overview } from "@/components/Overview";

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-8 md:px-8">
      <Suspense>
        <Overview />
      </Suspense>
    </main>
  );
}
