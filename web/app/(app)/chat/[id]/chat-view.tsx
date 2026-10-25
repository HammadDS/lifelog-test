"use client";

import { ChatCircleText, Check, DotsThree, PencilSimple, Trash, X } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import type { Chat, Message } from "@/lib/backend";
import { deleteChat, renameChat, send } from "../../../actions";
import { Composer, type ComposerHandle, Messages, NavBar, UNDER_BAR, useStickToBottom } from "../parts";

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

  // iMessage: one scroller under a floating nav bar, with the composer pinned to its bottom.
  return (
    <div className="relative h-full">
      <div ref={list} className={`flex h-full flex-col overflow-y-auto overscroll-contain ${UNDER_BAR}`}>
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-3 pt-4" aria-live="polite">
          {chat.started_by === "bot" && (
            <p className="mx-auto mb-4 inline-flex items-center gap-1.5 text-footnote text-ink-faint">
              <ChatCircleText size={14} weight="fill" className="text-accent" aria-hidden /> Lifelog started this chat to follow up
            </p>
          )}
          <Messages messages={messages} timezone={timezone} now={now} animateFrom={alreadyThere} typing={sending} />
        </div>
        <Composer
          ref={composer}
          draft={draft}
          onDraft={setDraft}
          onSend={() => void submit()}
          disabled={sending}
          placeholder="Reply"
          error={error}
        />
      </div>
      <Header chat={chat} />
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

  const row = "flex w-full items-center justify-between gap-3 px-4 py-2.5 text-body transition-colors hover:bg-sunken active:bg-sunken";

  return (
    <NavBar title={mode === "rename" ? undefined : (chat.title ?? "New chat")} h1>
      {mode === "rename" ? (
        <form onSubmit={(e) => { e.preventDefault(); rename(); }} className="flex min-w-0 flex-1 items-center gap-2">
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
            enterKeyHint="done"
            className="min-h-9 min-w-0 flex-1 rounded-full bg-sunken px-4 text-body text-ink"
          />
          <button type="submit" disabled={pending || !title.trim()} aria-label="Save title" className="icon-btn">
            <Check size={18} weight="bold" />
          </button>
          <button type="button" onClick={() => setMode("view")} aria-label="Cancel" className="icon-btn">
            <X size={18} weight="bold" />
          </button>
        </form>
      ) : (
        <button
          onClick={() => setMode(mode === "menu" ? "view" : "menu")}
          aria-label="Chat options"
          aria-expanded={mode === "menu"}
          className="icon-btn ml-auto"
        >
          <DotsThree size={20} weight="bold" />
        </button>
      )}
      {mode === "menu" && (
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="material absolute right-4 top-full z-30 mt-1 w-56 origin-top-right overflow-hidden rounded-[14px] shadow-float"
        >
          <button onClick={() => setMode("rename")} className={row}>
            Rename <PencilSimple size={18} aria-hidden />
          </button>
          <button onClick={() => setMode("delete")} className={`${row} border-t-[0.5px] border-line text-danger`}>
            Delete chat <Trash size={18} aria-hidden />
          </button>
        </motion.div>
      )}
      {/* The alert goes to <body> so its scrim covers everything, the sidebar too. */}
      {mode === "delete" &&
        createPortal(
          // The scrim fades its colour, not its opacity: an ancestor's opacity would switch off the panel's blur.
          <motion.div
            initial={{ backgroundColor: "rgba(0, 0, 0, 0)" }}
            animate={{ backgroundColor: "rgba(0, 0, 0, 0.3)" }}
            className="fixed inset-0 z-30 grid place-items-center p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              role="alertdialog"
              aria-label="Delete this chat?"
              className="material w-[17rem] rounded-[24px] p-5 text-center shadow-float"
            >
              <p className="text-headline">Delete this chat?</p>
              <p className="mt-1 text-footnote text-ink-soft">The journal entries it helped write stay.</p>
              {error && (
                <p role="alert" className="mt-2 text-footnote text-danger">
                  {error}
                </p>
              )}
              <div className="mt-4 flex flex-col gap-2">
                <button onClick={remove} disabled={pending} className="btn btn-danger btn-sm w-full">
                  Delete
                </button>
                <button onClick={() => setMode("view")} autoFocus className="btn btn-gray btn-sm w-full">
                  Keep
                </button>
              </div>
            </motion.div>
          </motion.div>,
          document.body,
        )}
      {error && mode !== "delete" && (
        <p role="alert" className="absolute left-4 top-full mt-1 rounded-full bg-raised px-3 py-1 text-footnote text-danger shadow-float">
          {error}
        </p>
      )}
    </NavBar>
  );
}
