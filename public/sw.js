// Service worker Taman Kereta 2026: hanya untuk notifikasi HP (tidak menyimpan cache data).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "Taman Kereta Jakarta Kota", body: event.data?.text() || "" }; }
  event.waitUntil(self.registration.showNotification(data.title || "Perubahan stamformasi", {
    body: data.body || "Ada perubahan untuk KA stabling DAO.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: data.tag || "taman-kereta",
    renotify: true,
    data: { url: data.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin) { await w.navigate(url); return w.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
