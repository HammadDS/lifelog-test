"use client";

import { Bell, BookOpenText, Brain, ChatCircleDots, GearSix, House, MagnifyingGlass } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Logo from "./logo";

// Phones get the five tabs without `wide`; Memory is reached from Home and Settings, Search from the Journal page.
const ITEMS = [
  { href: "/home", label: "Home", Icon: House },
  { href: "/chat", label: "Chat", Icon: ChatCircleDots },
  { href: "/journal", label: "Journal", Icon: BookOpenText },
  { href: "/notifications", label: "Notifications", Icon: Bell, short: "Alerts" },
  { href: "/memory", label: "Memory", Icon: Brain, wide: true },
  { href: "/search", label: "Search", Icon: MagnifyingGlass, wide: true },
  { href: "/settings", label: "Settings", Icon: GearSix },
];

/** The nav with the current page highlighted. The path is runtime data, so the layout wraps this in Suspense. */
export default function Nav({ badge }: { badge: React.ReactNode }) {
  return <NavShell path={usePathname()} badge={badge} />;
}

// One nav element: a floating glass tab bar on phones (iOS 26), an inset glass sidebar from lg up (iPadOS).
// An open chat fills the phone screen, like Messages, so the tab bar steps aside there.
// Z-index scale: 10 page nav bars, 20 nav, 30 dialogs.
export function NavShell({ path, badge }: { path: string | null; badge: React.ReactNode }) {
  const inChat = path !== null && path.startsWith("/chat/");
  return (
    <nav
      aria-label="Main"
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(env(safe-area-inset-bottom,0px),0.75rem)] lg:sticky lg:top-0 lg:h-[100dvh] lg:p-3 ${
        inChat ? "max-lg:hidden" : ""
      }`}
    >
      <div className="material pointer-events-auto mx-auto max-w-md rounded-full shadow-float lg:flex lg:h-full lg:max-w-none lg:flex-col lg:rounded-[24px] lg:p-3">
        <Link href="/" className="mb-5 hidden px-2 pt-2 lg:inline-flex">
          <Logo />
        </Link>
        <ul className="grid grid-cols-5 p-1 lg:flex lg:flex-col lg:gap-0.5 lg:p-0">
          {ITEMS.map(({ href, label, Icon, ...item }) => {
            const short = "short" in item ? item.short : label;
            const active = path !== null && (path === href || path.startsWith(`${href}/`));
            return (
              <li key={href} className={"wide" in item ? "hidden lg:block" : undefined}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center gap-0.5 rounded-full py-1.5 text-caption-2 font-medium transition active:scale-[0.97] lg:flex-row lg:gap-3 lg:px-3 lg:py-2 lg:text-body lg:font-normal ${
                    active
                      ? "bg-sunken text-accent lg:bg-accent lg:text-accent-ink"
                      : "text-ink hover:bg-sunken"
                  }`}
                >
                  <span className="relative">
                    <Icon size={24} weight={active ? "fill" : "regular"} />
                    {href === "/notifications" && badge}
                  </span>
                  <span className="lg:hidden">{short}</span>
                  <span className="hidden lg:inline">{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
