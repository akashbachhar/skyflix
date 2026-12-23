/**
 * Minimal single-user password gate. It is OFF for now: the site is open.
 * To turn it on, set SKYFLIX_AUTH=on (next to SKYFLIX_PASSWORD) and restart.
 */
export const SESSION_COOKIE = "skyflix_session";

export const authEnabled = () => process.env.SKYFLIX_AUTH === "on" && !!process.env.SKYFLIX_PASSWORD;

export async function sessionToken(): Promise<string> {
  const data = new TextEncoder().encode(
    `skyflix:${process.env.SKYFLIX_PASSWORD ?? ""}:${process.env.SKYFLIX_SECRET ?? "skyflix"}`,
  );
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
