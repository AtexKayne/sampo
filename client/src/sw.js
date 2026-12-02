const SHELL_CACHE = "sampo-shell-v4";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"]))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== SHELL_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;
  if (url.pathname === "/ws" || url.pathname.includes("hot-update")) return;
  if (event.request.mode === "navigate") {
    event.respondWith(networkThenShell(event.request));
    return;
  }
  if (isShellAsset(url.pathname)) {
    event.respondWith(networkThenCache(event.request));
  }
});

function isShellAsset(pathname) {
  return (
    pathname.startsWith("/js/") ||
    pathname.startsWith("/css/") ||
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/favicon.ico"
  );
}

async function networkThenShell(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put("/", response.clone());
      return response;
    }
  } catch {
    // Нет сети — оболочка из кэша.
  }
  return (await caches.match("/")) || (await caches.match(request)) || Response.error();
}

async function networkThenCache(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(request, response.clone());
      return response;
    }
  } catch {
    // Нет сети — скрипты и стили из кэша.
  }
  return (await caches.match(request)) || Response.error();
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data?.json() ?? {};
  } catch {
    payload = {};
  }
  const title = payload.title || "Сампо";
  event.waitUntil(showNotification(title, payload));
});

async function showNotification(title, payload) {
  const options = {
    body: payload.body || "",
    lang: "ru",
    icon: "/icons/icon-192.png",
    tag: payload.tag || undefined,
    data: payload.data || {},
  };
  if (Array.isArray(payload.actions) && payload.actions.length) options.actions = payload.actions;
  try {
    await self.registration.showNotification(title, options);
  } catch {
    delete options.actions;
    await self.registration.showNotification(title, options);
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action === "accept" || event.action === "decline" ? event.action : "";
  if (action && data.requestId) {
    event.waitUntil(actOnRequest(data.requestId, action).catch(() => openUrl(data.url || `/requests/${data.requestId}`)));
    return;
  }
  event.waitUntil(openUrl(data.url || "/calendar"));
});

async function actOnRequest(requestId, action) {
  const refreshed = await fetch("/api/auth/refresh", { method: "POST", credentials: "include" });
  if (!refreshed.ok) {
    await openUrl(`/requests/${requestId}`);
    return;
  }
  const session = await refreshed.json().catch(() => null);
  if (!session?.accessToken) {
    await openUrl(`/requests/${requestId}`);
    return;
  }
  const response = await fetch(`/api/requests/${requestId}/${action}`, {
    method: "POST",
    credentials: "include",
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });
  if (!response.ok) await openUrl(`/requests/${requestId}`);
}

async function openUrl(path) {
  const url = new URL(path || "/calendar", self.location.origin).href;
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of windows) {
    if (new URL(client.url).origin !== self.location.origin) continue;
    if (!("navigate" in client)) continue;
    try {
      await client.focus();
      await client.navigate(url);
      return;
    } catch {
      // Это окно не открылось, попробуем новое.
    }
  }
  await self.clients.openWindow(url);
}
