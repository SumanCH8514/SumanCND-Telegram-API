import axios from "axios";

function normalizeBasePath(value) {
  const raw = String(value || "/").trim();
  if (!raw || raw === "/") {
    return "/";
  }
  const withLeading = raw.startsWith("/") ? raw : `/${raw}`;
  const noTrailing = withLeading.replace(/\/+$/, "");
  return noTrailing || "/";
}

const appBasePath = normalizeBasePath(import.meta.env.BASE_URL || "/");
const apiBasePath = appBasePath === "/" ? "/api" : `${appBasePath}/api`;

const http = axios.create({
  baseURL: apiBasePath,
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

export async function logoutTelegram() {
  const { data } = await http.post("/logout");
  return data;
}

export async function startScan() {
  const { data } = await http.post("/scan");
  return data;
}

export async function stopScan() {
  const { data } = await http.post("/scan/stop");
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

export async function getAllMedia(params = {}) {
  const pageSize = 200;
  const maxPages = 40;
  let page = 1;
  let total = Infinity;
  const items = [];

  while (page <= maxPages && items.length < total) {
    const data = await getMedia({ ...params, page, pageSize });
    const batch = data?.items || [];
    total = Number.isFinite(data?.total) ? Number(data.total) : items.length + batch.length;
    items.push(...batch);
    if (!batch.length) {
      break;
    }
    page += 1;
  }

  return { items, total: Number.isFinite(total) ? total : items.length };
}

export async function getMediaById(id) {
  const { data } = await http.get(`/media/${id}`);
  return data;
}

export async function updateMediaTechnical(mediaId, payload) {
  const { data } = await http.post(`/media/${mediaId}/technical`, payload);
  return data;
}

export async function enrichMedia(mediaId) {
  const { data } = await http.post(`/media/${mediaId}/enrich`);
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
  const c = encodeURIComponent(String(chatId));
  const m = encodeURIComponent(String(messageId));
  return `${apiBasePath}/stream/${c}/${m}`;
}

export function downloadUrl(chatId, messageId) {
  return `${streamUrl(chatId, messageId)}?download=1`;
}

export function transcodeUrl(chatId, messageId) {
  const c = encodeURIComponent(String(chatId));
  const m = encodeURIComponent(String(messageId));
  return `${apiBasePath}/transcode/${c}/${m}`;
}

export async function probeTranscode(chatId, messageId) {
  const { data } = await http.get(`/transcode/${chatId}/${messageId}`, {
    params: { probe: 1 }
  });
  return data;
}
