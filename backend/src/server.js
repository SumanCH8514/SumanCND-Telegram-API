const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const { z } = require("zod");
const { config } = require("./config");
const db = require("./database");
const telegram = require("./telegram");
const { streamMedia, transcodeMedia } = require("./stream");
const { enrichFromFilename } = require("./tmdb");
const { encryptString, decryptString } = require("./security");

const app = express();

app.disable("x-powered-by");
if (config.appBasePath !== "/") {
  app.use((req, _res, next) => {
    const originalUrl = String(req.url || "/");
    const queryIndex = originalUrl.indexOf("?");
    const pathname = queryIndex >= 0 ? originalUrl.slice(0, queryIndex) : originalUrl;
    if (pathname === config.appBasePath || pathname.startsWith(`${config.appBasePath}/`)) {
      const strippedPath = pathname.slice(config.appBasePath.length) || "/";
      const suffix = queryIndex >= 0 ? originalUrl.slice(queryIndex) : "";
      req.url = `${strippedPath}${suffix}`;
    }
    next();
  });
}
app.use(helmet({
  crossOriginResourcePolicy: false,
  contentSecurityPolicy: false
}));
app.use(cors({ origin: true, credentials: false }));
app.use(express.json({ limit: "1mb" }));
app.use(morgan(config.isProd ? "combined" : "dev"));
app.use(rateLimit({
  windowMs: 60_000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false
}));

const loginSchema = z.object({
  action: z.enum(["start", "verify", "password"]),
  apiId: z.union([z.string(), z.number()]).optional(),
  apiHash: z.string().optional(),
  phoneNumber: z.string().optional(),
  phoneCode: z.string().optional(),
  password: z.string().optional()
});

const watchlistSchema = z.object({
  mediaId: z.number().int().positive(),
  enabled: z.boolean()
});

const playbackSchema = z.object({
  mediaId: z.number().int().positive(),
  positionSeconds: z.number().min(0),
  durationSeconds: z.number().min(0).optional()
});

const tmdbSchema = z.object({
  apiKey: z.string().min(10)
});

const technicalSchema = z.object({
  durationSeconds: z.number().positive().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional()
});

let scanState = {
  running: false,
  startedAt: null,
  endedAt: null,
  processedChats: 0,
  processedMedia: 0,
  error: null,
  stopRequested: false,
  stopped: false
};

function getTmdbApiKey() {
  const row = db.getSetting("tmdb_api_key");
  if (!row) {
    return null;
  }
  if (row.encrypted) {
    try {
      return decryptString(row.value, config.sumancndSecret);
    } catch {
      return null;
    }
  }
  return row.value;
}

function getTmdbMaskedKey() {
  const apiKey = getTmdbApiKey();
  if (!apiKey) {
    return null;
  }
  return `xxx${String(apiKey).slice(-9)}`;
}

async function runScan() {
  if (scanState.running) {
    return;
  }

  scanState = {
    running: true,
    startedAt: Date.now(),
    endedAt: null,
    processedChats: 0,
    processedMedia: 0,
    error: null,
    stopRequested: false,
    stopped: false
  };

  try {
    const dialogs = await telegram.listDialogs();
    const tmdbApiKey = getTmdbApiKey();

    for (const dialog of dialogs) {
      if (scanState.stopRequested) {
        scanState.stopped = true;
        break;
      }

      db.upsertChat({
        chat_id: dialog.chatId,
        title: dialog.title,
        type: dialog.type,
        username: dialog.username,
        last_scanned_at: Date.now()
      });

      scanState.processedChats += 1;

      for await (const media of telegram.iterChatMedia(dialog.entity, dialog.chatId, config.maxScanMessagesPerChat)) {
        if (scanState.stopRequested) {
          scanState.stopped = true;
          break;
        }

        db.upsertMedia(media);
        scanState.processedMedia += 1;

        if (tmdbApiKey) {
          const saved = db.getMediaByChatAndMessage(media.chat_id, media.message_id);
          if (saved && !saved.tmdb_id) {
            try {
              const enriched = await enrichFromFilename(saved.file_name, tmdbApiKey, {
                chatTitle: dialog.title
              });
              if (enriched) {
                db.updateTmdb(saved.id, enriched);
              }
            } catch {
              // TMDB failures should never break core scanning.
            }
          }
        }
      }

      if (scanState.stopRequested) {
        scanState.stopped = true;
        break;
      }
    }
  } catch (error) {
    scanState.error = String(error?.message || error);
  } finally {
    scanState.running = false;
    scanState.endedAt = Date.now();
  }
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    auth: telegram.authStatus(),
    db: db.getScanStats(),
    scanState
  });
});

app.post("/api/login", async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body || {});

    if (body.action === "start") {
      const result = await telegram.loginStart({
        apiId: body.apiId,
        apiHash: body.apiHash,
        phoneNumber: body.phoneNumber
      });
      res.json(result);
      return;
    }

    if (body.action === "verify") {
      const result = await telegram.loginVerifyCode({ phoneCode: body.phoneCode });
      res.json(result);
      return;
    }

    if (body.action === "password") {
      const result = await telegram.loginVerifyPassword({ password: body.password });
      res.json(result);
      return;
    }

    res.status(400).json({ error: "Unknown login action" });
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/status", (_req, res) => {
  res.json(telegram.authStatus());
});

app.post("/api/logout", async (_req, res, next) => {
  try {
    await telegram.logout();
    res.json({ ok: true, auth: telegram.authStatus() });
  } catch (error) {
    next(error);
  }
});

