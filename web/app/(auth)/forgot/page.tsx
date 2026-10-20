import type { Metadata } from "next";
import { ForgotForm } from "../forms";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return (
    <>
      <h1 className="font-display text-3xl font-semibold tracking-tight">Forgot your password?</h1>
      <p className="mt-2 text-ink-soft">Enter your email and we&apos;ll send a link to choose a new one.</p>
      <ForgotForm />
    </>
  );
}
