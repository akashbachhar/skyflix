import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Service-account auth for the Drive API (server only).
 *
 * The key is read from, in order:
 *   1. GOOGLE_SERVICE_ACCOUNT_JSON: the JSON itself, or the JSON base64-encoded (use this on Vercel)
 *   2. GOOGLE_SERVICE_ACCOUNT_FILE: path to the JSON file (default: ./service-account.json, for local dev)
 *
 * Never log the key or include it in error messages.
 */

const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

type ServiceAccount = { client_email: string; private_key: string };

let keyPromise: Promise<ServiceAccount> | null = null;
let token: { value: string; expiresAt: number } | null = null;
let tokenPromise: Promise<string> | null = null;

function parseKey(text: string, source: string): ServiceAccount {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // JSON.parse messages quote the input, so don't pass them on
    throw new Error(`Service account key from ${source} is not valid JSON.`);
  }
  const sa = data as Partial<ServiceAccount>;
  if (typeof sa.client_email !== "string" || typeof sa.private_key !== "string") {
    throw new Error(`Service account key from ${source} is missing client_email or private_key.`);
  }
  return { client_email: sa.client_email, private_key: sa.private_key };
}

async function loadKey(): Promise<ServiceAccount> {
  const inline = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (inline) {
    const text = inline.startsWith("{") ? inline : Buffer.from(inline, "base64").toString("utf8");
    return parseKey(text, "GOOGLE_SERVICE_ACCOUNT_JSON");
  }
  const file = process.env.GOOGLE_SERVICE_ACCOUNT_FILE || "service-account.json";
  let text: string;
  try {
    text = await readFile(path.resolve(/* turbopackIgnore: true */ process.cwd(), file), "utf8");
  } catch {
    throw new Error(
      "No Google service account key found. Set GOOGLE_SERVICE_ACCOUNT_JSON, or put service-account.json in the project folder.",
    );
  }
  return parseKey(text, file);
}

function getKey() {
  keyPromise ??= loadKey().catch((e) => {
    keyPromise = null;
    throw e;
  });
  return keyPromise;
}

const b64url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

async function fetchToken(): Promise<string> {
  const sa = await getKey();
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(sa.private_key, "base64url");

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !body.access_token) {
    throw new Error(`Google sign-in failed: ${body.error ?? res.status} ${body.error_description ?? ""}`.trim());
  }
  token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return token.value;
}

/** A cached drive.readonly access token, refreshed 5 minutes before it expires. */
export async function getAccessToken(): Promise<string> {
  if (token && Date.now() < token.expiresAt - 5 * 60_000) return token.value;
  tokenPromise ??= fetchToken().finally(() => {
    tokenPromise = null;
  });
  return tokenPromise;
}

/**
 * A token for the browser to read media straight from Drive (no server in between).
 * It always has at least 40 minutes left; the player asks for a new one before it runs out.
 * Like every token here it is read-only and only reaches what is shared with the service account.
 */
export async function getMediaToken(): Promise<{ value: string; expiresAt: number }> {
  if (!token || Date.now() > token.expiresAt - 40 * 60_000) {
    tokenPromise ??= fetchToken().finally(() => {
      tokenPromise = null;
    });
    await tokenPromise;
  }
  return token!;
}
