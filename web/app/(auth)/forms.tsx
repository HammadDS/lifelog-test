"use client";

import Link from "next/link";
import { useActionState, useSyncExternalStore } from "react";
import { requestReset, resetPassword, signIn, signUp, verifyEmail, type FormState } from "../auth-actions";
import { Field, FormMessage, PasswordField, Submit } from "@/components/form";
import type { Claim } from "@/lib/backend";

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const noop = () => () => {};

export function SignInForm({ next }: { next: string }) {
  const [state, action] = useActionState<FormState, FormData>(signIn, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={state?.values?.email} />
      <PasswordField label="Password" name="password" autoComplete="current-password" required />
      <FormMessage state={state} />
      <Submit pendingText="Signing in...">Sign in</Submit>
      <div className="flex flex-col items-center">
        <Link href="/forgot" className="btn btn-plain btn-sm">
          Forgot password?
        </Link>
        <Link href="/signup" className="btn btn-plain btn-sm">
          Create an account
        </Link>
      </div>
    </form>
  );
}

export function SignUpForm() {
  const [state, action] = useActionState<FormState, FormData>(signUp, null);
  const timezone = useSyncExternalStore(noop, deviceZone, () => "");
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <input type="hidden" name="timezone" value={timezone} />
      <Field label="What should Lifelog call you?" name="name" autoComplete="given-name" maxLength={60} defaultValue={state?.values?.name} />
      <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={state?.values?.email} />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        required
        minLength={10}
        hint="At least 10 characters. A short sentence works well."
      />
      <FormMessage state={state} />
      <Submit pendingText="Creating your journal...">Create account</Submit>
      <p className="flex flex-wrap items-center justify-center text-subhead text-ink-soft">
        Already have an account?
        <Link href="/signin" className="btn btn-plain btn-sm px-1.5">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function ForgotForm() {
  const [state, action] = useActionState<FormState, FormData>(requestReset, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} enterKeyHint="send" defaultValue={state?.values?.email} />
      <FormMessage state={state} />
      {!state?.done && <Submit pendingText="Sending...">Send reset link</Submit>}
      <Link href="/signin" className="btn btn-plain btn-sm self-center">
        Back to sign in
      </Link>
    </form>
  );
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function ResetForm({ token, claim }: { token: string; claim: Claim | null }) {
  const [state, action] = useActionState<FormState, FormData>(resetPassword, null);
  if (!token) {
    return (
      <p className="mt-8 text-center text-subhead text-ink-soft">
        This link is missing its code.{" "}
        <Link href="/forgot" className="font-semibold text-accent">
          Ask for a new one
        </Link>
        .
      </p>
    );
  }
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <PasswordField label="New password" name="password" autoComplete="new-password" required minLength={10} hint="At least 10 characters." />
      <PasswordField label="Type it again" name="confirm" autoComplete="new-password" required minLength={10} />
      {claim?.unclaimed && (
        <fieldset className="flex flex-col gap-2">
          <legend className="px-4 pb-1.5 text-footnote text-ink-soft">
            This email was never confirmed, so someone else may have made this account. It holds{" "}
            {count(claim.days, "journal day")}, {count(claim.chats, "chat")}, {count(claim.memories, "memory", "memories")} and{" "}
            {count(claim.photos, "photo")}.
          </legend>
          {[
            ["false", "Keep them: I wrote these"],
            ["true", "Start fresh: I didn't make this account"],
          ].map(([value, label]) => (
            <label key={value} className="field flex cursor-pointer items-center gap-3 has-focus-visible:ring-2 has-focus-visible:ring-accent">
              <input type="radio" name="fresh_start" value={value} required className="size-4 shrink-0 accent-accent" />
              {label}
            </label>
          ))}
        </fieldset>
      )}
      <FormMessage state={state} />
      <Submit pendingText="Saving...">Set new password</Submit>
    </form>
  );
}

export function VerifyForm({ token }: { token: string }) {
  // A button, not an automatic check on page load: email scanners open links, and that would spend the token.
  const [state, action] = useActionState<FormState, FormData>(verifyEmail, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      {state?.done ? (
        <Link href="/journal" className="btn btn-filled btn-lg">
          Open my journal
        </Link>
      ) : (
        <Submit pendingText="Confirming...">Confirm my email</Submit>
      )}
    </form>
  );
}
