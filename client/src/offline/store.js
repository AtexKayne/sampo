const USER_KEY = "sampo.last-user";
const SLOTS_KEY = "sampo.offline-slots";
const REQUESTS_KEY = "sampo.offline-requests";
const WINDOWS_KEY = "sampo.offline-windows";

function readJson(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Приватный режим или переполненное хранилище.
  }
}

export function rememberLastUser(user) {
  writeJson(USER_KEY, user);
}

export function readLastUser() {
  const user = readJson(USER_KEY);
  return user && typeof user === "object" && user.id ? user : null;
}

export function forgetLastUser() {
  writeJson(USER_KEY, null);
  writeJson(SLOTS_KEY, null);
  writeJson(REQUESTS_KEY, null);
  writeJson(WINDOWS_KEY, null);
}

function slotsMap() {
  const data = readJson(SLOTS_KEY);
  return data && typeof data === "object" ? data : {};
}

function slotsEntryKey(userId, from, to) {
  return `${userId}:${from}:${to}`;
}

export function rememberSlots(userId, from, to, payload) {
  if (!userId || !payload) return;
  const all = slotsMap();
  all[slotsEntryKey(userId, from, to)] = { slots: payload.slots ?? [], savedAt: Date.now() };
  writeJson(SLOTS_KEY, all);
}

export function readSlots(userId, from, to) {
  if (!userId) return null;
  const entry = slotsMap()[slotsEntryKey(userId, from, to)];
  if (!entry || !Array.isArray(entry.slots)) return null;
  return { slots: entry.slots, savedAt: entry.savedAt, offline: true };
}

export function readSlot(userId, id) {
  if (!userId || !id) return null;
  for (const [key, entry] of Object.entries(slotsMap())) {
    if (!key.startsWith(`${userId}:`) || !Array.isArray(entry?.slots)) continue;
    const slot = entry.slots.find((item) => item.id === id);
    if (slot) return { ...slot, offline: true };
  }
  return null;
}

function windowsMap() {
  const data = readJson(WINDOWS_KEY);
  return data && typeof data === "object" ? data : {};
}

export function rememberWindows(userId, payload) {
  if (!userId || !payload) return;
  const all = windowsMap();
  all[userId] = { windows: payload.windows ?? [], savedAt: Date.now() };
  writeJson(WINDOWS_KEY, all);
}

export function readWindows(userId) {
  if (!userId) return null;
  const entry = windowsMap()[userId];
  if (!entry || !Array.isArray(entry.windows)) return null;
  return { windows: entry.windows, savedAt: entry.savedAt, offline: true };
}

function requestsState(userId) {
  const all = readJson(REQUESTS_KEY);
  const entry = all && typeof all === "object" ? all[userId] : null;
  if (!entry || typeof entry !== "object") return { boxes: {}, byId: {} };
  return {
    boxes: entry.boxes && typeof entry.boxes === "object" ? entry.boxes : {},
    byId: entry.byId && typeof entry.byId === "object" ? entry.byId : {},
  };
}

function writeRequestsState(userId, state) {
  const all = readJson(REQUESTS_KEY);
  const next = all && typeof all === "object" ? { ...all } : {};
  next[userId] = state;
  writeJson(REQUESTS_KEY, next);
}

function indexRequests(byId, requests) {
  const next = { ...byId };
  for (const item of requests) {
    if (item?.id) next[item.id] = item;
  }
  return next;
}

export function rememberRequestBox(userId, box, payload) {
  if (!userId || !box || !payload) return;
  const state = requestsState(userId);
  const requests = payload.requests ?? [];
  state.boxes[box] = { requests, savedAt: Date.now() };
  state.byId = indexRequests(state.byId, requests);
  writeRequestsState(userId, state);
}

export function readRequestBox(userId, box) {
  if (!userId || !box) return null;
  const entry = requestsState(userId).boxes[box];
  if (!entry || !Array.isArray(entry.requests)) return null;
  return { requests: entry.requests, savedAt: entry.savedAt, offline: true };
}

export function rememberRequest(userId, item) {
  if (!userId || !item?.id) return;
  const state = requestsState(userId);
  state.byId[item.id] = item;
  writeRequestsState(userId, state);
}

export function readRequest(userId, id) {
  if (!userId || !id) return null;
  const item = requestsState(userId).byId[id];
  if (!item) return null;
  return { ...item, offline: true };
}
