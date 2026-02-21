const crypto = require("node:crypto");
const fs = require("node:fs");

function deriveKey(secret) {
  return crypto.scryptSync(secret, "sumancnd-salt-v1", 32);
}

function deriveLegacyKey(secret) {
  return crypto.scryptSync(secret, "telefin-salt-v1", 32);
}

function encryptString(plainText, secret) {
  const iv = crypto.randomBytes(12);
  const key = deriveKey(secret);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64")
  });
}

function decryptString(payload, secret) {
  const parsed = JSON.parse(payload);
  const iv = Buffer.from(parsed.iv, "base64");
  const tag = Buffer.from(parsed.tag, "base64");
  const data = Buffer.from(parsed.data, "base64");
  const keys = [deriveKey(secret), deriveLegacyKey(secret)];

  for (const key of keys) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
      return decrypted.toString("utf8");
    } catch {
      // Try next key derivation for backward compatibility.
    }
  }

  throw new Error("Unable to decrypt payload");
}

function writeEncryptedJson(filePath, value, secret) {
  const payload = encryptString(JSON.stringify(value), secret);
  fs.writeFileSync(filePath, payload, "utf8");
}

function readEncryptedJson(filePath, secret) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const raw = fs.readFileSync(filePath, "utf8");
  const decrypted = decryptString(raw, secret);
  return JSON.parse(decrypted);
}

module.exports = {
  encryptString,
  decryptString,
  writeEncryptedJson,
  readEncryptedJson
};
