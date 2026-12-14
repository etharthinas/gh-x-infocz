import { Suspense } from "react";
import { Explorer } from "@/components/Explorer";

export const metadata = { title: "탐색" };

export default function Page() {
  return (
    <Suspense>
      <Explorer />
    </Suspense>
  );
}
