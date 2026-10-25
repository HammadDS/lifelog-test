import { BellSlash } from "@phosphor-icons/react/ssr";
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
    <main>
      <PageHeader
        title="Notifications"
        subtitle="One question a day, each with a reason, and a look back at your week on Saturdays."
      />
      <div className="page pb-8">
        <Suspense fallback={<MemorySkeleton />}>
          <List />
        </Suspense>
      </div>
    </main>
  );
}

async function List() {
  const [notices, me] = await Promise.all([read<Notice[]>("/notifications"), read<Me>("/me")]);
  await connection();
  return (
    <>
      {me && !me.checkins_enabled && (
        <div className="card mb-8 flex items-center gap-3 p-4">
          <span className="icon-tile bg-sys-gray">
            <BellSlash size={18} weight="fill" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 text-subhead text-ink-soft">Check-ins are off, so Lifelog won&apos;t ask anything new.</p>
          <Link href="/settings" className="btn btn-tinted btn-sm shrink-0">
            Turn them on
          </Link>
        </div>
      )}
      <Notices notices={notices ?? []} timezone={me?.timezone ?? "UTC"} now={new Date().toISOString()} />
    </>
  );
}
