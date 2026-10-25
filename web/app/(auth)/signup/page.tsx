import type { Metadata } from "next";
import { SignUpForm } from "../forms";

export const metadata: Metadata = { title: "Create your journal" };

export default function Page() {
  return (
    <>
      <h1 className="text-balance text-center text-title-1">Start your Lifelog</h1>
      <p className="mt-2 text-balance text-center text-subhead text-ink-soft">Talk about your day. Lifelog writes the journal and remembers what matters.</p>
      <SignUpForm />
    </>
  );
}
