"use client";

import { Eye, EyeSlash, WarningCircle, CheckCircle } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { useFormStatus } from "react-dom";

// Form building blocks: label above the input, helper below, errors announced to screen readers.

const input =
  "w-full rounded-full bg-raised px-4 py-3 text-[15px] text-ink ring-1 ring-line outline-none transition placeholder:text-ink-faint focus:ring-2 focus:ring-accent";

export function Field({
  label,
  name,
  type = "text",
  hint,
  ...rest
}: { label: string; name: string; type?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId(); // ids stay unique when Next keeps another auth page mounted for back navigation
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input id={id} name={name} type={type} className={input} aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-ink-faint">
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
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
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
          className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-ink-faint transition hover:bg-sunken hover:text-ink"
        >
          {shown ? <EyeSlash size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-ink-faint">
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
      className={`w-full rounded-full px-5 py-3 font-semibold transition active:scale-[0.99] disabled:opacity-60 ${
        danger ? "bg-red-700 text-white dark:bg-red-500 dark:text-stone-950" : "bg-accent text-accent-ink"
      }`}
    >
      {pending ? pendingText : children}
    </button>
  );
}

export function FormMessage({ state }: { state: { error?: string; done?: string } | null }) {
  if (!state?.error && !state?.done) return null;
  return state.error ? (
    <p role="alert" className="flex items-start gap-2 rounded-[20px] bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-300">
      <WarningCircle size={18} className="mt-px shrink-0" aria-hidden /> {state.error}
    </p>
  ) : (
    <p role="status" className="flex items-start gap-2 rounded-[20px] bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
      <CheckCircle size={18} className="mt-px shrink-0" aria-hidden /> {state.done}
    </p>
  );
}
