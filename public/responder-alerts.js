self.addEventListener("push", (event) => {
  const kind = event.data?.text();
  if (kind !== "test" && kind !== "sos") return;
  const test = kind === "test";
  event.waitUntil(
    self.registration.showNotification(test ? "MORAINE · Test alert" : "MORAINE · New SOS", {
      body: test
        ? "This device can receive alerts. No emergency was created."
        : "Open the responder dashboard to review the report.",
      icon: "/icon-192.png",
      data: { test },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data?.test ? "/responder/settings" : "/responder/dashboard";
  const url = new URL(path, self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url === url.href);
      return open ? open.focus() : self.clients.openWindow(url.href);
    }),
  );
});
