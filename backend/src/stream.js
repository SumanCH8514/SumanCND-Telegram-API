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
          const refreshed = await telegram.refreshDocumentReference(chatId, messageId);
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

    res.status(hasRange ? 206 : 200);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", String(chunkLength));
    res.setHeader("Cache-Control", "private, max-age=60");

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
  return `http://127.0.0.1:${config.port}/api/stream/${c}/${m}`;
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

    const inputUrl = transcodeInputUrl(chatId, messageId);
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
        res.status(500).json({
          error: "Transcoding produced no output",
          detail: ffmpegError || "ffmpeg exited without media output"
        });
      }
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  streamMedia,
  transcodeMedia
};
