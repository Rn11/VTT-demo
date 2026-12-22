/* global self */
/*
 * Nur für Browser-Meldungen („Du bist am Zug“): Handys zeigen sie ausschließlich über einen
 * Service Worker. Kein Zwischenspeicher, kein Push – Updates kommen wie bisher direkt vom Server.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = event.notification.data?.path ?? '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).pathname === path);
      return open ? open.focus() : self.clients.openWindow(path);
    }),
  );
});
