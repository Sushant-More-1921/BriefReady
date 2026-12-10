import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const TOKEN_BYTES = 32;
const TOKEN_REGEX = /^[A-Za-z0-9_-]{24,128}$/;

function getShareEncryptionKey(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  const baseSecret =
    configured && configured !== "replace-with-a-long-random-secret-string"
      ? configured
      : process.env.DATABASE_URL?.trim() || "briefready-local-dev-share-secret";

  return createHash("sha256")
    .update(`briefready-share-token:${baseSecret}`, "utf8")
    .digest();
}

export function generateRawShareToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function isValidShareTokenFormat(token: string | undefined | null): boolean {
  return typeof token === "string" && TOKEN_REGEX.test(token.trim());
}

export function hashShareToken(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim(), "utf8").digest("hex");
}

export function encryptShareToken(rawToken: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getShareEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(rawToken, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${authTag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptShareToken(payload: string): string | null {
  try {
    const parts = payload.split(".");
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    if (!ivB64 || !tagB64 || !dataB64) return null;

    const iv = Buffer.from(ivB64, "base64url");
    const authTag = Buffer.from(tagB64, "base64url");
    const encrypted = Buffer.from(dataB64, "base64url");

    const decipher = createDecipheriv(
      "aes-256-gcm",
      getShareEncryptionKey(),
      iv
    );
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}
