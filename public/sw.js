self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  event.waitUntil(self.registration.showNotification("MealMeter", {
    body: "You have a new update. Open MealMeter to see it.",
    icon: "/app-icon-192.png"
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL("/#notifications", self.location.origin);
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).pathname !== "/") continue;
      try {
        const opened = await client.navigate(url.href);
        if (opened) return await opened.focus();
      } catch {
        // Try another app window before opening a new one.
      }
    }
    return self.clients.openWindow(url.href);
  })());
});
