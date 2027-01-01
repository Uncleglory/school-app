/* Glory Schools background notification worker. Push payloads contain only the alert needed by the administrator. */
self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { title: "Glory Schools alert", body: event.data?.text() || "A new school alert is available." }; }
  const title = typeof payload.title === "string" ? payload.title : "Glory Schools alert";
  const options = {
    body: typeof payload.body === "string" ? payload.body : "Open School Hub to view this alert.",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: typeof payload.tag === "string" ? payload.tag : "glory-school-alert",
    renotify: false,
    data: { url: typeof payload.url === "string" ? payload.url : "/dashboard/notifications" },
    vibrate: [250, 100, 250],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/dashboard/notifications", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        await client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});
