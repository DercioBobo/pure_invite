// Server-only: personal invite links.
//
// token = base62(HMAC-SHA256(secret, "<invite id>:<version>"))[first 128 bits]
// The database stores only SHA-256(token), so a leaked database cannot be used to
// answer for guests, yet the server can always re-derive the same link for the host.
import { createHash, createHmac } from "node:crypto";

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** 16 bytes → 22 base62 characters (no padding, URL-safe). */
function base62(bytes: Uint8Array): string {
  const ZERO = BigInt(0);
  const EIGHT = BigInt(8);
  const BASE = BigInt(62);
  let n = ZERO;
  for (const b of bytes) n = (n << EIGHT) | BigInt(b);
  let out = "";
  while (n > ZERO) {
    out = ALPHABET[Number(n % BASE)] + out;
    n /= BASE;
  }
  return out.padStart(22, "0");
}

export function deriveToken(secret: string, inviteId: string, version: number): string {
  if (!secret || secret.length < 32) throw new Error("INVITE_TOKEN_SECRET is missing or too short");
  const mac = createHmac("sha256", secret).update(`${inviteId}:${version}`).digest();
  return base62(mac.subarray(0, 16));
}

/** What the database stores (and what invite_by_token compares against), as Postgres bytea hex. */
export function tokenHashHex(token: string): string {
  return `\\x${createHash("sha256").update(token, "utf8").digest("hex")}`;
}

export function inviteSecret(): string {
  const s = process.env.INVITE_TOKEN_SECRET;
  if (!s) throw new Error("INVITE_TOKEN_SECRET is not set");
  return s;
}
