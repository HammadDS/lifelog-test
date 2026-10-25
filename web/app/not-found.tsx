import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center px-4 text-center">
      <h1 className="text-large-title">Nothing here</h1>
      <p className="mt-2 text-balance text-subhead text-ink-soft">That page doesn&apos;t exist, or it isn&apos;t yours to see.</p>
      <Link href="/chat" className="btn btn-tinted mt-6">
        Go to chat
      </Link>
    </main>
  );
}
