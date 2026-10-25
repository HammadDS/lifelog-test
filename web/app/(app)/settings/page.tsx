import type { Metadata } from "next";
import { Suspense } from "react";
import PageHeader from "@/components/page-header";
import { FormSkeleton } from "@/components/skeletons";
import { read, type Device, type Me } from "@/lib/backend";
import Settings from "./settings";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <main>
      <PageHeader title="Settings" />
      <div className="page pb-8">
        <Suspense fallback={<FormSkeleton />}>
          <SettingsData />
        </Suspense>
      </div>
    </main>
  );
}

async function SettingsData() {
  const [me, devices, push] = await Promise.all([
    read<Me>("/me"),
    read<Device[]>("/auth/sessions"),
    read<{ key: string | null }>("/push/key"),
  ]);
  return <Settings me={me} devices={devices ?? []} pushKey={push?.key ?? null} />;
}
