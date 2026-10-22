"use client";

import { ChatCircleText, NotePencil } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ChatSummary } from "@/lib/backend";
import { dayKey, shortDate, timeLabel } from "@/lib/format";

/** Every chat, most recently active first, grouped Today / Yesterday / This week / Earlier. */
export default function ChatList({ chats, timezone, now }: { chats: ChatSummary[]; timezone: string; now: string }) {
  const path = usePathname();
  const today = dayKey(now, timezone);
  const yesterday = dayKey(new Date(Date.parse(now) - 86_400_000).toISOString(), timezone);
  const weekAgo = Date.parse(now) - 7 * 86_400_000;

  const groups: { label: string; items: ChatSummary[] }[] = [];
  for (const chat of chats) {
    const key = dayKey(chat.last_at, timezone);
    const label = key === today ? "Today" : key === yesterday ? "Yesterday" : Date.parse(chat.last_at) > weekAgo ? "This week" : "Earlier";
    if (groups.at(-1)?.label !== label) groups.push({ label, items: [] });
    groups.at(-1)!.items.push(chat);
  }

  return (
    // On phones the list is its own screen (/chat); an open chat takes the whole screen.
    <aside
      aria-label="Your chats"
      className={`${path === "/chat" ? "flex" : "hidden lg:flex"} h-full min-h-0 flex-col border-line lg:border-r`}
    >
      <div className="flex items-center justify-between px-5 pb-3 pt-6 lg:pt-8">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Chats</h1>
        <Link
          href="/chat/new"
          className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition active:scale-[0.98]"
        >
          <NotePencil size={16} weight="bold" aria-hidden /> New chat
        </Link>
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        {chats.length === 0 && (
          <p className="px-3 py-6 text-sm text-ink-faint">Your chats will show up here. Start one to tell Lifelog about your day.</p>
        )}
        {groups.map((group) => (
          <section key={group.label} className="mt-3">
            <h2 className="px-3 pb-1 text-xs font-medium text-ink-faint">{group.label}</h2>
            <ul>
              {group.items.map((chat) => {
                const active = path === `/chat/${chat.id}`;
                const sameDay = dayKey(chat.last_at, timezone) === today;
                return (
                  <li key={chat.id}>
                    <Link
                      href={`/chat/${chat.id}`}
                      aria-current={active ? "page" : undefined}
                      className={`block rounded-[20px] px-3 py-2.5 transition ${active ? "bg-accent-soft text-accent-soft-ink" : "hover:bg-sunken"}`}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 font-medium">
                          {chat.started_by === "bot" && (
                            <ChatCircleText size={15} weight="fill" className="shrink-0 text-accent" aria-label="Lifelog started this" />
                          )}
                          <span className="truncate">{chat.title ?? "New chat"}</span>
                        </span>
                        <span className={`shrink-0 text-xs ${active ? "opacity-80" : "text-ink-faint"}`}>
                          {sameDay ? timeLabel(chat.last_at, timezone) : shortDate(chat.last_at, timezone)}
                        </span>
                      </span>
                      <span className={`mt-0.5 block truncate text-sm ${active ? "opacity-80" : "text-ink-faint"}`}>{chat.preview}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>
    </aside>
  );
}
