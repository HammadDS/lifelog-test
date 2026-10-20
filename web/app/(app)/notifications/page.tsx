import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import PageHeader from "@/components/page-header";
import { MemorySkeleton } from "@/components/skeletons";
import { read, type Me, type Notice } from "@/lib/backend";
import Notices from "./notices";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8 md:py-12">
      <PageHeader
        title="Notifications"
        subtitle="Questions Lifelog wants to ask you. Each one has a reason, and there are never more than three a week."
      />
      <Suspense fallback={<MemorySkeleton />}>
        <List />
      </Suspense>
    </main>
  );
}

async function List() {
  const [notices, me] = await Promise.all([read<Notice[]>("/notifications"), read<Me>("/me")]);
  await connection();
  return (
    <>
      {me && !me.checkins_enabled && (
        <p className="mb-6 rounded-[24px] bg-sunken p-4 text-sm text-ink-soft">
          Check-ins are off, so Lifelog won&apos;t ask anything new.{" "}
          <Link href="/settings" className="font-semibold text-accent hover:underline">
            Turn them on
          </Link>
        </p>
      )}
      <Notices notices={notices ?? []} timezone={me?.timezone ?? "UTC"} now={new Date().toISOString()} />
    </>
  );
}
