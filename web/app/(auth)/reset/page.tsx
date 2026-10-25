import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetForm } from "../forms";

export const metadata: Metadata = { title: "Choose a new password" };

export default function Page({ searchParams }: PageProps<"/reset">) {
  return (
    <>
      <h1 className="text-balance text-center text-title-1">Choose a new password</h1>
      <p className="mt-2 text-balance text-center text-subhead text-ink-soft">Every device will be signed out, and this one signed back in.</p>
      <Suspense fallback={<div className="mt-8 h-64" />}>
        <WithToken searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function WithToken({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await searchParams;
  return <ResetForm token={typeof token === "string" ? token.slice(0, 200) : ""} />;
}
