const offlineCache = "mealmeter-offline-v1";
self.addEventListener("install", event => event.waitUntil((async () => {
  try {
    const cache = await caches.open(offlineCache);
    await cache.add("/offline.html");
  } catch {
    // Push and online navigation can still work if the offline page could not be saved.
  }
  await self.skipWaiting();
})()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
  if (event.request.mode !== "navigate" || new URL(event.request.url).pathname !== "/") return;
  event.respondWith(fetch(event.request, { cache: "no-cache" }).catch(async () =>
    await caches.match("/offline.html", { cacheName: offlineCache }) ?? Response.error()
  ));
});

self.addEventListener("push", event => {
  let update = {};
  try { update = event.data?.json() ?? {}; } catch {}
  const title = typeof update.title === "string" ? "MealMeter: " + update.title : "MealMeter";
  event.waitUntil(self.registration.showNotification(title, {
    body: update.test ? "Notifications are working on this device." : "Open MealMeter to see the update.",
    icon: "/app-icon-192.png",
    tag: update.tag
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
