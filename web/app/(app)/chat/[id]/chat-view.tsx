"use client";

import { ArrowLeft, ChatCircleText, Check, DotsThree, PencilSimple, Trash, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import type { Chat, Message } from "@/lib/backend";
import { deleteChat, renameChat, send } from "../../../actions";
import { Composer, type ComposerHandle, Messages, useStickToBottom } from "../parts";

export default function ChatView({ chat, timezone, now }: { chat: Chat; timezone: string; now: string }) {
  const [messages, setMessages] = useState<Message[]>(chat.transcript);
  const [alreadyThere] = useState(chat.transcript.length);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const composer = useRef<ComposerHandle>(null);
  const list = useStickToBottom([messages.length, sending]);

  // Lifelog's question is waiting: put the cursor straight in the box.
  useEffect(() => {
    if (chat.started_by === "bot" && chat.messages === 1) composer.current?.focus();
  }, [chat.started_by, chat.messages]);

  async function submit() {
    const text = draft.trim();
    if (!text || sending) return;
    setMessages((m) => [...m, { role: "user", text, at: new Date().toISOString() }]);
    setDraft("");
    setSending(true);
    setError(null);
    const result = await send(chat.id, text).catch(() => ({ ok: false as const, error: "Didn't send. Try again." }));
    if (result.ok) {
      setMessages((m) => [...m, { role: "assistant", text: result.reply, at: new Date().toISOString() }]);
    } else {
      // The backend saves nothing on a failed send, so take the bubble back and return the text.
      setMessages((m) => m.slice(0, -1));
      setDraft((d) => d || text);
      setError(result.error);
    }
    setSending(false);
    composer.current?.focus();
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col">
      <Header chat={chat} />
      <div ref={list} className="flex flex-1 flex-col overflow-y-auto px-4 py-4 md:px-8" aria-live="polite">
        {chat.started_by === "bot" && (
          <p className="mx-auto mb-4 inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-medium text-accent-soft-ink">
            <ChatCircleText size={14} weight="fill" aria-hidden /> Lifelog started this chat to follow up
          </p>
        )}
        <Messages messages={messages} timezone={timezone} now={now} animateFrom={alreadyThere} typing={sending} />
      </div>
      <div className="px-4 pb-4 md:px-8 md:pb-6">
        {error && (
          <p role="alert" className="mb-2 px-2 text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <Composer ref={composer} draft={draft} onDraft={setDraft} onSend={() => void submit()} disabled={sending} placeholder="Reply" />
      </div>
    </div>
  );
}

function Header({ chat }: { chat: Chat }) {
  const [mode, setMode] = useState<"view" | "menu" | "rename" | "delete">("view");
  const [title, setTitle] = useState(chat.title ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const titleId = useId();

  const rename = () =>
    start(async () => {
      const result = await renameChat(chat.id, title);
      if (result.ok) setMode("view");
      setError(result.ok ? null : result.error);
    });
  const remove = () =>
    start(async () => {
      const result = await deleteChat(chat.id); // goes back to /chat when it works
      if (!result.ok) setError(result.error);
    });

  return (
    <header className="relative flex items-center gap-2 border-b border-line px-4 py-3 md:px-8">
      <Link href="/chat" aria-label="All chats" className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-sunken lg:hidden">
        <ArrowLeft size={18} />
      </Link>
      {mode === "rename" ? (
        <form onSubmit={(e) => { e.preventDefault(); rename(); }} className="flex flex-1 items-center gap-1">
          <label htmlFor={titleId} className="sr-only">
            Chat title
          </label>
          <input
            id={titleId}
            autoFocus
            value={title}
            maxLength={80}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setMode("view")}
            className="min-w-0 flex-1 rounded-full bg-raised px-4 py-2 font-medium ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
          />
          <button type="submit" disabled={pending || !title.trim()} aria-label="Save title" className="grid size-9 place-items-center rounded-full hover:bg-sunken disabled:opacity-40">
            <Check size={18} weight="bold" />
          </button>
          <button type="button" onClick={() => setMode("view")} aria-label="Cancel" className="grid size-9 place-items-center rounded-full hover:bg-sunken">
            <X size={18} />
          </button>
        </form>
      ) : (
        <h1 className="min-w-0 flex-1 truncate font-display text-lg font-semibold">{chat.title ?? "New chat"}</h1>
      )}
      {mode !== "rename" && (
        <button
          onClick={() => setMode(mode === "menu" ? "view" : "menu")}
          aria-label="Chat options"
          aria-expanded={mode === "menu"}
          className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-sunken"
        >
          <DotsThree size={22} weight="bold" />
        </button>
      )}
      {mode === "menu" && (
        <div className="absolute right-4 top-14 z-30 w-48 rounded-[20px] bg-raised p-1.5 shadow-lg ring-1 ring-line md:right-8">
          <button onClick={() => setMode("rename")} className="flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-sm hover:bg-sunken">
            <PencilSimple size={16} aria-hidden /> Rename
          </button>
          <button onClick={() => setMode("delete")} className="flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-sm text-red-700 hover:bg-sunken dark:text-red-400">
            <Trash size={16} aria-hidden /> Delete chat
          </button>
        </div>
      )}
      {mode === "delete" && (
        <div role="alertdialog" aria-label="Delete this chat?" className="absolute right-4 top-14 z-30 w-72 rounded-[20px] bg-raised p-4 shadow-lg ring-1 ring-line md:right-8">
          <p className="text-sm">Delete this chat? The journal entries it helped write stay.</p>
          <div className="mt-3 flex gap-2">
            <button onClick={remove} disabled={pending} className="rounded-full bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 dark:bg-red-500 dark:text-stone-950">
              Delete
            </button>
            <button onClick={() => setMode("view")} className="rounded-full px-4 py-2 text-sm font-medium hover:bg-sunken">
              Keep
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="absolute left-4 top-full mt-1 text-sm text-red-700 md:left-8 dark:text-red-400">
          {error}
        </p>
      )}
    </header>
  );
}
