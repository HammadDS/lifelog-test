import Link from "next/link";
import ChatPreview from "@/components/chat-preview";
import Logo from "@/components/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col px-5 py-6 md:px-10">
        <Link href="/" className="w-fit">
          <Logo />
        </Link>
        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</main>
      </div>
      {/* The product itself, playing, instead of a stock illustration. */}
      <aside className="hidden items-center justify-center bg-accent-soft p-12 lg:flex">
        <div className="w-full max-w-md">
          <ChatPreview />
        </div>
      </aside>
    </div>
  );
}
