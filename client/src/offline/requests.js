import { api } from "../api/client.js";
import { readRequest, readRequestBox, rememberRequest, rememberRequestBox } from "./store.js";

export async function loadRequestBox(userId, box) {
  try {
    const data = await api(`/api/requests?box=${encodeURIComponent(box)}`);
    rememberRequestBox(userId, box, data);
    return data;
  } catch (error) {
    const cached = readRequestBox(userId, box);
    if (error.code === "NETWORK" && cached) return { ...cached, offline: true };
    throw error;
  }
}

export async function loadRequest(userId, id) {
  try {
    const data = await api(`/api/requests/${id}`);
    rememberRequest(userId, data);
    return data;
  } catch (error) {
    const cached = readRequest(userId, id);
    if (error.code === "NETWORK" && cached) return { ...cached, offline: true };
    throw error;
  }
}
