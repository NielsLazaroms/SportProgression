// Only here so the rest timer can show a notification on the phone.
// No caching and no fetch handler on purpose: every deploy stays live at once.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Tapping the rest notification opens the app on the workout it belongs to.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/workouts', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of open) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.focus();
        if (client.url !== url && 'navigate' in client) {
          try {
            await client.navigate(url);
          } catch {
            /* not controlled yet: the app is open, that is enough */
          }
        }
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
