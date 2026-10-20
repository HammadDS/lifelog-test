import { read } from "@/lib/backend";

// Real state, not decoration: how many questions are waiting.
export default async function UnreadBadge() {
  const unread = await read<{ count: number }>("/notifications/unread");
  if (!unread?.count) return null;
  return (
    <span className="absolute -right-2 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold leading-none text-accent-ink ring-2 ring-surface">
      {unread.count > 9 ? "9+" : unread.count}
      <span className="sr-only"> new questions</span>
    </span>
  );
}
