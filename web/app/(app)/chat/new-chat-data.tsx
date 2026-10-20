import { connection } from "next/server";
import { read, type Day, type Me } from "@/lib/backend";
import { greeting, todayIn } from "@/lib/format";
import { promptFor } from "@/lib/prompts";
import NewChat from "./new-chat";

/** Server half of the new-chat screen, shared by /chat (desktop) and /chat/new. */
export default async function NewChatData({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { prompt } = await searchParams;
  const [me, unread] = await Promise.all([read<Me>("/me"), read<{ count: number }>("/notifications/unread")]);
  await connection(); // greeting and "today" depend on the request time
  const now = new Date();
  const timezone = me?.timezone ?? "UTC";
  const today = todayIn(timezone, now);
  const todayEntry = await read<Day>(`/days/${today}`);
  return (
    <NewChat
      greeting={greeting(timezone, now)}
      name={me?.name ?? null}
      timezone={timezone}
      now={now.toISOString()}
      today={today}
      todayMood={todayEntry?.mood ?? null}
      todayPrompt={promptFor(today)}
      unread={unread?.count ?? 0}
      draft={typeof prompt === "string" ? prompt.slice(0, 300) : ""}
    />
  );
}