app.post("/api/scan", async (_req, res) => {
  if (scanState.running) {
    res.status(409).json({ error: "Scan already running", scanState });
    return;
  }
  runScan();
  res.status(202).json({ accepted: true, scanState });
});

app.post("/api/scan/stop", (_req, res) => {
  if (!scanState.running) {
    res.status(409).json({ error: "No active scan", scanState });
    return;
  }
  scanState.stopRequested = true;
  res.status(202).json({ accepted: true, scanState });
});

app.get("/api/scan/status", (_req, res) => {
  res.json(scanState);
});

app.get("/api/chats", (req, res) => {
  const page = Number(req.query.page || 1);
  const pageSize = Math.min(Number(req.query.pageSize || 100), 200);
  const q = String(req.query.q || "");
  res.json(db.listChats({ q, page, pageSize }));
});

app.get("/api/media", (req, res) => {
  const page = Number(req.query.page || 1);
  const pageSize = Math.min(Number(req.query.pageSize || 60), 200);
  const q = String(req.query.q || "");
  const chatId = String(req.query.chatId || "");
  const videosOnly = String(req.query.videosOnly || "false") === "true";
  const watchlistOnly = String(req.query.watchlistOnly || "false") === "true";
  res.json(db.listMedia({ q, chatId, page, pageSize, videosOnly, watchlistOnly }));
});

app.get("/api/media/:id", (req, res) => {
  const row = db.getMediaById(Number(req.params.id));
  if (!row) {
    res.status(404).json({ error: "Media not found" });
    return;
  }
  res.json(row);
});

app.post("/api/media/:id/technical", (req, res, next) => {
  try {
    const mediaId = Number(req.params.id);
    const body = technicalSchema.parse(req.body || {});
    const existing = db.getMediaById(mediaId);
    if (!existing) {
      res.status(404).json({ error: "Media not found" });
      return;
    }
    db.updateMediaTechnicalMetadata(mediaId, body);
    res.json({ ok: true, media: db.getMediaById(mediaId) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/media/:id/enrich", async (req, res, next) => {
  try {
    const mediaId = Number(req.params.id);
    const existing = db.getMediaById(mediaId);
    if (!existing) {
      res.status(404).json({ error: "Media not found" });
      return;
    }

    const tmdbApiKey = getTmdbApiKey();
    if (!tmdbApiKey) {
      res.json({ ok: false, media: existing, enriched: false, reason: "tmdb_not_configured" });
      return;
    }

    try {
      const enriched = await enrichFromFilename(existing.file_name, tmdbApiKey, {
        chatTitle: existing.chat_title
      });
      if (enriched) {
        db.updateTmdb(mediaId, enriched);
      }
      res.json({ ok: true, media: db.getMediaById(mediaId), enriched: Boolean(enriched) });
    } catch (tmdbError) {
      res.json({
        ok: false,
        media: existing,
        enriched: false,
        reason: "tmdb_lookup_failed",
        detail: String(tmdbError?.message || tmdbError)
      });
    }
  } catch (error) {
    next(error);
  }
});

app.get("/api/search", (req, res) => {
  const q = String(req.query.q || "");
  const page = Number(req.query.page || 1);
  const pageSize = Math.min(Number(req.query.pageSize || 60), 200);
  res.json(db.listMedia({ q, page, pageSize }));
});

app.get("/api/stream/:chatId/:messageId", streamMedia);
app.get("/api/transcode/:chatId/:messageId", transcodeMedia);

app.post("/api/watchlist", (req, res, next) => {
  try {
    const body = watchlistSchema.parse(req.body || {});
    db.setWatchlist(body.mediaId, body.enabled);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get("/api/watchlist", (req, res) => {
  const page = Number(req.query.page || 1);
  const pageSize = Math.min(Number(req.query.pageSize || 60), 200);
  res.json(db.listWatchlist({ page, pageSize }));
});

app.post("/api/playback", (req, res, next) => {
  try {
    const body = playbackSchema.parse(req.body || {});
    db.savePlayback(body);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get("/api/playback/:mediaId", (req, res) => {
  const row = db.getPlayback(Number(req.params.mediaId));
  res.json(row || { media_id: Number(req.params.mediaId), position_seconds: 0, duration_seconds: null });
});

app.post("/api/settings/tmdb", (req, res, next) => {
  try {
    const body = tmdbSchema.parse(req.body || {});
    const encrypted = encryptString(body.apiKey, config.sumancndSecret);
    db.saveSetting({ key: "tmdb_api_key", value: encrypted, encrypted: 1 });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get("/api/settings", (_req, res) => {
  const tmdb = db.getSetting("tmdb_api_key");
  const info = db.getInformationStats();
  res.json({
    tmdbConfigured: Boolean(tmdb),
    tmdbMaskedKey: getTmdbMaskedKey(),
    scanState,
    auth: telegram.authStatus(),
    info
  });
});

app.get("/", (_req, res) => {
  res.json({
    service: "SumanCND Backend",
    status: "ok",
    basePath: config.appBasePath,
    frontend: config.appBasePath,
    health: `${config.apiBasePath}/health`,
    authStatus: `${config.apiBasePath}/auth/status`
  });
});

app.use((error, _req, res, _next) => {
  const message = error?.issues ? error.issues : error?.message || "Unexpected server error";
  res.status(400).json({ error: message });
});

async function startServer() {
  await telegram.restoreSessionFromDisk();
  app.listen(config.port, () => {
    console.log(`SumanCND backend listening on http://localhost:${config.port}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start backend:", error);
  process.exit(1);
});
