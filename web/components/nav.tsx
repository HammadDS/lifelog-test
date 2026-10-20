"use client";

import { Bell, BookOpenText, Brain, ChartLineUp, ChatCircleDots, GearSix, MagnifyingGlass } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Logo from "./logo";

// Phones get the five tabs without `wide`; Memory is reached from Insights and Settings, Search from the Journal page.
const ITEMS = [
  { href: "/chat", label: "Chat", Icon: ChatCircleDots },
  { href: "/journal", label: "Journal", Icon: BookOpenText },
  { href: "/insights", label: "Insights", Icon: ChartLineUp },
  { href: "/notifications", label: "Notifications", Icon: Bell, short: "Alerts" },
  { href: "/memory", label: "Memory", Icon: Brain, wide: true },
  { href: "/search", label: "Search", Icon: MagnifyingGlass, wide: true },
  { href: "/settings", label: "Settings", Icon: GearSix },
];

/** The nav with the current page highlighted. The path is runtime data, so the layout wraps this in Suspense. */
export default function Nav({ badge }: { badge: React.ReactNode }) {
  return <NavShell path={usePathname()} badge={badge} />;
}

// One nav element: a bottom tab bar on phones, a sidebar from lg up.
// Z-index scale: 20 nav, 30 dialogs.
export function NavShell({ path, badge }: { path: string | null; badge: React.ReactNode }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:sticky lg:top-0 lg:h-[100dvh] lg:border-r lg:border-t-0 lg:bg-surface lg:p-5 lg:backdrop-blur-none"
    >
      <Link href="/" className="mb-10 hidden px-2 pt-1 lg:inline-flex">
        <Logo />
      </Link>
      <ul className="grid grid-cols-5 lg:flex lg:flex-col lg:gap-1">
        {ITEMS.map(({ href, label, Icon, ...item }) => {
          const short = "short" in item ? item.short : label;
          const active = path !== null && (path === href || path.startsWith(`${href}/`));
          return (
            <li key={href} className={"wide" in item ? "hidden lg:block" : undefined}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors lg:flex-row lg:gap-3 lg:rounded-full lg:px-4 lg:text-[15px] ${
                  active
                    ? "text-accent lg:bg-accent-soft lg:text-accent-soft-ink"
                    : "text-ink-faint hover:text-ink lg:hover:bg-sunken"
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
    </nav>
  );
}
