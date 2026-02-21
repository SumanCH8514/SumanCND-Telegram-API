const fs = require("node:fs");
const path = require("node:path");
const { TelegramClient, Api, utils } = require("telegram");
const { StringSession } = require("telegram/sessions");
const { computeCheck } = require("telegram/Password");
const { config } = require("./config");
const { writeEncryptedJson, readEncryptedJson } = require("./security");

const ALLOWED_EXT = new Set(["mkv", "mp4", "webm", "avi", "mp3"]);
const TG_MIN_CHUNK = 4096;
const TG_MAX_CHUNK = 512 * 1024;

let active = null;
let pending = null;

function now() {
  return Date.now();
}

function toSafeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function buildClient({ apiId, apiHash, session = "" }) {
  return new TelegramClient(new StringSession(session), Number(apiId), apiHash, {
    connectionRetries: 5,
    autoReconnect: true,
    useWSS: true,
    floodSleepThreshold: 120
  });
}

async function restoreSessionFromDisk() {
  if (!fs.existsSync(config.sessionPath)) {
    return false;
  }

  try {
    const payload = readEncryptedJson(config.sessionPath, config.sumancndSecret);
    if (!payload?.apiId || !payload?.apiHash || !payload?.stringSession) {
      return false;
    }

    const client = buildClient({ apiId: payload.apiId, apiHash: payload.apiHash, session: payload.stringSession });
    await client.connect();
    await client.getMe();

    active = {
      client,
      apiId: payload.apiId,
      apiHash: payload.apiHash,
      phoneNumber: payload.phoneNumber || null,
      createdAt: payload.createdAt || now()
    };

    return true;
  } catch (error) {
    return false;
  }
}

function persistActiveSession() {
  if (!active?.client) {
    return;
  }
  const stringSession = active.client.session.save();
  writeEncryptedJson(
    config.sessionPath,
    {
      apiId: active.apiId,
      apiHash: active.apiHash,
      phoneNumber: active.phoneNumber,
      stringSession,
      createdAt: now()
    },
    config.sumancndSecret
  );
}

async function closeClient(client) {
  if (!client) {
    return;
  }
  try {
    await client.disconnect();
  } catch {
    // Best-effort cleanup.
  }
}

async function loginStart({ apiId, apiHash, phoneNumber }) {
  if (!apiId || !apiHash || !phoneNumber) {
    throw new Error("apiId, apiHash and phoneNumber are required");
  }

  if (pending?.client) {
    await closeClient(pending.client);
    pending = null;
  }

  const client = buildClient({ apiId, apiHash, session: "" });
  await client.connect();

  const sentCode = await client.invoke(
    new Api.auth.SendCode({
      phoneNumber,
      apiId: Number(apiId),
      apiHash,
      settings: new Api.CodeSettings({})
    })
  );

  pending = {
    client,
    apiId: Number(apiId),
    apiHash,
    phoneNumber,
    phoneCodeHash: sentCode.phoneCodeHash,
    startedAt: now()
  };

  return {
    status: "code_sent",
    phoneCodeHash: sentCode.phoneCodeHash,
    sentType: sentCode.type?.className || "unknown"
  };
}

function maybeSessionPasswordError(error) {
  const msg = String(error?.errorMessage || error?.message || "");
  return msg.includes("SESSION_PASSWORD_NEEDED");
}

async function finalizePendingAuth() {
  if (!pending) {
    throw new Error("No pending auth session");
  }

  const me = await pending.client.getMe();
  active = {
    client: pending.client,
    apiId: pending.apiId,
    apiHash: pending.apiHash,
    phoneNumber: pending.phoneNumber,
    createdAt: now()
  };
  pending = null;
  persistActiveSession();

  return {
    id: String(me?.id || ""),
    username: me?.username || null,
    firstName: me?.firstName || null,
    lastName: me?.lastName || null,
    phone: me?.phone || null
  };
}

async function loginVerifyCode({ phoneCode }) {
  if (!pending) {
    throw new Error("No pending auth flow. Start login first.");
  }
  if (!phoneCode) {
    throw new Error("phoneCode is required");
  }

  try {
    await pending.client.invoke(
      new Api.auth.SignIn({
        phoneNumber: pending.phoneNumber,
        phoneCodeHash: pending.phoneCodeHash,
        phoneCode
      })
    );
    const user = await finalizePendingAuth();
    return { status: "authenticated", user };
  } catch (error) {
    if (maybeSessionPasswordError(error)) {
      return { status: "password_required" };
    }
    throw error;
  }
}

