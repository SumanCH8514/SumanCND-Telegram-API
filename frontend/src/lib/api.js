import axios from "axios";

const http = axios.create({
  baseURL: "/api",
  timeout: 20_000
});

export async function getAuthStatus() {
  const { data } = await http.get("/auth/status");
  return data;
}

export async function login(payload) {
  const { data } = await http.post("/login", payload);
  return data;
}

export async function startScan() {
  const { data } = await http.post("/scan");
  return data;
}

export async function getScanStatus() {
  const { data } = await http.get("/scan/status");
  return data;
}

export async function getChats(params = {}) {
  const { data } = await http.get("/chats", { params });
  return data;
}

export async function getMedia(params = {}) {
  const { data } = await http.get("/media", { params });
  return data;
}

export async function getMediaById(id) {
  const { data } = await http.get(`/media/${id}`);
  return data;
}

export async function searchMedia(q, params = {}) {
  const { data } = await http.get("/search", { params: { q, ...params } });
  return data;
}

export async function setWatchlist(mediaId, enabled) {
  const { data } = await http.post("/watchlist", { mediaId, enabled });
  return data;
}

export async function getWatchlist(params = {}) {
  const { data } = await http.get("/watchlist", { params });
  return data;
}

export async function savePlayback(payload) {
  const { data } = await http.post("/playback", payload);
  return data;
}

export async function getPlayback(mediaId) {
  const { data } = await http.get(`/playback/${mediaId}`);
  return data;
}

export async function saveTmdbApiKey(apiKey) {
  const { data } = await http.post("/settings/tmdb", { apiKey });
  return data;
}

export async function getSettings() {
  const { data } = await http.get("/settings");
  return data;
}

export function streamUrl(chatId, messageId) {
  return `/api/stream/${chatId}/${messageId}`;
}

export function transcodeUrl(chatId, messageId) {
  return `/api/transcode/${chatId}/${messageId}`;
}
