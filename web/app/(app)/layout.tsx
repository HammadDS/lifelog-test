import { Suspense } from "react";
import Nav, { NavShell } from "@/components/nav";
import PaletteSync from "@/components/palette-sync";
import PushSync from "@/components/push-sync";
import UnreadBadge from "@/components/unread-badge";
import VerifyBanner from "@/components/verify-banner";
import { read, type Me } from "@/lib/backend";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-[100dvh] lg:grid lg:grid-cols-[17rem_1fr]">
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
      {/* Room under the floating phone tab bar. A full-screen view (the chat, marked data-fullscreen) sizes itself. */}
      <div className="min-w-0 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] has-[[data-fullscreen]]:pb-0 lg:pb-0">
        <Suspense fallback={null}>
          <FromAccount />
        </Suspense>
        {children}
      </div>
    </div>
  );
}

async function FromAccount() {
  const me = await read<Me>("/me");
  if (!me) return null;
  return (
    <>
      <PaletteSync palette={me.palette} />
      <PushSync />
      {!me.email_verified && <VerifyBanner email={me.email} />}
    </>
  );
}