async function loginVerifyPassword({ password }) {
  if (!pending) {
    throw new Error("No pending auth flow. Start login first.");
  }
  if (!password) {
    throw new Error("password is required");
  }

  const passwordConfig = await pending.client.invoke(new Api.account.GetPassword());
  const passwordSrpCheck = await computeCheck(passwordConfig, password);
  await pending.client.invoke(new Api.auth.CheckPassword({ password: passwordSrpCheck }));
  const user = await finalizePendingAuth();
  return { status: "authenticated", user };
}

function authStatus() {
  if (active?.client) {
    return { authenticated: true, phoneNumber: active.phoneNumber };
  }
  if (pending?.client) {
    return { authenticated: false, pending: true, phoneNumber: pending.phoneNumber };
  }
  return { authenticated: false, pending: false };
}

async function getClient() {
  if (!active?.client) {
    throw new Error("Telegram client is not authenticated");
  }
  return active.client;
}

function getDialogTitle(dialog) {
  const entity = dialog.entity;
  if (dialog.title) {
    return dialog.title;
  }
  if (!entity) {
    return "Unknown";
  }
  if (entity.username) {
    return entity.username;
  }
  const firstName = entity.firstName || "";
  const lastName = entity.lastName || "";
  const full = `${firstName} ${lastName}`.trim();
  return full || "Unknown";
}

function parseMediaFromMessage({ chatId, message }) {
  const doc = message?.media?.document;
  if (!doc) {
    return null;
  }

  let fileName = null;
  let duration = null;
  let width = null;
  let height = null;

  for (const attr of doc.attributes || []) {
    const cn = attr.className;
    if (cn === "DocumentAttributeFilename") {
      fileName = attr.fileName;
    }
    if (cn === "DocumentAttributeVideo") {
      duration = toSafeNumber(attr.duration);
      width = toSafeNumber(attr.w);
      height = toSafeNumber(attr.h);
    }
    if (cn === "DocumentAttributeAudio" && duration == null) {
      duration = toSafeNumber(attr.duration);
    }
  }

  if (!fileName) {
    const fallbackExt = (doc.mimeType || "application/octet-stream").split("/")[1] || "bin";
    fileName = `telegram-${message.id}.${fallbackExt}`;
  }

  const ext = path.extname(fileName).replace(".", "").toLowerCase();
  const mimeType = doc.mimeType || "application/octet-stream";
  const isAllowed = ALLOWED_EXT.has(ext) || mimeType.startsWith("video/") || mimeType.startsWith("audio/");
  if (!isAllowed) {
    return null;
  }

  return {
    chat_id: String(chatId),
    message_id: Number(message.id),
    file_name: fileName,
    extension: ext || null,
    mime_type: mimeType,
    size_bytes: toSafeNumber(doc.size),
    duration_seconds: duration,
    width,
    height,
    doc_id: String(doc.id),
    doc_access_hash: String(doc.accessHash),
    file_reference: Buffer.from(doc.fileReference || Buffer.alloc(0)).toString("base64"),
    dc_id: Number(doc.dcId),
    added_at: toSafeNumber(message.date?.getTime?.()) || now(),
    tmdb_type: null,
    tmdb_id: null,
    tmdb_title: null,
    tmdb_overview: null,
    tmdb_rating: null,
    tmdb_poster: null,
    tmdb_backdrop: null,
    tmdb_extra_json: null
  };
}

async function listDialogs() {
  const client = await getClient();
  const dialogs = await client.getDialogs({});
  return dialogs.map((dialog) => {
    const entity = dialog.entity;
    const chatId = String(utils.getPeerId(entity));
    return {
      chatId,
      title: getDialogTitle(dialog),
      type: entity?.className || "Unknown",
      username: entity?.username || null,
      entity
    };
  });
}

async function* iterChatMedia(entity, chatId, limit) {
  const client = await getClient();
  const filter = new Api.InputMessagesFilterDocument({});

  let count = 0;
  for await (const message of client.iterMessages(entity, { limit, filter })) {
    const parsed = parseMediaFromMessage({ chatId, message });
    if (parsed) {
      yield parsed;
    }
    count += 1;
    if (count >= limit) {
      break;
    }
  }
}

