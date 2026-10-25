import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "../forms";

export const metadata: Metadata = { title: "Sign in" };

export default function Page({ searchParams }: PageProps<"/signin">) {
  return (
    <>
      <h1 className="text-balance text-center text-title-1">Welcome back</h1>
      <p className="mt-2 text-balance text-center text-subhead text-ink-soft">Sign in to your journal.</p>
      <Suspense fallback={<div className="mt-8 h-80" />}>
        <WithNext searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function WithNext({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { next } = await searchParams;
  return <SignInForm next={typeof next === "string" ? next : ""} />;
}
