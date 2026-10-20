import type { Metadata } from "next";
import { Suspense } from "react";
import Logo from "@/components/logo";
import LockScreen from "./lock-screen";

export const metadata: Metadata = { title: "Locked" };

export default function Page({ searchParams }: PageProps<"/lock">) {
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-sm flex-col items-center justify-center px-4 py-10">
      <Logo />
      <Suspense fallback={<div className="h-96" />}>
        <WithNext searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function WithNext({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { next } = await searchParams;
  return <LockScreen next={typeof next === "string" ? next : "/journal"} />;
}
