const SHELL_CACHE = "sampo-shell-v4";
const DEV_SERVER = self.location.port === "8080";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => precacheShell(cache))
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
  if (DEV_SERVER) {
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
  const cached = await readCached(cache, request, shell);
  const revalidate = refresh(cache, request, shell);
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
      store(cache, shell ? "/" : request, response.clone()).catch(() => {});
      return response;
    }
  } catch {
    // Нет сети — оболочка и скрипты из кэша.
  }
  return (await readCached(cache, request, shell)) || Response.error();
}

async function precacheShell(cache) {
  const index = await fetch(new Request("/", { cache: "reload" }));
  if (!index.ok) return;
  const html = await index.clone().text();
  await store(cache, "/", index);
  const urls = new Set(["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/favicon.ico"]);
  for (const match of html.matchAll(/\s(?:src|href)="(\/[^"]+)"/g)) urls.add(match[1].split("#")[0]);
  await Promise.all(
    [...urls].map(async (url) => {
      try {
        const response = await fetch(url);
        if (response.ok) await store(cache, url, response);
      } catch {
        // Необязательный файл оболочки.
      }
    }),
  );
}

async function refresh(cache, request, shell) {
  try {
    const response = await fetch(request);
    if (response.ok) await store(cache, shell ? "/" : request, response.clone());
    return response;
  } catch {
    return null;
  }
}

async function readCached(cache, request, shell) {
  if (shell) return (await cache.match("/")) || (await cache.match(request));
  return cache.match(request);
}

async function store(cache, key, response) {
  const headers = new Headers(response.headers);
  headers.delete("cache-control");
  headers.delete("pragma");
  headers.delete("expires");
  const body = await response.blob();
  await cache.put(
    key,
    new Response(body, { status: response.status, statusText: response.statusText, headers }),
  );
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
