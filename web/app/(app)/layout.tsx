import { Suspense } from "react";
import Nav, { NavShell } from "@/components/nav";
import UnreadBadge from "@/components/unread-badge";
import VerifyBanner from "@/components/verify-banner";
import { read, type Me } from "@/lib/backend";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-[100dvh] lg:grid lg:grid-cols-[15rem_1fr]">
      {/* The plain nav is in the static shell; the highlighted one streams in with the path. */}
      <Suspense fallback={<NavShell path={null} badge={null} />}>
        <Nav
          badge={
            <Suspense fallback={null}>
              <UnreadBadge />
            </Suspense>
          }
        />
      </Suspense>
      {/* Room for the phone tab bar; the chat screens size themselves to the same height. */}
      <div className="min-w-0 pb-[calc(4.25rem+env(safe-area-inset-bottom))] lg:pb-0">
        <Suspense fallback={null}>
          <Unverified />
        </Suspense>
        {children}
      </div>
    </div>
  );
}

async function Unverified() {
  const me = await read<Me>("/me");
  return me && !me.email_verified ? <VerifyBanner email={me.email} /> : null;
}
