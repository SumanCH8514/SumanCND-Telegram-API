const path = require("node:path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

function normalizeBasePath(value) {
  const raw = String(value || "/").trim();
  if (!raw || raw === "/") {
    return "/";
  }
  const withLeading = raw.startsWith("/") ? raw : `/${raw}`;
  const noTrailing = withLeading.replace(/\/+$/, "");
  return noTrailing || "/";
}

const appBasePath = normalizeBasePath(process.env.APP_BASE_PATH || "/SumanCND");

const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: (process.env.NODE_ENV || "development") === "production",
  sumancndSecret: process.env.SUMANCND_SECRET || process.env.TELEFIN_SECRET || "sumancnd-dev-secret-change-me",
  appBasePath,
  apiBasePath: appBasePath === "/" ? "/api" : `${appBasePath}/api`,
  dbPath: path.resolve(process.cwd(), process.env.DB_PATH || "./storage/sumancnd.sqlite"),
  sessionPath: path.resolve(process.cwd(), process.env.SESSION_PATH || "./storage/telegram-session.enc"),
  maxScanMessagesPerChat: Number(process.env.MAX_SCAN_MESSAGES_PER_CHAT || 1500),
  streamChunkSize: Number(process.env.STREAM_CHUNK_SIZE || 262144),
  ffmpegBinary: process.env.FFMPEG_BIN || "ffmpeg"
};

module.exports = { config };
