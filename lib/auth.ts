// Single-user password gate. The cookie holds an HMAC of a fixed message, so it can't be forged
// without APP_SECRET. Uses Web Crypto so it also runs in middleware (edge runtime).
export const COOKIE = "md_auth";

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const token = (secret: string) => hmac(secret, "matchday-v1");

export async function valid(cookie: string | undefined, secret: string | undefined): Promise<boolean> {
  if (!cookie || !secret) return false;
  const t = await token(secret);
  if (t.length !== cookie.length) return false;
  let diff = 0;
  for (let i = 0; i < t.length; i++) diff |= t.charCodeAt(i) ^ cookie.charCodeAt(i);
  return diff === 0;
}
