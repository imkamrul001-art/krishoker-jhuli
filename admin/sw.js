// অ্যাডমিন: নতুন অর্ডারের নোটিফিকেশন দেখানো আর চাপ দিলে প্যানেল খোলা
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = all.find(c => c.url.includes("/admin"));
    if (open) return open.focus();
    return self.clients.openWindow("/admin/");
  })());
});
