import {
  CalendarCheck,
  CaretRight,
  ChatCircleText,
  DownloadSimple,
  Eraser,
  LockSimple,
  MaskHappy,
  Microphone,
  Plant,
  Quotes,
  Sparkle,
  Trash,
  Users,
} from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { HeroChat, LifeMap, MemoryDemo } from "@/components/landing/demos";
import Phone from "@/components/landing/phone";
import Logo from "@/components/logo";
import MoodIcon from "@/components/mood-icon";
import { hue } from "@/lib/hues";
import { MOODS, mood } from "@/lib/moods";

// An apple.com product page: a translucent bar, a centered hero over the app on a phone, then one idea per band,
// the bands alternating white and grey. One person's real-feeling fortnight runs through the whole page: a 10K, a
// classroom, a sister's wedding. Marketing is the one place type goes past the iOS scale.

const BAND = "mx-auto max-w-5xl px-4 py-20 md:px-6 md:py-32";

function StartButton() {
  return (
    <Link href="/signup" className="btn btn-filled">
      Start journaling
    </Link>
  );
}

function Heading({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h2 className={`text-balance text-[2.5rem] font-bold leading-[1.05] tracking-[-0.03em] md:text-[3.5rem] ${className}`}>{children}</h2>;
}

function Intro({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <p className={`mt-5 max-w-[46ch] text-balance text-title-3 font-normal leading-snug text-ink-soft ${className}`}>{children}</p>;
}

const QUESTIONS = [
  {
    Icon: ChatCircleText,
    when: "Thursday, 10:30 pm. Following up",
    question: "Think Hamza will put his hand up again now the inspectors have gone?",
    reason: "He read aloud in front of the inspectors today, after a rough couple of weeks with reading.",
    action: "Answer",
  },
  {
    Icon: Plant,
    when: "Friday, 1:00 pm. Checking in",
    question: "Still baking with Gulab, or has the starter retired?",
    reason: "Baking hasn't come up since your second sourdough worked.",
    action: "Answer",
    replies: ["Still at it", "I've stopped"],
  },
  {
    Icon: CalendarCheck,
    when: "Saturday, 10:00 am. Your week",
    question: "A hard start and a soft landing. Want to look back at your week?",
    reason: "Every Saturday, Lifelog reads your week back to you.",
    action: "See my week",
  },
];

const WEEK = [2, 3, 2, 3, 4, 5, 4]; // Monday to Sunday

const PROMISES = [
  { Icon: Microphone, title: "Voice notes, not recordings", body: "Your voice is turned into text on Lifelog's own server. The audio is never kept." },
  { Icon: Quotes, title: "Nothing kept without your words", body: "Every remembered detail shows the quote it came from, and the day you said it." },
  { Icon: Eraser, title: "Fix or forget anything", body: "Correct a detail that's wrong, or make Lifelog forget it for good." },
  { Icon: LockSimple, title: "A passcode of your own", body: "Lock the journal behind 4 to 8 digits. It locks again when you close the browser." },
  { Icon: DownloadSimple, title: "Take it with you", body: "Download everything you've told Lifelog, in one file, whenever you like." },
  { Icon: Trash, title: "Leave whenever you want", body: "Deleting your account deletes your chats and everything Lifelog remembers." },
];

export default function Landing() {
  return (
    <div>
      <header className="material sticky top-0 z-30 border-b border-line pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-13 max-w-5xl items-center justify-between gap-2 px-4 md:px-6">
          <Logo />
          <nav className="flex items-center gap-1" aria-label="Account">
            <Link href="/signin" className="btn btn-plain btn-sm">
              Sign in
            </Link>
            <Link href="/signup" className="btn btn-filled btn-sm">
              Start journaling
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero: the promise, centered, over a real evening's chat turning into an entry. */}
        <section className="relative isolate overflow-hidden px-4 pb-20 pt-14 text-center md:pb-28 md:pt-20">
          <p className="text-title-3 text-accent">Lifelog</p>
          <h1 className="mx-auto mt-3 max-w-[14ch] text-balance text-[3rem] font-bold leading-[1.03] tracking-[-0.03em] sm:text-[4.5rem]">
            Keep a journal by <span className="text-accent">talking</span>.
          </h1>
          <Intro className="mx-auto max-w-[34ch]">
            Tell Lifelog about your day the way you&apos;d tell a friend. It writes the journal entry in your own voice.
          </Intro>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <StartButton />
            <Link href="/signin" className="btn btn-plain">
              Sign in <CaretRight size={16} weight="bold" aria-hidden />
            </Link>
          </div>
          <div className="relative mt-14 flex justify-center md:mt-20">
            <div aria-hidden className="absolute inset-x-0 top-1/4 -z-10 mx-auto h-1/2 max-w-xl rounded-full bg-accent-soft blur-3xl" />
            <Phone className="w-[20.5rem] sm:w-[22rem]">
              <HeroChat />
            </Phone>
          </div>
        </section>

        {/* The payoff: a whole day, as a page worth reading back. */}
        <section className="bg-raised">
          <div className={BAND}>
            <Heading className="mx-auto max-w-[16ch] text-center">A page a day, written for you.</Heading>
            <Intro className="mx-auto text-center">
              Lifelog turns the day&apos;s chats into an entry that sounds like you. Add your mood in one tap, and change any word
              you like.
            </Intro>

            <article className="mt-14 grid overflow-hidden rounded-[32px] bg-surface md:mt-20 md:grid-cols-[17rem_1fr]">
              <aside className="flex flex-col gap-6 border-b border-line p-6 md:border-b-0 md:border-r md:p-8">
                <div className="flex items-end justify-between md:block">
                  <p>
                    <span className="block text-subhead text-ink-faint">Thursday</span>
                    <span className="text-large-title">23 Oct</span>
                  </p>
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-subhead font-medium md:mt-5 ${mood(5)?.soft}`}>
                    <MoodIcon value={5} size={18} weight="fill" aria-hidden /> Great
                  </span>
                </div>
                <ul className="flex flex-wrap gap-1.5" aria-label="What the day held">
                  {["work", "running", "family"].map((a) => (
                    <li key={a} className={`rounded-full px-3 py-1.5 text-subhead ${hue(a).chip}`}>
                      {a}
                    </li>
                  ))}
                </ul>
                <div>
                  <p className="text-footnote font-semibold text-ink-faint">Good things</p>
                  <ul className="mt-2 space-y-1.5 text-subhead">
                    {["The lead inspector's comment", "Hamza reading again", "An hour with Nana"].map((g) => (
                      <li key={g}>{g}</li>
                    ))}
                  </ul>
                </div>
              </aside>
              <div className="p-6 md:p-10 lg:p-14">
                <p className="flex items-center gap-1.5 text-footnote text-ink-faint">
                  <Sparkle size={14} weight="fill" className="text-accent" aria-hidden /> Written by Lifelog from the day&apos;s chats
                </p>
                <div className="mt-5 max-w-[58ch] space-y-4 text-body leading-relaxed">
                  <p className="text-title-3 md:text-title-2">
                    Inspection day. I ran an easy 4K first thing to calm my nerves, and it worked.
                  </p>
                  <p>
                    They sat in on my fractions lesson, paper pizzas and all. Then Hamza read his paragraph again, in front of
                    the inspectors, without being asked. He will never know how much that matters.
                  </p>
                  <p className="text-ink-soft">
                    Called Nana tonight and we talked for an hour about his school days. He says he walked six miles to school,
                    each way. The distance grows every time he tells it.
                  </p>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* Memory: the rules on the left, a message and the memory it proves on the right. */}
        <section>
          <div className={`${BAND} grid items-center gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-20`}>
            <div>
              <Heading className="max-w-[15ch]">It remembers, and shows you why.</Heading>
              <Intro>
                Every detail Lifelog keeps comes with the words you said and the day you said them. Fix it or forget it, any
                time.
              </Intro>
              <ul className="grouped mt-8">
                {[
                  { Icon: MaskHappy, tile: "bg-sys-orange", text: "Jokes and what-ifs are never kept." },
                  { Icon: Users, tile: "bg-sys-blue", text: "The people in your life get their own place, never mixed up with you." },
                  { Icon: Plant, tile: "bg-sys-green", text: "Say you've stopped something, and it stops asking." },
                ].map(({ Icon, tile, text }) => (
                  <li key={text} className="row">
                    <span className={`icon-tile ${tile}`}>
                      <Icon size={18} weight="fill" aria-hidden />
                    </span>
                    <span className="text-body">{text}</span>
                  </li>
                ))}
              </ul>
            </div>
            <MemoryDemo />
          </div>
        </section>

        {/* Questions: the heading stays put on wide screens while a week of them goes by, as notifications. */}
        <section className="bg-raised">
          <div className={`${BAND} grid gap-12 lg:grid-cols-[1fr_1.15fr] lg:gap-20`}>
            <div className="lg:sticky lg:top-28 lg:self-start">
              <Heading className="max-w-[14ch]">One good question a day.</Heading>
              <Intro>
                Lifelog asks about what you left hanging, once a day, and tells you why it asked. Saturdays bring a look back
                at your week.
              </Intro>
            </div>
            <ol className="space-y-3">
              {QUESTIONS.map(({ Icon, when, question, reason, action, replies = [] }) => (
                <li key={question} className="rounded-[24px] bg-surface p-4 sm:p-5">
                  <p className="flex items-center gap-2 text-footnote text-ink-faint">
                    <span className="grid size-6 shrink-0 place-items-center rounded-[7px] bg-accent text-accent-ink">
                      <Icon size={14} weight="fill" aria-hidden />
                    </span>
                    {when}
                  </p>
                  <p className="mt-2.5 text-headline">{question}</p>
                  <p className="mt-1 text-subhead text-ink-soft">{reason}</p>
                  <div className="mt-4 flex flex-wrap gap-2" aria-hidden>
                    <span className="btn btn-filled btn-sm">{action}</span>
                    {replies.map((r) => (
                      <span key={r} className="btn btn-gray btn-sm">
                        {r}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Home: the map and a look back, side by side. */}
        <section>
          <div className={BAND}>
            <Heading className="mx-auto max-w-[18ch] text-center">Home shows what your days are made of.</Heading>
            <Intro className="mx-auto text-center">
              A map of the people and things you talk about, and a look back over this week or any days you pick.
            </Intro>
            <div className="mt-14 grid gap-4 md:mt-20 lg:grid-cols-[1.15fr_1fr]">
              <div className="rounded-[32px] bg-raised p-5 sm:p-8">
                <LifeMap />
              </div>

              <div className="flex flex-col rounded-[32px] bg-raised p-5 sm:p-8">
                <div className="segmented self-start" aria-hidden>
                  {["This week", "Last 14 days", "Pick dates"].map((r, i) => (
                    <span key={r} className={`segment ${i === 0 ? "segment-on" : ""}`}>
                      {r}
                    </span>
                  ))}
                </div>
                <Quotes size={28} weight="fill" className="mt-8 text-accent" aria-hidden />
                <p className="mt-3 text-title-2">A hard start and a soft landing.</p>
                <p className="mt-3 text-body leading-relaxed text-ink-soft">
                  The week opened with a sore shin and a sleepless Monday. It ended with real bread, a pain-free run and Ammi
                  dancing in the kitchen.
                </p>

                <ul className="mt-6 grid grid-cols-7 gap-1 rounded-[24px] bg-surface p-3 text-ink-faint" aria-label="Mood, Monday to Sunday">
                  {WEEK.map((v, i) => (
                    <li key={i} className="flex flex-col items-center gap-1.5">
                      <span className={`grid size-9 place-items-center rounded-full sm:size-10 ${MOODS[v - 1].soft}`} title={MOODS[v - 1].label}>
                        <MoodIcon value={v} size={20} weight="fill" aria-label={MOODS[v - 1].label} />
                      </span>
                      <span className="text-caption">{"MTWTFSS"[i]}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 border-t border-line pt-5">
                  <p className="text-headline">Wins</p>
                  <ul className="mt-2 space-y-1.5 text-subhead">
                    <li>Hamza read a paragraph aloud and the class clapped</li>
                    <li>Your second sourdough actually worked</li>
                    <li>Your first run back had no shin pain</li>
                  </ul>
                  <p className="mt-5 text-headline">Carry forward</p>
                  <p className="mt-2 text-subhead">Call Nana more, like you promised yourself.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Privacy: plain promises, one tile each. */}
        <section className="bg-raised">
          <div className={BAND}>
            <Heading className="mx-auto max-w-[16ch] text-center">Say anything. It stays yours.</Heading>
            <Intro className="mx-auto text-center">A journal only works if you can be honest in it.</Intro>
            <ul className="mt-14 grid gap-4 sm:grid-cols-2 md:mt-20 lg:grid-cols-3">
              {PROMISES.map(({ Icon, title, body }) => (
                <li key={title} className="rounded-[24px] bg-surface p-6">
                  <Icon size={30} className="text-accent" aria-hidden />
                  <h3 className="mt-4 text-title-3">{title}</h3>
                  <p className="mt-2 text-subhead text-ink-soft">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Closing: the question Lifelog would ask, and one button. */}
        <section>
          <div className={`${BAND} text-center`}>
            <ul className="mx-auto flex w-fit flex-col items-end gap-2" aria-label="Things people tell Lifelog">
              {["Gulab finally rose.", "Ammi danced in the kitchen.", "Hamza read aloud, unasked."].map((t) => (
                <li key={t} className="rounded-[24px] rounded-br-md bg-accent px-4 py-2.5 text-body text-accent-ink">
                  {t}
                </li>
              ))}
            </ul>
            <h2 className="mt-12 text-balance text-[2.75rem] font-bold leading-[1.05] tracking-[-0.03em] md:text-[4rem]">What happened today?</h2>
            <Intro className="mx-auto max-w-[40ch]">Tell Lifelog, and it will write tonight&apos;s entry for you.</Intro>
            <div className="mt-8 flex flex-col items-center gap-3">
              <StartButton />
              <p className="flex flex-wrap items-center justify-center text-subhead text-ink-soft">
                Already journaling?
                <Link href="/signin" className="btn btn-plain btn-sm px-1.5">
                  Sign in
                </Link>
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-8 text-footnote text-ink-faint sm:flex-row sm:items-center sm:justify-between md:px-6">
          <Logo />
          <p>A journal you keep by talking. Your chats stay yours.</p>
        </div>
      </footer>
    </div>
  );
}
