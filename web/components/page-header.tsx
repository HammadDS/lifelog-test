"use client";

import { CaretLeft } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/**
 * The iOS navigation bar with a large title. The title starts big under a clear bar; once it scrolls away, a small
 * centred copy fades into the bar and the bar turns translucent. `actions` sit at the right of the bar, `back` at the
 * left. Put it first in the page's <main>, above a `page` column.
 */
export default function PageHeader({
  title,
  subtitle,
  actions,
  back,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  const big = useRef<HTMLHeadingElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const el = big.current;
    if (!el) return;
    // The bar is 52px tall: the big title counts as gone once it slides under it.
    const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting), { rootMargin: "-52px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <>
      <div
        className={`sticky top-0 z-10 pt-[env(safe-area-inset-top,0px)] transition-[background-color] duration-200 ${
          scrolled ? "material" : ""
        }`}
      >
        <div className="page relative flex h-[3.25rem] items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center">
            {back && (
              <Link
                href={back.href}
                className="-ml-2 inline-flex min-h-11 items-center gap-0.5 pr-2 text-body text-accent transition-opacity active:opacity-55"
              >
                <CaretLeft size={22} weight="bold" aria-hidden />
                {back.label}
              </Link>
            )}
          </div>
          <p
            aria-hidden
            className={`pointer-events-none absolute inset-x-28 truncate text-center text-headline transition-opacity duration-200 ${
              scrolled ? "opacity-100" : "opacity-0"
            }`}
          >
            {title}
          </p>
          <div className="flex flex-1 items-center justify-end gap-2">{actions}</div>
        </div>
      </div>
      <header className="page pb-5">
        <h1 ref={big} className="text-large-title">
          {title}
        </h1>
        {subtitle && <p className="mt-1.5 max-w-[60ch] text-subhead text-ink-soft">{subtitle}</p>}
      </header>
    </>
  );
}
