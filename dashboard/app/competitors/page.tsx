import { Competitors } from "@/components/Competitors";

export const metadata = { title: "경쟁사" };

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">
      <Competitors />
    </main>
  );
}