async function* streamDocument(row, rangeStart, rangeEnd, chunkSize) {
  const client = await getClient();
  const location = new Api.InputDocumentFileLocation({
    id: BigInt(row.doc_id),
    accessHash: BigInt(row.doc_access_hash),
    fileReference: Buffer.from(row.file_reference, "base64"),
    thumbSize: ""
  });

  const preferredDcId = Number(row.dc_id) || undefined;
  const requestSize = Math.max(
    TG_MIN_CHUNK,
    Math.min(TG_MAX_CHUNK, Math.floor((Number(chunkSize) || 256 * 1024) / TG_MIN_CHUNK) * TG_MIN_CHUNK)
  );

  function resolveMigrateDc(error) {
    if (Number.isFinite(Number(error?.newDc))) {
      return Number(error.newDc);
    }
    const text = String(error?.errorMessage || error?.message || "");
    const m = text.match(/DC\\s+(\\d+)/i) || text.match(/FILE_MIGRATE_(\\d+)/i);
    return m ? Number(m[1]) : null;
  }

  async function requestChunk(requestOffset, dcIdHint) {
    const request = new Api.upload.GetFile({
      location,
      offset: requestOffset,
      limit: requestSize,
      cdnSupported: true
    });

    try {
      return await client.invoke(request, dcIdHint);
    } catch (error) {
      const migrateDc = resolveMigrateDc(error);
      if (!migrateDc) {
        throw error;
      }
      return client.invoke(request, migrateDc);
    }
  }

  let current = rangeStart;
  while (current <= rangeEnd) {
    const alignedOffset = Math.floor(current / requestSize) * requestSize;
    const inChunkOffset = current - alignedOffset;

    const file = await requestChunk(alignedOffset, preferredDcId);
    const bytes = Buffer.from(file.bytes || Buffer.alloc(0));
    if (bytes.length === 0 || inChunkOffset >= bytes.length) {
      break;
    }

    const maxFromThisChunk = bytes.length - inChunkOffset;
    const remaining = rangeEnd - current + 1;
    const take = Math.min(maxFromThisChunk, remaining);
    if (take <= 0) {
      break;
    }

    yield bytes.subarray(inChunkOffset, inChunkOffset + take);
    current += take;
  }
}

async function resolveEntityByChatId(chatId, hints = {}) {
  const client = await getClient();
  const raw = String(chatId || "").trim();
  const candidates = Array.from(new Set(
    [raw, hints.username, hints.title]
      .map((v) => String(v || "").trim())
      .filter(Boolean)
  ));

  for (const candidate of candidates) {
    try {
      return await client.getEntity(candidate);
    } catch {
      // Try next candidate.
    }
  }

  const dialogs = await client.getDialogs({});
  for (const dialog of dialogs) {
    const entity = dialog?.entity;
    if (!entity) {
      continue;
    }
    const dialogChatId = String(utils.getPeerId(entity));
    const username = String(entity?.username || "").trim();
    const title = String(dialog?.title || "").trim();
    if (dialogChatId === raw || (username && candidates.includes(username)) || (title && candidates.includes(title))) {
      return entity;
    }
  }

  throw new Error(`Unable to resolve Telegram entity for chat_id=${raw}`);
}

async function refreshDocumentReference(chatId, messageId, hints = {}) {
  const client = await getClient();
  const entity = await resolveEntityByChatId(chatId, hints);
  const messages = await client.getMessages(entity, { ids: [Number(messageId)] });
  const message = Array.isArray(messages) ? messages[0] : messages;
  if (!message) {
    return null;
  }
  return parseMediaFromMessage({ chatId: String(chatId), message });
}

async function logout() {
  const activeClient = active?.client || null;
  const pendingClient = pending?.client || null;
  active = null;
  pending = null;

  if (activeClient) {
    try {
      await activeClient.invoke(new Api.auth.LogOut());
    } catch {
      // Ignore logout RPC failures and continue local cleanup.
    }
  }

  await closeClient(activeClient);
  if (pendingClient && pendingClient !== activeClient) {
    await closeClient(pendingClient);
  }

  if (fs.existsSync(config.sessionPath)) {
    try {
      fs.rmSync(config.sessionPath, { force: true });
    } catch {
      // Ignore filesystem cleanup errors.
    }
  }
}

module.exports = {
  restoreSessionFromDisk,
  loginStart,
  loginVerifyCode,
  loginVerifyPassword,
  logout,
  authStatus,
  getClient,
  listDialogs,
  iterChatMedia,
  streamDocument,
  refreshDocumentReference
};
