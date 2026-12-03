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
  const shell = event.request.mode === "navigate";
  if (!shell && !isShellAsset(url.pathname)) return;
  if (__SW_DEV__) {
    event.respondWith(networkThenCache(event.request, shell));
    return;
  }
  event.respondWith(cacheFirst(event, event.request, shell));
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

async function cacheFirst(event, request, shell) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = shell ? (await cache.match("/")) || (await cache.match(request)) : await cache.match(request);
  const revalidate = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(shell ? "/" : request, response.clone());
      return response;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(revalidate);
    return cached;
  }
  const response = await revalidate;
  return response?.ok ? response : Response.error();
}

async function networkThenCache(request, shell) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(shell ? "/" : request, response.clone());
      return response;
    }
  } catch {
    // Нет сети — оболочка и скрипты из кэша.
  }
  const cached = shell ? (await cache.match("/")) || (await cache.match(request)) : await cache.match(request);
  return cached || Response.error();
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
