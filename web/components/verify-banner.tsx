"use client";

import { EnvelopeSimple, X } from "@phosphor-icons/react";
import { useState, useTransition } from "react";
import { resendVerification, type FormState } from "@/app/auth-actions";

/** Shown until the email is confirmed; the journal works meanwhile. */
export default function VerifyBanner({ email }: { email: string }) {
  const [hidden, setHidden] = useState(false);
  const [state, setState] = useState<FormState>(null);
  const [pending, start] = useTransition();
  if (hidden) return null;
  return (
    <div className="flex items-center gap-3 border-b border-line bg-accent-soft px-4 py-2.5 text-sm text-accent-soft-ink md:px-8">
      <EnvelopeSimple size={18} className="shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        {state?.done ?? state?.error ?? (
          <>
            Confirm <span className="font-semibold">{email}</span> so you can always get back into your journal.
          </>
        )}
      </p>
      {!state?.done && (
        <button
          onClick={() => start(async () => setState(await resendVerification()))}
          disabled={pending}
          className="shrink-0 rounded-full px-3 py-1 font-semibold ring-1 ring-current/30 transition hover:bg-white/40 disabled:opacity-60 dark:hover:bg-white/10"
        >
          {pending ? "Sending..." : "Resend link"}
        </button>
      )}
      <button onClick={() => setHidden(true)} aria-label="Hide for now" className="grid size-7 shrink-0 place-items-center rounded-full hover:bg-white/40 dark:hover:bg-white/10">
        <X size={14} />
      </button>
    </div>
  );
}
