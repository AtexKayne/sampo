const USER_KEY = "sampo.last-user";
const SLOTS_KEY = "sampo.offline-slots";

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
