import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import PageHeader from "@/components/page-header";
import { MemorySkeleton } from "@/components/skeletons";
import { read, type Interest, type Me } from "@/lib/backend";
import Memory from "./memory";

export const metadata: Metadata = { title: "Memory" };

export default function Page() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-12">
      <PageHeader
        title="What Lifelog remembers"
        subtitle="Everything here came from your chats. Fix anything that's wrong, or make Lifelog forget it."
      />
      <Suspense fallback={<MemorySkeleton />}>
        <MemoryData />
      </Suspense>
    </main>
  );
}

async function MemoryData() {
  const [interests, me] = await Promise.all([read<Interest[]>("/profile"), read<Me>("/me")]);
  await connection(); // "last mentioned 3 days ago" depends on the request time
  return <Memory interests={interests ?? []} timezone={me?.timezone ?? "UTC"} now={new Date().toISOString()} />;
}
