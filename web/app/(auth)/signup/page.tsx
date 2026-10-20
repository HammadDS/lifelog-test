import type { Metadata } from "next";
import { SignUpForm } from "../forms";

export const metadata: Metadata = { title: "Create your journal" };

export default function Page() {
  return (
    <>
      <h1 className="font-display text-3xl font-semibold tracking-tight">Start your Lifelog</h1>
      <p className="mt-2 text-ink-soft">Talk about your day. Lifelog writes the journal and remembers what matters.</p>
      <SignUpForm />
    </>
  );
}
