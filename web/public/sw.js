// Lifelog's service worker. It only shows push notifications (sent by backend/app/push.py) and opens the app when one
// is tapped; it caches nothing. Registered by lib/push.ts.

self.addEventListener("install", () => self.skipWaiting()); // a new version takes over at once
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const { title, body, url, tag } = event.data.json();
  // renotify: a newer reply in the same chat replaces the old notification and still alerts.
  event.waitUntil(self.registration.showNotification(title, { body, tag, renotify: true, icon: "/icon-192.png", data: { url } }));
});

// Tapping one brings an open Lifelog window forward and goes to the question, or opens the app there.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (open) {
        await open.focus();
        return open.navigate(url).catch(() => self.clients.openWindow(url)); // a window this worker doesn't control
      }
      return self.clients.openWindow(url);
    })(),
  );
});
