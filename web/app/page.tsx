import { ArrowRight, DownloadSimple, Eye, LockSimple, PencilSimple } from "@phosphor-icons/react/ssr";
import MoodIcon from "@/components/mood-icon";
import { MOODS } from "@/lib/moods";
import Link from "next/link";
import ChatPreview from "@/components/chat-preview";
import Logo from "@/components/logo";
import { hue } from "@/lib/hues";

const CTA = "Start journaling";

function StartButton({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/signup"
      className={`inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 font-semibold text-accent-ink transition hover:brightness-110 active:scale-[0.98] ${className}`}
    >
      {CTA} <ArrowRight size={18} weight="bold" aria-hidden />
    </Link>
  );
}

export default function Landing() {
  return (
    <div className="mx-auto max-w-7xl px-5 md:px-8">
      <header className="flex h-18 items-center justify-between">
        <Logo />
        <Link
          href="/signin"
          className="rounded-full px-4 py-2 text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-raised active:scale-[0.98]"
        >
          Sign in
        </Link>
      </header>

      <main>
        {/* Hero: message left, the product itself playing on the right. */}
        <section className="grid items-center gap-12 pb-20 pt-10 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pb-28">
          <div>
            <h1 className="font-display text-5xl font-semibold leading-[1.02] tracking-tight md:text-6xl">
              The journal that talks back.
            </h1>
            <p className="mt-6 max-w-[42ch] text-lg leading-relaxed text-ink-soft">
              Tell Lifelog about your day. It writes the entry, tracks your mood, and remembers what matters.
            </p>
            <StartButton className="mt-8" />
          </div>
          <ChatPreview />
        </section>

        {/* What makes it different: four cells, four different surfaces. */}
        <section className="pb-24">
          <h2 className="max-w-[22ch] font-display text-3xl font-semibold tracking-tight md:text-4xl">
            Journaling, without staring at a blank page.
          </h2>
          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <article className="rounded-[24px] bg-accent-soft p-7 text-accent-soft-ink md:col-span-2">
              <h3 className="font-display text-2xl font-semibold">Talk, and the entry writes itself.</h3>
              <p className="mt-2 max-w-[48ch] leading-relaxed">
                Tell Lifelog how the day went, like texting a friend. It turns your words into a journal entry in your own
                voice. Change anything you like.
              </p>
            </article>

            <article className="rounded-[24px] bg-raised p-7 ring-1 ring-line">
              <h3 className="font-display text-2xl font-semibold">Mood in one tap.</h3>
              <p className="mt-2 leading-relaxed text-ink-soft">Then see what lifts it, week after week.</p>
              <ul className="mt-5 flex gap-2" aria-label="The five moods">
                {MOODS.map((m) => (
                  <li key={m.value} className={`grid size-11 place-items-center rounded-full ${m.soft}`} title={m.label}>
                    <MoodIcon value={m.value} size={24} weight="fill" aria-hidden />
                  </li>
                ))}
              </ul>
            </article>

            <article className="rounded-[24px] bg-ink p-7 text-surface">
              <h3 className="font-display text-2xl font-semibold">A look back, every week.</h3>
              <p className="mt-2 leading-relaxed opacity-80">
                Lifelog reads your week and tells you what filled it, what went well, and what to carry forward.
              </p>
            </article>

            <article className="rounded-[24px] bg-sky-50 p-7 text-sky-950 ring-1 ring-sky-200/80 md:col-span-2 dark:bg-sky-400/[0.07] dark:text-sky-100 dark:ring-sky-400/20">
              <h3 className="font-display text-2xl font-semibold">It remembers, and it follows up.</h3>
              <p className="mt-2 max-w-[48ch] leading-relaxed">
                Your people, your plans, the shot you keep missing. On Sunday it asks how the rematch went. Drop a hobby,
                and it never brings it up again.
              </p>
              <ul className="mt-5 flex flex-wrap gap-1.5">
                {["Bilal", "weak backhand", "Saturday rematch", "new job"].map((item) => (
                  <li key={item} className={`rounded-full px-3 py-1 text-sm font-medium ${hue(item).chip}`}>
                    {item}
                  </li>
                ))}
                <li className="rounded-full bg-white/70 px-3 py-1 text-sm font-medium dark:bg-white/10">
                  <span className="line-through decoration-2">pottery</span>
                </li>
              </ul>
            </article>
          </div>
        </section>

        {/* Control: a plain stacked statement, no cards. */}
        <section className="border-t border-line py-20">
          <h2 className="max-w-[24ch] font-display text-3xl font-semibold tracking-tight md:text-4xl">
            You decide what it knows.
          </h2>
          <p className="mt-4 max-w-[55ch] text-lg leading-relaxed text-ink-soft">
            Every detail Lifelog keeps is on one page. Fix it, delete it, or take all of it with you.
          </p>
          <ul className="mt-8 flex flex-wrap gap-x-10 gap-y-4 text-ink">
            <li className="inline-flex items-center gap-2 font-medium">
              <Eye size={22} className="text-accent" aria-hidden /> See everything it remembers
            </li>
            <li className="inline-flex items-center gap-2 font-medium">
              <PencilSimple size={22} className="text-accent" aria-hidden /> Fix any detail
            </li>
            <li className="inline-flex items-center gap-2 font-medium">
              <DownloadSimple size={22} className="text-accent" aria-hidden /> Download or delete it all
            </li>
            <li className="inline-flex items-center gap-2 font-medium">
              <LockSimple size={22} className="text-accent" aria-hidden /> Lock it with a passcode
            </li>
          </ul>
        </section>

        {/* Closing: one line, one button. */}
        <section className="rounded-[24px] bg-sunken px-6 py-16 text-center md:py-20">
          <h2 className="font-display text-4xl font-semibold tracking-tight md:text-5xl">What happened today?</h2>
          <StartButton className="mt-8" />
        </section>
      </main>

      <footer className="flex flex-col gap-3 py-10 text-sm text-ink-faint sm:flex-row sm:items-center sm:justify-between">
        <Logo />
        <p>Your chats stay yours. Delete them any time.</p>
      </footer>
    </div>
  );
}
