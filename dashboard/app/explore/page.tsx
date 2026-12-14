import { Suspense } from "react";
import { Explorer } from "@/components/Explorer";

export const metadata = { title: "항목별 분석" };

export default function Page() {
  return (
    <Suspense>
      <Explorer />
    </Suspense>
  );
}
