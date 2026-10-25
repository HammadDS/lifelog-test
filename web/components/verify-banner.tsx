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
  // An inline banner card at the top of the page column, the way iOS asks you to finish setting something up.
  return (
    <div className="page mt-[max(0.75rem,env(safe-area-inset-top,0px))] lg:mt-6">
      <div className="card flex items-start gap-3 p-4 pr-3">
        <span className="icon-tile bg-sys-orange">
          <EnvelopeSimple size={18} weight="fill" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-subhead">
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
              className="btn btn-plain btn-sm -ml-2 mt-1"
            >
              {pending ? "Sending..." : "Resend link"}
            </button>
          )}
        </div>
        <button onClick={() => setHidden(true)} aria-label="Hide for now" className="icon-btn size-7.5 text-ink-soft">
          <X size={14} weight="bold" />
        </button>
      </div>
    </div>
  );
}
