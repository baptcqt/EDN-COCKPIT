/* Gestion des notifications push, importée par le service worker Workbox (vite.config.ts) */

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Rappel', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Rappel';
  const options = {
    body: data.body || '',
    tag: data.tag || undefined,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: data.url || '/' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          // Ouvre la bonne page (ex. Replanifier) dans l'app déjà ouverte
          const target = new URL(url, self.location.origin).href;
          const navigate = client.url !== target && 'navigate' in client
            ? client.navigate(target).catch(() => client)
            : Promise.resolve(client);
          return navigate.then((c) => (c || client).focus());
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
