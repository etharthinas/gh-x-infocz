import { Suspense } from "react";
import { DomainTable } from "@/components/DomainTable";
import { loadDomains } from "@/lib/entity";

export const metadata = { title: "출처" };

async function List() {
  return <DomainTable rows={await loadDomains()} />;
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">
      <Suspense fallback={<div className="skeleton h-[480px] rounded-lg" />}><List /></Suspense>
    </main>
  );
}
