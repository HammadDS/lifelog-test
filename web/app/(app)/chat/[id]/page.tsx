import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChatSkeleton } from "@/components/skeletons";
import { read, type Chat, type Me } from "@/lib/backend";
import ChatView from "./chat-view";

export const metadata: Metadata = { title: "Chat" };

export default function Page({ params }: PageProps<"/chat/[id]">) {
  return (
    <div className="h-full bg-raised dark:bg-surface">
      <Suspense fallback={<ChatSkeleton />}>
        <Open params={params} />
      </Suspense>
    </div>
  );
}

async function Open({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,12}$/.test(id)) notFound();
  const [chat, me] = await Promise.all([read<Chat>(`/conversations/${id}`), read<Me>("/me")]);
  if (!chat) notFound();
  await connection();
  // key: a fresh view per chat, so a half-typed reply never carries over to another chat
  return <ChatView key={chat.id} chat={chat} timezone={me?.timezone ?? "UTC"} now={new Date().toISOString()} />;
}
