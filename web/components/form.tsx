"use client";

import { Eye, EyeSlash, WarningCircle, CheckCircle } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { useFormStatus } from "react-dom";

// Form building blocks, iOS style: a small grey label above a borderless filled field, helper below, errors
// announced to screen readers. The field is white on the grey page and grey inside a card (see `field`).

const input = "field transition-shadow focus:ring-2 focus:ring-accent";
const labelClass = "px-4 text-footnote font-medium text-ink-soft";
const hintClass = "px-4 text-footnote text-ink-faint";

export function Field({
  label,
  name,
  type = "text",
  hint,
  ...rest
}: { label: string; name: string; type?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId(); // ids stay unique when Next keeps another auth page mounted for back navigation
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input id={id} name={name} type={type} className={input} aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
      {hint && (
        <p id={`${id}-hint`} className={hintClass}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function PasswordField({
  label,
  name,
  hint,
  ...rest
}: { label: string; name: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={shown ? "text" : "password"}
          maxLength={128}
          className={`${input} pr-12`}
          aria-describedby={hint ? `${id}-hint` : undefined}
          {...rest}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Hide password" : "Show password"}
          className="hit absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-ink-faint transition active:scale-90 active:text-ink"
        >
          {shown ? <EyeSlash size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {hint && (
        <p id={`${id}-hint`} className={hintClass}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function Submit({ children, pendingText, danger = false }: { children: React.ReactNode; pendingText: string; danger?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`btn btn-lg ${danger ? "btn-danger" : "btn-filled"}`}
    >
      {pending ? pendingText : children}
    </button>
  );
}

export function FormMessage({ state }: { state: { error?: string; done?: string } | null }) {
  if (!state?.error && !state?.done) return null;
  return state.error ? (
    <p role="alert" className="flex items-start gap-2 rounded-[14px] bg-sys-red/10 px-4 py-3 text-subhead text-danger">
      <WarningCircle size={18} className="mt-px shrink-0" aria-hidden /> {state.error}
    </p>
  ) : (
    <p role="status" className="flex items-start gap-2 rounded-[14px] bg-sys-green/12 px-4 py-3 text-subhead text-emerald-800 dark:text-sys-green">
      <CheckCircle size={18} className="mt-px shrink-0" aria-hidden /> {state.done}
    </p>
  );
}
