import { connection } from "next/server";
import { Suspense } from "react";
import { EntityTable } from "@/components/EntityTable";
import { loadEntities } from "@/lib/entity";

export const metadata = { title: "업체" };

async function List() {
  await connection(); // 빌드 때 DB를 읽지 않는다 (미리보기 배포에는 DB가 없음)
  return <EntityTable rows={await loadEntities()} />;
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">
      <Suspense fallback={<div className="skeleton h-[480px] rounded-lg" />}><List /></Suspense>
    </main>
  );
}
