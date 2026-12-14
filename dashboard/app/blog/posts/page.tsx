import { BlogPosts } from "@/components/BlogPosts";

export const metadata = { title: "발행된 글" };

export default function Page() {
  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-0 md:px-8">
      <BlogPosts />
    </main>
  );
}
