import { Suspense } from "react";
import { BlogTopic } from "@/components/BlogTopic";

async function Topic({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BlogTopic id={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="mx-auto max-w-[1120px] px-4 pb-24 pt-8 md:px-6">
      <Suspense><Topic params={params} /></Suspense>
    </main>
  );
}
