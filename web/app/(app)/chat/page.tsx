import type { Metadata } from "next";
import { Suspense } from "react";
import { ChatSkeleton } from "@/components/skeletons";
import NewChatData from "./new-chat-data";

export const metadata: Metadata = { title: "Chat" };

// Desktop: the list on the left, a new chat on the right. Phones show just the list here (see chat-list.tsx).
export default function Page({ searchParams }: PageProps<"/chat">) {
  return (
    <div className="hidden h-full bg-raised lg:block dark:bg-surface">
      <Suspense fallback={<ChatSkeleton />}>
        <NewChatData searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
