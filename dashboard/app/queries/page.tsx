import { PanelQueries } from "@/components/PanelQueries";

export const metadata = { title: "측정 질문" };

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">
      <PanelQueries />
    </main>
  );
}
