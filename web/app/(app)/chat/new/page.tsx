import type { Metadata } from "next";
import { Suspense } from "react";
import { ChatSkeleton } from "@/components/skeletons";
import NewChatData from "../new-chat-data";

export const metadata: Metadata = { title: "New chat" };

export default function Page({ searchParams }: PageProps<"/chat/new">) {
  return (
    <div className="h-full bg-raised dark:bg-surface">
      <Suspense fallback={<ChatSkeleton />}>
        <NewChatData searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
