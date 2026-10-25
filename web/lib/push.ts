// Push notifications in this browser: public/sw.js shows them, backend/app/push.py sends them. Client side only.

/** Whether this browser can get them. iPhones and iPads can only once Lifelog is on the Home Screen. */
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const worker = () => navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });

/** This browser's subscription, when notifications are on. */
export async function currentPush(): Promise<PushSubscription | null> {
  return (await worker()).pushManager.getSubscription();
}

/** Asks for permission and subscribes; null when they say no. Call it straight from a tap: Safari asks only then. */
export async function subscribePush(key: string): Promise<PushSubscription | null> {
  if ((await Notification.requestPermission()) !== "granted") return null;
  const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/")); // the key is base64url
  return (await worker()).pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)),
  });
}
