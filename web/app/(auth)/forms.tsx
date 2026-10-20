"use client";

import Link from "next/link";
import { useActionState, useSyncExternalStore } from "react";
import { requestReset, resetPassword, signIn, signUp, verifyEmail, type FormState } from "../auth-actions";
import { Field, FormMessage, PasswordField, Submit } from "@/components/form";

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const noop = () => () => {};

export function SignInForm({ next }: { next: string }) {
  const [state, action] = useActionState<FormState, FormData>(signIn, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={state?.values?.email} />
      <PasswordField label="Password" name="password" autoComplete="current-password" required />
      <FormMessage state={state} />
      <Submit pendingText="Signing in...">Sign in</Submit>
      <div className="flex justify-between text-sm">
        <Link href="/forgot" className="font-medium text-ink-soft hover:text-ink">
          Forgot password?
        </Link>
        <Link href="/signup" className="font-semibold text-accent hover:underline">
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
    <form action={action} className="mt-8 flex flex-col gap-5">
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
      <p className="text-center text-sm text-ink-soft">
        Already have an account?{" "}
        <Link href="/signin" className="font-semibold text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function ForgotForm() {
  const [state, action] = useActionState<FormState, FormData>(requestReset, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-5">
      <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={state?.values?.email} />
      <FormMessage state={state} />
      {!state?.done && <Submit pendingText="Sending...">Send reset link</Submit>}
      <Link href="/signin" className="text-center text-sm font-medium text-ink-soft hover:text-ink">
        Back to sign in
      </Link>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState<FormState, FormData>(resetPassword, null);
  if (!token) {
    return (
      <p className="mt-8 text-ink-soft">
        This link is missing its code.{" "}
        <Link href="/forgot" className="font-semibold text-accent hover:underline">
          Ask for a new one
        </Link>
        .
      </p>
    );
  }
  return (
    <form action={action} className="mt-8 flex flex-col gap-5">
      <input type="hidden" name="token" value={token} />
      <PasswordField label="New password" name="password" autoComplete="new-password" required minLength={10} hint="At least 10 characters." />
      <PasswordField label="Type it again" name="confirm" autoComplete="new-password" required minLength={10} />
      <FormMessage state={state} />
      <Submit pendingText="Saving...">Set new password</Submit>
    </form>
  );
}

export function VerifyForm({ token }: { token: string }) {
  // A button, not an automatic check on page load: email scanners open links, and that would spend the token.
  const [state, action] = useActionState<FormState, FormData>(verifyEmail, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-5">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      {state?.done ? (
        <Link href="/journal" className="w-full rounded-full bg-accent px-5 py-3 text-center font-semibold text-accent-ink">
          Open my journal
        </Link>
      ) : (
        <Submit pendingText="Confirming...">Confirm my email</Submit>
      )}
    </form>
  );
}
