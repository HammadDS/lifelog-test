import Link from "next/link";
import ChatPreview from "@/components/chat-preview";
import Phone from "@/components/landing/phone";
import Logo from "@/components/logo";

// Apple Account sign-in: one centered column on the grey ground under a large app icon. On wide screens the product
// plays beside it, on a phone, the way Apple's own pages show an app.
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col px-4 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] md:px-10">
        <Link href="/" className="w-fit">
          <Logo />
        </Link>
        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <span
            aria-hidden
            className="mb-6 grid size-18 place-items-center self-center rounded-[16px] bg-accent text-large-title leading-none text-accent-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.35)]"
          >
            l
          </span>
          {children}
        </main>
      </div>
      {/* The product itself, playing, instead of a stock illustration. */}
      <aside className="hidden p-4 lg:flex">
        <div className="flex flex-1 items-center justify-center rounded-[32px] bg-accent-soft p-12">
          <Phone className="w-80">
            <ChatPreview />
          </Phone>
        </div>
      </aside>
    </div>
  );
}
