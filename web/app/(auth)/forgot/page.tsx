import type { Metadata } from "next";
import { ForgotForm } from "../forms";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return (
    <>
      <h1 className="text-balance text-center text-title-1">Forgot your password?</h1>
      <p className="mt-2 text-balance text-center text-subhead text-ink-soft">Enter your email and we&apos;ll send a link to choose a new one.</p>
      <ForgotForm />
    </>
  );
}
