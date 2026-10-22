import type { Metadata } from "next";
import { Suspense } from "react";
import PageHeader from "@/components/page-header";
import { FormSkeleton } from "@/components/skeletons";
import { read, type Device, type Me } from "@/lib/backend";
import Settings from "./settings";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-8 md:px-8 md:py-12">
      <PageHeader title="Settings" />
      <Suspense fallback={<FormSkeleton />}>
        <SettingsData />
      </Suspense>
    </main>
  );
}

async function SettingsData() {
  const [me, devices] = await Promise.all([read<Me>("/me"), read<Device[]>("/auth/sessions")]);
  return <Settings me={me} devices={devices ?? []} />;
}
