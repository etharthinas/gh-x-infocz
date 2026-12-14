import { connection } from "next/server";
import { Suspense } from "react";
import { DomainTable } from "@/components/DomainTable";
import { loadDomains } from "@/lib/entity";

export const metadata = { title: "출처" };

async function List() {
  await connection(); // 빌드 때 DB를 읽지 않는다 (미리보기 배포에는 DB가 없음)
  return <DomainTable rows={await loadDomains()} />;
}

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">
      <Suspense fallback={<div className="skeleton h-[480px] rounded-lg" />}><List /></Suspense>
    </main>
  );
}
