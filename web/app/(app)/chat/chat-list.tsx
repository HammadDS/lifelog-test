"use client";

import { CaretRight, ChatCircleDots, ChatCircleText, ChatsCircle, NotePencil } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import PageHeader from "@/components/page-header";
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
    // On phones the list is its own screen (/chat), under the floating tab bar; an open chat takes the whole screen.
    // From lg up it is the left column of the split, like Messages on iPad.
    <aside
      aria-label="Your chats"
      className={`${path === "/chat" ? "block" : "hidden lg:block"} h-full min-h-0 overflow-y-auto overscroll-contain pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:border-r lg:border-line lg:pb-6`}
    >
      <PageHeader
        title="Chats"
        actions={
          <Link href="/chat/new" aria-label="New chat" className="icon-btn">
            <NotePencil size={20} aria-hidden />
          </Link>
        }
      />
      <nav className="page space-y-6">
        {chats.length === 0 && (
          <div className="flex flex-col items-center px-4 py-10 text-center">
            <ChatsCircle size={44} weight="light" className="text-ink-faint" aria-hidden />
            <p className="mt-3 text-subhead text-ink-soft">Your chats will show up here. Start one to tell Lifelog about your day.</p>
            <Link href="/chat/new" className="btn btn-tinted mt-5">
              New chat
            </Link>
          </div>
        )}
        {groups.map((group) => (
          <section key={group.label}>
            <h2 className="section-label">{group.label}</h2>
            <ul className="overflow-hidden rounded-[24px] bg-raised">
              {group.items.map((chat, i) => {
                const active = path === `/chat/${chat.id}`;
                const sameDay = dayKey(chat.last_at, timezone) === today;
                return (
                  <li key={chat.id}>
                    <Link
                      href={`/chat/${chat.id}`}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 pl-4 ${active ? "bg-accent-soft" : "pressable lg:hover:bg-sunken"}`}
                    >
                      {chat.started_by === "bot" ? (
                        <span role="img" aria-label="Lifelog started this" className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
                          <ChatCircleText size={22} weight="fill" />
                        </span>
                      ) : (
                        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-linear-to-b from-sys-gray/60 to-sys-gray text-white">
                          <ChatCircleDots size={22} weight="fill" />
                        </span>
                      )}
                      {/* The hairline between rows starts at the text, as in Messages. */}
                      <span className={`min-w-0 flex-1 py-2.5 pr-4 ${i ? "border-t-[0.5px] border-line" : ""}`}>
                        <span className="flex items-baseline gap-1.5">
                          <span className={`min-w-0 flex-1 truncate text-headline ${active ? "text-accent-soft-ink" : ""}`}>
                            {chat.title ?? "New chat"}
                          </span>
                          <span className="shrink-0 text-subhead text-ink-faint tabular-nums">
                            {sameDay ? timeLabel(chat.last_at, timezone) : shortDate(chat.last_at, timezone)}
                          </span>
                          <CaretRight size={14} weight="bold" className="shrink-0 self-center text-ink-faint lg:hidden" aria-hidden />
                        </span>
                        <span className="mt-0.5 line-clamp-2 text-subhead text-ink-faint">{chat.preview}</span>
                      </span>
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
