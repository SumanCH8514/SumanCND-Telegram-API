const mime = require("mime-types");
const { spawn } = require("node:child_process");
const { config } = require("./config");
const db = require("./database");
const telegram = require("./telegram");

function parseRange(rangeHeader, totalSize) {
  if (!rangeHeader || !rangeHeader.startsWith("bytes=")) {
    return null;
  }

  const value = rangeHeader.replace("bytes=", "").trim();
  if (value.includes(",")) {
    return null;
  }
  const [startRaw, endRaw] = value.split("-");
  let start;
  let end;

  if (startRaw === "" && endRaw !== "") {
    const suffixLength = Number(endRaw);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      return null;
    }
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    start = startRaw === "" ? 0 : Number(startRaw);
    end = endRaw === "" ? totalSize - 1 : Number(endRaw);
  }

  if (Number.isFinite(end) && end >= totalSize) {
    end = totalSize - 1;
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || end < start) {
    return null;
  }

  return { start, end };
}

function isFileReferenceError(error) {
  const msg = String(error?.errorMessage || error?.message || "");
  return msg.includes("FILE_REFERENCE_");
}

function safeDownloadName(value = "") {
  const fallback = "media-file";
  const cleaned = String(value || fallback)
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
}

function summarizeError(error, detail) {
  const text = String(detail || error || "").trim();
  if (!text) {
    return "Unknown transcoding error";
  }
  return text.slice(0, 4000);
}

async function streamMedia(req, res, next) {
  try {
    const chatId = String(req.params.chatId);
    const messageId = Number(req.params.messageId);

    let row = db.getMediaByChatAndMessage(chatId, messageId);
    if (!row) {
      res.status(404).json({ error: "Media not found. Run a scan first." });
      return;
    }

    let firstChunkResult = null;
    let iterator = null;
    let totalSize = 0;
    let start = 0;
    let end = 0;
    let hasRange = false;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      totalSize = Number(row.size_bytes || 0);
      if (!totalSize) {
        res.status(400).json({ error: "Unknown file size. Re-scan media." });
        return;
      }

      const range = parseRange(req.headers.range, totalSize);
      start = range ? range.start : 0;
      end = range ? range.end : totalSize - 1;
      hasRange = Boolean(range);
      iterator = telegram.streamDocument(row, start, end, config.streamChunkSize);

      try {
        firstChunkResult = await iterator.next();
        break;
      } catch (error) {
        if (attempt === 0 && isFileReferenceError(error)) {
          const refreshed = await telegram.refreshDocumentReference(chatId, messageId, {
            username: row.chat_username,
            title: row.chat_title
          });
          if (refreshed) {
            db.upsertMedia(refreshed);
            row = db.getMediaByChatAndMessage(chatId, messageId);
            if (row) {
              continue;
            }
          }
        }
        throw error;
      }
    }

    const chunkLength = end - start + 1;

    const extType = row.extension ? mime.lookup(row.extension) : false;
    const contentType = extType || row.mime_type || "application/octet-stream";
    const downloadRequested = String(req.query.download || "").toLowerCase() === "1";

    res.status(hasRange ? 206 : 200);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", String(chunkLength));
    res.setHeader("Cache-Control", "private, max-age=60");
    if (downloadRequested) {
      const fileName = safeDownloadName(row.file_name || `telegram-${row.message_id || "file"}`);
      res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    }

    if (hasRange) {
      res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
    }

    if (firstChunkResult && !firstChunkResult.done) {
      const ok = res.write(firstChunkResult.value);
      if (!ok) {
        await new Promise((resolve) => res.once("drain", resolve));
      }
    }

    for await (const chunk of iterator) {
      const ok = res.write(chunk);
      if (!ok) {
        await new Promise((resolve) => res.once("drain", resolve));
      }
    }

    res.end();
  } catch (error) {
    next(error);
  }
}

function transcodeInputUrl(chatId, messageId) {
  const c = encodeURIComponent(String(chatId));
  const m = encodeURIComponent(String(messageId));
  return `http://127.0.0.1:${config.port}${config.apiBasePath}/stream/${c}/${m}`;
}

