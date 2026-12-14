import { Suspense } from "react";
import { EntityTable } from "@/components/EntityTable";
import { loadEntities } from "@/lib/entity";

export const metadata = { title: "업체" };

async function List() {
  return <EntityTable rows={await loadEntities()} />;
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">
      <Suspense fallback={<div className="skeleton h-[480px] rounded-lg" />}><List /></Suspense>
    </main>
  );
}
