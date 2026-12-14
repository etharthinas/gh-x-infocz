import { Suspense } from "react";
import { BlogWriter } from "@/components/BlogWriter";

export const metadata = { title: "글 수정" };

async function Writer({ params }: { params: Promise<{ id: string }> }) {
  return <BlogWriter id={(await params).id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense><Writer params={params} /></Suspense>;
}