function runProbeFfmpeg(inputUrl) {
  return new Promise((resolve) => {
    const args = [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      inputUrl,
      "-t",
      "3",
      "-map",
      "0:v:0",
      "-map",
      "0:a:0?",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "28",
      "-c:a",
      "aac",
      "-f",
      "null",
      "-"
    ];

    const ffmpeg = spawn(config.ffmpegBinary, args, {
      stdio: ["ignore", "ignore", "pipe"]
    });

    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (!ffmpeg.killed) {
        ffmpeg.kill("SIGKILL");
      }
    }, 20_000);

    ffmpeg.stderr.on("data", (buf) => {
      stderr += buf.toString("utf8");
      if (stderr.length > 4000) {
        stderr = stderr.slice(-4000);
      }
    });

    ffmpeg.on("error", (error) => {
      clearTimeout(timer);
      resolve({ ok: false, error: "Failed to start ffmpeg", detail: String(error?.message || error) });
    });

    ffmpeg.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        resolve({ ok: false, error: "Transcode probe timed out", detail: stderr || "No ffmpeg output captured." });
        return;
      }
      if (code === 0) {
        resolve({ ok: true });
        return;
      }
      resolve({
        ok: false,
        error: "Transcoding failed",
        detail: stderr || `ffmpeg exited with code ${code}`
      });
    });
  });
}

async function transcodeMedia(req, res, next) {
  try {
    const chatId = String(req.params.chatId);
    const messageId = Number(req.params.messageId);
    const row = db.getMediaByChatAndMessage(chatId, messageId);
    if (!row) {
      res.status(404).json({ error: "Media not found. Run a scan first." });
      return;
    }
    const mediaId = Number(row.id);

    const inputUrl = transcodeInputUrl(chatId, messageId);
    const probe = String(req.query.probe || "").toLowerCase() === "1";
    if (probe) {
      const result = await runProbeFfmpeg(inputUrl);
      if (result.ok) {
        db.clearTranscodeFailure(mediaId);
        res.json({ ok: true });
      } else {
        db.recordTranscodeFailure(mediaId, summarizeError(result.error, result.detail));
        res.status(500).json(result);
      }
      return;
    }

    const args = [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      inputUrl,
      "-map",
      "0:v:0",
      "-map",
      "0:a:0?",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
      "-vf",
      "scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "frag_keyframe+empty_moov+default_base_moof",
      "-f",
      "mp4",
      "pipe:1"
    ];

    const ffmpeg = spawn(config.ffmpegBinary, args, {
      stdio: ["ignore", "pipe", "pipe"]
    });

    let ffmpegError = "";
    let wroteAnyOutput = false;
    let responseClosed = false;
    ffmpeg.stderr.on("data", (buf) => {
      ffmpegError += buf.toString("utf8");
      if (ffmpegError.length > 2000) {
        ffmpegError = ffmpegError.slice(-2000);
      }
    });

    ffmpeg.on("error", (error) => {
      db.recordTranscodeFailure(mediaId, summarizeError("Failed to start ffmpeg", error?.message));
      if (!res.headersSent) {
        res.status(500).json({
          error: "Failed to start ffmpeg. Install ffmpeg and set FFMPEG_BIN if needed.",
          detail: String(error?.message || error)
        });
      }
    });

    ffmpeg.stdout.on("error", (error) => {
      if (!res.headersSent) {
        res.status(500).json({ error: String(error?.message || error) });
      }
    });

    function writeHeadersOnce() {
      if (res.headersSent) {
        return;
      }
      res.status(200);
      res.setHeader("Content-Type", "video/mp4");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Transfer-Encoding", "chunked");
    }

    ffmpeg.stdout.on("data", (chunk) => {
      if (responseClosed) {
        return;
      }
      wroteAnyOutput = true;
      writeHeadersOnce();
      const ok = res.write(chunk);
      if (!ok) {
        ffmpeg.stdout.pause();
        res.once("drain", () => ffmpeg.stdout.resume());
      }
    });

    ffmpeg.stdout.on("end", () => {
      if (!responseClosed && res.headersSent) {
        res.end();
      }
    });

    const closeHandler = () => {
      responseClosed = true;
      if (!ffmpeg.killed) {
        ffmpeg.kill("SIGKILL");
      }
    };
    req.on("close", closeHandler);
    res.on("close", closeHandler);

    ffmpeg.on("close", (code) => {
      req.off("close", closeHandler);
      res.off("close", closeHandler);
      if (responseClosed) {
        return;
      }

      if (code !== 0) {
        db.recordTranscodeFailure(mediaId, summarizeError("Transcoding failed", ffmpegError || `ffmpeg exited with code ${code}`));
        if (!res.headersSent) {
          res.status(500).json({
            error: "Transcoding failed",
            detail: ffmpegError || `ffmpeg exited with code ${code}`
          });
        } else {
          res.end();
        }
        return;
      }

      if (!wroteAnyOutput && !res.headersSent) {
        db.recordTranscodeFailure(mediaId, summarizeError("Transcoding produced no output", ffmpegError));
        res.status(500).json({
          error: "Transcoding produced no output",
          detail: ffmpegError || "ffmpeg exited without media output"
        });
        return;
      }

      db.clearTranscodeFailure(mediaId);
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  streamMedia,
  transcodeMedia
};
