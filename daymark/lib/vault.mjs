// This module handles only bytes and Web Crypto. No Firebase or persistence.
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const MAX_PLAIN = 12 * 1024 * 1024;
export const MAX_SEALED = 900 * 1024;
export const vaultId = () => crypto.randomUUID().replaceAll("-", "");
const random = (count) => crypto.getRandomValues(new Uint8Array(count));

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("/", "_")
    .replaceAll("+", "-")
    .replace(/=+$/, "");
}

export function newRecoveryKey() {
  return "DM1-" + encode(random(32));
}

export async function readKey(input) {
  const code = input.trim();
  if (!/^DM1-[A-Za-z0-9_-]{43}$/.test(code)) throw Error("key-format");
  const raw = Uint8Array.from(
    atob(code.slice(4).replaceAll("_", "/").replaceAll("-", "+") + "="),
    (ch) => ch.charCodeAt(0),
  );
  if (raw.length !== 32 || encode(raw) !== code.slice(4)) throw Error("key-format");
  try {
    return await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [
      "encrypt",
      "decrypt",
    ]);
  } finally {
    raw.fill(0);
  }
}

function cipher(uid, vault, revision, iv, purpose) {
  if (
    typeof uid !== "string" ||
    !uid ||
    !/^[0-9a-f]{32}$/.test(vault) ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    revision > 2147483647 ||
    !(iv instanceof Uint8Array) ||
    iv.byteLength !== 12
  )
    throw Error("metadata");
  const additionalData = encoder.encode(
    JSON.stringify(["daymark", 1, uid, vault, revision, purpose]),
  );
  return { name: "AES-GCM", iv, additionalData, tagLength: 128 };
}

// Bound decompression even when a device supplied a malformed record.
async function transform(data, stream, limit) {
  const input = new Blob([data]).stream().pipeThrough(stream);
  const reader = input.getReader();
  const parts = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw Error("too-large");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

export async function seal(key, uid, vault, revision, payload, purpose = "plan") {
  const raw = encoder.encode(JSON.stringify(payload));
  if (raw.length > MAX_PLAIN) throw Error("too-large");
  const limit = purpose === "plan" ? MAX_SEALED : MAX_PLAIN;
  const compressed = await transform(raw, new CompressionStream("gzip"), limit - 16);
  const nonce = random(12);
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(cipher(uid, vault, revision, nonce, purpose), key, compressed),
  );
  return { version: 1, vault, revision, nonce, sealed };
}

export async function unseal(key, uid, row, purpose = "plan") {
  if (
    row?.version !== 1 ||
    !(row.sealed instanceof Uint8Array) ||
    row.sealed.length < 17 ||
    row.sealed.length > (purpose === "plan" ? MAX_SEALED : MAX_PLAIN)
  ) {
    throw Error("metadata");
  }
  const opts = cipher(uid, row.vault, row.revision, row.nonce, purpose);
  let data;
  try {
    data = await crypto.subtle.decrypt(opts, key, row.sealed);
  } catch {
    throw Error("unlock");
  }
  const raw = await transform(data, new DecompressionStream("gzip"), MAX_PLAIN);
  return JSON.parse(decoder.decode(raw));
}
