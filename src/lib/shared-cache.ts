import { getCache } from "@vercel/functions";

/**
 * A cache shared by every server instance. On Vercel each request can land on a fresh
 * instance with empty memory; this keeps slow Drive work (the library listing, a
 * file's MKV layout) so it is done once, not per instance. Elsewhere it is in memory.
 * Any cache failure just means doing the work again.
 */
const cache = (() => {
  try {
    return getCache({ namespace: "skyflix" });
  } catch {
    return null;
  }
})();

export async function shared<T>(key: string, ttlSeconds: number, make: () => Promise<T>): Promise<T> {
  const hit = await cache?.get(key).catch(() => null);
  if (typeof hit === "string") {
    try {
      return JSON.parse(hit, revive) as T;
    } catch {
      /* unreadable: make it again */
    }
  }
  const value = await make();
  await remember(key, ttlSeconds, value);
  return value;
}

/** Stores a value, e.g. a fresh copy made outside `shared`. */
export async function remember(key: string, ttlSeconds: number, value: unknown): Promise<void> {
  await cache?.set(key, JSON.stringify(value, replace), { ttl: ttlSeconds, name: key.split(":")[0] }).catch(() => {});
}

/* JSON can't hold bytes or Maps; these keep them intact */
function replace(this: unknown, key: string, value: unknown) {
  const raw = (this as Record<string, unknown>)[key]; // before toJSON: a Buffer would arrive already converted
  if (raw instanceof Uint8Array) return { __u8: Buffer.from(raw).toString("base64") };
  if (value instanceof Map) return { __map: [...value.entries()] };
  return value;
}

function revive(_key: string, value: unknown) {
  if (value && typeof value === "object") {
    if ("__u8" in value) return new Uint8Array(Buffer.from((value as { __u8: string }).__u8, "base64"));
    if ("__map" in value) return new Map((value as { __map: [unknown, unknown][] }).__map);
  }
  return value;
}
