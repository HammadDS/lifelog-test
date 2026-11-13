import { read } from "@/lib/backend";

// Real state, not decoration: how many questions are waiting.
export default async function UnreadBadge() {
  const unread = await read<{ count: number }>("/notifications/unread");
  if (!unread?.count) return null;
  return (
    <span className="absolute -right-2 -top-1.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-sys-red px-1 text-[12px] font-semibold leading-none text-white">
      {unread.count > 9 ? "9+" : unread.count}
      <span className="sr-only"> new questions</span>
    </span>
  );
}
