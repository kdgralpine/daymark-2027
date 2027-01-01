import { entrySchema, validRecord, type Entry } from "./model";
import { newRecoveryKey, readKey, seal, unseal, vaultId } from "./vault.mjs";

export const encryptedFormat = "daymark-backup-encrypted-v1";
export const newBackupKey = () => newRecoveryKey().replace("DM1-", "DMB1-");
const fileKey = (code: string) => {
  const text = code.trim();
  if (!/^DMB1-[A-Za-z0-9_-]{43}$/.test(text)) throw Error("backup-key");
  return readKey(text.replace("DMB1-", "DM1-"));
};

function encode(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 16384) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  }
  return btoa(binary);
}
function decode(data: unknown) {
  if (typeof data !== "string" || data.length > 17_000_000) throw Error("backup-format");
  const result = Uint8Array.from(atob(data), (s) => s.charCodeAt(0));
  if (encode(result) !== data) throw Error("backup-format");
  return result;
}
export const portable = (entries: Entry[]) => ({
  format: "daymark-v1",
  exportedAt: new Date().toISOString(),
  entries: entries.filter((e) => !e.sample),
});

export function previewBackup(content: unknown): Entry[] {
  if (
    !content ||
    typeof content !== "object" ||
    !("format" in content) ||
    content.format !== "daymark-v1" ||
    !("entries" in content) ||
    !Array.isArray(content.entries) ||
    content.entries.length > 12000
  )
    throw Error("backup-format");
  const data = entrySchema.array().parse(content.entries);
  if (!data.every(validRecord) || new Set(data.map((e) => e.id)).size !== data.length)
    throw Error("backup-format");
  return data;
}

export async function encryptedBackup(entries: Entry[], code: string) {
  const payload = portable(entries);
  previewBackup(payload);
  const result = await seal(
    await fileKey(code),
    "portable",
    vaultId(),
    1,
    payload,
    encryptedFormat,
  );
  return JSON.stringify({
    format: encryptedFormat,
    vault: result.vault,
    nonce: encode(result.nonce),
    sealed: encode(result.sealed),
  });
}
export async function openBackup(file: unknown, code: string) {
  if (
    !file ||
    typeof file !== "object" ||
    !("format" in file) ||
    file.format !== encryptedFormat ||
    !("vault" in file) ||
    typeof file.vault !== "string" ||
    !("nonce" in file) ||
    !("sealed" in file) ||
    Object.keys(file).length !== 4
  )
    throw Error("backup-format");
  const key = await fileKey(code);
  const row = {
    version: 1,
    revision: 1,
    vault: file.vault,
    nonce: decode(file.nonce),
    sealed: decode(file.sealed),
  };
  const data = await unseal(key, "portable", row, encryptedFormat);
  return previewBackup(data);
}
