import { connection } from "next/server";
import { Suspense } from "react";
import { read, type ChatSummary, type Me } from "@/lib/backend";
import ChatList from "./chat-list";

export default function ChatLayout({ children }: LayoutProps<"/chat">) {
  return (
    // data-fullscreen: the app layout drops its tab-bar padding, so this fills the screen (the list pads itself).
    <div data-fullscreen className="grid h-[100dvh] grid-cols-1 lg:grid-cols-[20rem_1fr]">
      <Suspense fallback={<div className="hidden border-r border-line lg:block" />}>
        <List />
      </Suspense>
      <div className="min-h-0 min-w-0">{children}</div>
    </div>
  );
}

async function List() {
  const [chats, me] = await Promise.all([read<ChatSummary[]>("/conversations?limit=100"), read<Me>("/me")]);
  await connection(); // "Today" depends on the request time
  return <ChatList chats={chats ?? []} timezone={me?.timezone ?? "UTC"} now={new Date().toISOString()} />;
}
