import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyForm } from "../forms";

export const metadata: Metadata = { title: "Confirm your email" };

export default function Page({ searchParams }: PageProps<"/verify">) {
  return (
    <>
      <h1 className="text-balance text-center text-title-1">Confirm your email</h1>
      <p className="mt-2 text-balance text-center text-subhead text-ink-soft">So you can always get back into your journal.</p>
      <Suspense fallback={<div className="mt-8 h-24" />}>
        <WithToken searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function WithToken({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await searchParams;
  return <VerifyForm token={typeof token === "string" ? token.slice(0, 200) : ""} />;
}
