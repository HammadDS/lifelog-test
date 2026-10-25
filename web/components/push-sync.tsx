"use client";

import { useEffect } from "react";
import { savePush } from "@/app/actions";
import { currentPush, pushSupported } from "@/lib/push";

/** Notifications belong to a signed-in session: after signing in again on this device, this hands the new session the
 *  browser's subscription, so they keep coming. Renders nothing. */
export default function PushSync() {
  useEffect(() => {
    if (!pushSupported() || Notification.permission !== "granted") return;
    currentPush()
      .then((sub) => sub && savePush(sub.toJSON()))
      .catch(() => {}); // best effort: Settings shows the real state
  }, []);
  return null;
}
