import { read } from "@/lib/backend";
import UnreadCount from "./unread-count";

// Real state, not decoration: how many questions are waiting.
export default async function UnreadBadge() {
  const unread = await read<{ count: number }>("/notifications/unread");
  if (!unread) return null;
  return <UnreadCount count={unread.count} />;
}
