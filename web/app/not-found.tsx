import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-start justify-center px-4">
      <p className="font-display text-3xl font-semibold tracking-tight">Nothing here</p>
      <p className="mt-2 text-ink-soft">That page doesn&apos;t exist, or it isn&apos;t yours to see.</p>
      <Link
        href="/chat"
        className="mt-6 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98]"
      >
        Go to chat
      </Link>
    </main>
  );
}
