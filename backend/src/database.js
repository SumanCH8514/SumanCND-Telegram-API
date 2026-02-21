const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const { config } = require("./config");

const dbDir = path.dirname(config.dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(config.dbPath);
db.pragma("journal_mode = WAL");
db.pragma("synchronous = NORMAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS chats (
  chat_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT,
  username TEXT,
  last_scanned_at INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  message_id INTEGER NOT NULL,
  file_name TEXT NOT NULL,
  extension TEXT,
  mime_type TEXT,
  size_bytes INTEGER,
  duration_seconds INTEGER,
  width INTEGER,
  height INTEGER,
  doc_id TEXT NOT NULL,
  doc_access_hash TEXT NOT NULL,
  file_reference TEXT NOT NULL,
  dc_id INTEGER NOT NULL,
  added_at INTEGER NOT NULL,
  tmdb_type TEXT,
  tmdb_id INTEGER,
  tmdb_title TEXT,
  tmdb_overview TEXT,
  tmdb_rating REAL,
  tmdb_poster TEXT,
  tmdb_backdrop TEXT,
  tmdb_extra_json TEXT,
  UNIQUE(chat_id, message_id)
);

CREATE TABLE IF NOT EXISTS watchlist (
  media_id INTEGER PRIMARY KEY,
  added_at INTEGER NOT NULL,
  FOREIGN KEY (media_id) REFERENCES media(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS playback (
  media_id INTEGER PRIMARY KEY,
  position_seconds REAL NOT NULL DEFAULT 0,
  duration_seconds REAL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (media_id) REFERENCES media(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  encrypted INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS transcode_failures (
  media_id INTEGER PRIMARY KEY,
  failure_count INTEGER NOT NULL DEFAULT 1,
  last_error TEXT,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (media_id) REFERENCES media(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_media_chat ON media(chat_id);
CREATE INDEX IF NOT EXISTS idx_media_added_at ON media(added_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_search_file ON media(file_name);
CREATE INDEX IF NOT EXISTS idx_media_search_tmdb_title ON media(tmdb_title);
CREATE INDEX IF NOT EXISTS idx_transcode_failures_updated_at ON transcode_failures(updated_at DESC);
`);

const stmt = {
  upsertChat: db.prepare(`
    INSERT INTO chats (chat_id, title, type, username, last_scanned_at)
    VALUES (@chat_id, @title, @type, @username, @last_scanned_at)
    ON CONFLICT(chat_id) DO UPDATE SET
      title = excluded.title,
      type = excluded.type,
      username = excluded.username,
      last_scanned_at = excluded.last_scanned_at
  `),
  upsertMedia: db.prepare(`
    INSERT INTO media (
      chat_id, message_id, file_name, extension, mime_type, size_bytes, duration_seconds, width, height,
      doc_id, doc_access_hash, file_reference, dc_id, added_at,
      tmdb_type, tmdb_id, tmdb_title, tmdb_overview, tmdb_rating, tmdb_poster, tmdb_backdrop, tmdb_extra_json
    ) VALUES (
      @chat_id, @message_id, @file_name, @extension, @mime_type, @size_bytes, @duration_seconds, @width, @height,
      @doc_id, @doc_access_hash, @file_reference, @dc_id, @added_at,
      @tmdb_type, @tmdb_id, @tmdb_title, @tmdb_overview, @tmdb_rating, @tmdb_poster, @tmdb_backdrop, @tmdb_extra_json
    )
    ON CONFLICT(chat_id, message_id) DO UPDATE SET
      file_name = excluded.file_name,
      extension = excluded.extension,
      mime_type = excluded.mime_type,
      size_bytes = excluded.size_bytes,
      duration_seconds = excluded.duration_seconds,
      width = excluded.width,
      height = excluded.height,
      doc_id = excluded.doc_id,
      doc_access_hash = excluded.doc_access_hash,
      file_reference = excluded.file_reference,
      dc_id = excluded.dc_id,
      tmdb_type = COALESCE(excluded.tmdb_type, media.tmdb_type),
      tmdb_id = COALESCE(excluded.tmdb_id, media.tmdb_id),
      tmdb_title = COALESCE(excluded.tmdb_title, media.tmdb_title),
      tmdb_overview = COALESCE(excluded.tmdb_overview, media.tmdb_overview),
      tmdb_rating = COALESCE(excluded.tmdb_rating, media.tmdb_rating),
      tmdb_poster = COALESCE(excluded.tmdb_poster, media.tmdb_poster),
      tmdb_backdrop = COALESCE(excluded.tmdb_backdrop, media.tmdb_backdrop),
      tmdb_extra_json = COALESCE(excluded.tmdb_extra_json, media.tmdb_extra_json)
  `),
  setWatchlist: db.prepare(`
    INSERT INTO watchlist (media_id, added_at) VALUES (?, ?)
    ON CONFLICT(media_id) DO UPDATE SET added_at = excluded.added_at
  `),
  removeWatchlist: db.prepare(`DELETE FROM watchlist WHERE media_id = ?`),
  setPlayback: db.prepare(`
    INSERT INTO playback (media_id, position_seconds, duration_seconds, updated_at)
    VALUES (@media_id, @position_seconds, @duration_seconds, @updated_at)
    ON CONFLICT(media_id) DO UPDATE SET
      position_seconds = excluded.position_seconds,
      duration_seconds = excluded.duration_seconds,
      updated_at = excluded.updated_at
  `),
  setSetting: db.prepare(`
    INSERT INTO settings (key, value, encrypted) VALUES (@key, @value, @encrypted)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, encrypted = excluded.encrypted
  `),
  upsertTranscodeFailure: db.prepare(`
    INSERT INTO transcode_failures (media_id, failure_count, last_error, updated_at)
    VALUES (@media_id, 1, @last_error, @updated_at)
    ON CONFLICT(media_id) DO UPDATE SET
      failure_count = transcode_failures.failure_count + 1,
      last_error = excluded.last_error,
      updated_at = excluded.updated_at
  `)
};

function listChats({ q = "", page = 1, pageSize = 50 }) {
  const offset = (page - 1) * pageSize;
  const rows = db.prepare(`
    SELECT chat_id, title, type, username, last_scanned_at
    FROM chats
    WHERE (? = '' OR title LIKE ? OR username LIKE ?)
    ORDER BY title COLLATE NOCASE ASC
    LIMIT ? OFFSET ?
  `).all(q, `%${q}%`, `%${q}%`, pageSize, offset);

  const total = db.prepare(`
    SELECT COUNT(*) AS c
    FROM chats
    WHERE (? = '' OR title LIKE ? OR username LIKE ?)
  `).get(q, `%${q}%`, `%${q}%`).c;

  return { items: rows, total, page, pageSize };
}

function listMedia({ q = "", chatId = "", page = 1, pageSize = 60, videosOnly = false, watchlistOnly = false }) {
  const offset = (page - 1) * pageSize;
  const clauses = ["1=1"];
  const params = [];

  if (q) {
    clauses.push("(m.file_name LIKE ? OR COALESCE(m.tmdb_title, '') LIKE ? OR c.title LIKE ?)");
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (chatId) {
    clauses.push("m.chat_id = ?");
    params.push(chatId);
  }
  if (videosOnly) {
    clauses.push("(m.mime_type LIKE 'video/%' OR m.extension IN ('mkv','mp4','webm','avi'))");
  }
  if (watchlistOnly) {
    clauses.push("w.media_id IS NOT NULL");
  }

  const where = clauses.join(" AND ");

  const items = db.prepare(`
    SELECT
      m.*,
      c.title AS chat_title,
      CASE WHEN w.media_id IS NULL THEN 0 ELSE 1 END AS in_watchlist,
      p.position_seconds,
      p.duration_seconds AS playback_duration,
      p.updated_at AS playback_updated_at
    FROM media m
    JOIN chats c ON c.chat_id = m.chat_id
    LEFT JOIN watchlist w ON w.media_id = m.id
    LEFT JOIN playback p ON p.media_id = m.id
    WHERE ${where}
    ORDER BY m.added_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  const total = db.prepare(`
    SELECT COUNT(*) AS c
    FROM media m
    JOIN chats c ON c.chat_id = m.chat_id
    LEFT JOIN watchlist w ON w.media_id = m.id
    WHERE ${where}
  `).get(...params).c;

  return { items, total, page, pageSize };
}

function getMediaById(id) {
  return db.prepare(`
    SELECT m.*, c.title AS chat_title,
      CASE WHEN w.media_id IS NULL THEN 0 ELSE 1 END AS in_watchlist
    FROM media m
    JOIN chats c ON c.chat_id = m.chat_id
    LEFT JOIN watchlist w ON w.media_id = m.id
    WHERE m.id = ?
  `).get(id);
}

function getMediaByChatAndMessage(chatId, messageId) {
  return db.prepare(`
    SELECT
      m.*,
      c.title AS chat_title,
      c.type AS chat_type,
      c.username AS chat_username
    FROM media m
    LEFT JOIN chats c ON c.chat_id = m.chat_id
    WHERE m.chat_id = ? AND m.message_id = ?
  `).get(chatId, messageId);
}

function updateTmdb(mediaId, tmdb) {
  db.prepare(`
    UPDATE media
    SET tmdb_type = @tmdb_type,
        tmdb_id = @tmdb_id,
        tmdb_title = @tmdb_title,
        tmdb_overview = @tmdb_overview,
        tmdb_rating = @tmdb_rating,
        tmdb_poster = @tmdb_poster,
        tmdb_backdrop = @tmdb_backdrop,
        tmdb_extra_json = @tmdb_extra_json
    WHERE id = @id
  `).run({
    id: mediaId,
    tmdb_type: tmdb?.type || null,
    tmdb_id: tmdb?.id || null,
    tmdb_title: tmdb?.title || null,
    tmdb_overview: tmdb?.overview || null,
    tmdb_rating: tmdb?.rating || null,
    tmdb_poster: tmdb?.poster || null,
    tmdb_backdrop: tmdb?.backdrop || null,
    tmdb_extra_json: tmdb?.extra ? JSON.stringify(tmdb.extra) : null
  });
}

function updateMediaTechnicalMetadata(mediaId, technical = {}) {
  db.prepare(`
    UPDATE media
    SET
      duration_seconds = COALESCE(@duration_seconds, duration_seconds),
      width = COALESCE(@width, width),
      height = COALESCE(@height, height)
    WHERE id = @id
  `).run({
    id: mediaId,
    duration_seconds: technical.durationSeconds != null ? Math.round(Number(technical.durationSeconds)) : null,
    width: technical.width != null ? Math.round(Number(technical.width)) : null,
    height: technical.height != null ? Math.round(Number(technical.height)) : null
  });
}

function setWatchlist(mediaId, enabled) {
  if (enabled) {
    stmt.setWatchlist.run(mediaId, Date.now());
  } else {
    stmt.removeWatchlist.run(mediaId);
  }
}

function listWatchlist({ page = 1, pageSize = 60 }) {
  return listMedia({ page, pageSize, watchlistOnly: true });
}

function savePlayback({ mediaId, positionSeconds, durationSeconds }) {
  stmt.setPlayback.run({
    media_id: mediaId,
    position_seconds: positionSeconds,
    duration_seconds: durationSeconds || null,
    updated_at: Date.now()
  });
}

function getPlayback(mediaId) {
  return db.prepare(`SELECT * FROM playback WHERE media_id = ?`).get(mediaId);
}

function saveSetting({ key, value, encrypted = 0 }) {
  stmt.setSetting.run({ key, value, encrypted });
}

function getSetting(key) {
  return db.prepare(`SELECT key, value, encrypted FROM settings WHERE key = ?`).get(key);
}

function getScanStats() {
  return db.prepare(`SELECT COUNT(*) AS mediaCount FROM media`).get();
}

function recordTranscodeFailure(mediaId, errorText = "") {
  const id = Number(mediaId);
  if (!Number.isFinite(id) || id <= 0) {
    return;
  }
  stmt.upsertTranscodeFailure.run({
    media_id: id,
    last_error: String(errorText || "").slice(0, 4000),
    updated_at: Date.now()
  });
}

function clearTranscodeFailure(mediaId) {
  const id = Number(mediaId);
  if (!Number.isFinite(id) || id <= 0) {
    return;
  }
  db.prepare(`DELETE FROM transcode_failures WHERE media_id = ?`).run(id);
}

function getInformationStats() {
  const totals = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM media) AS totalMedia,
      (SELECT COUNT(*) FROM chats) AS totalChats,
      (SELECT COUNT(*) FROM watchlist) AS totalWatchlist,
      (SELECT COUNT(*) FROM playback WHERE position_seconds > 0) AS totalInProgress
  `).get();

  const transcode = db.prepare(`
    SELECT
      COUNT(*) AS failedItems,
      COALESCE(SUM(failure_count), 0) AS failedAttempts,
      MAX(updated_at) AS lastFailedAt
    FROM transcode_failures
  `).get();

  return {
    totalMedia: Number(totals?.totalMedia || 0),
    totalChats: Number(totals?.totalChats || 0),
    totalWatchlist: Number(totals?.totalWatchlist || 0),
    totalInProgress: Number(totals?.totalInProgress || 0),
    transcodeFailedItems: Number(transcode?.failedItems || 0),
    transcodeFailedAttempts: Number(transcode?.failedAttempts || 0),
    transcodeLastFailedAt: transcode?.lastFailedAt ? Number(transcode.lastFailedAt) : null
  };
}

module.exports = {
  db,
  upsertChat: (payload) => stmt.upsertChat.run(payload),
  upsertMedia: (payload) => stmt.upsertMedia.run(payload),
  listChats,
  listMedia,
  getMediaById,
  getMediaByChatAndMessage,
  updateTmdb,
  updateMediaTechnicalMetadata,
  setWatchlist,
  listWatchlist,
  savePlayback,
  getPlayback,
  saveSetting,
  getSetting,
  getScanStats,
  recordTranscodeFailure,
  clearTranscodeFailure,
  getInformationStats
};
