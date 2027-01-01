import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { z } from "zod";
import { entrySchema, key, validRecord, type Change, type Entry } from "./model";
export function db() {
  if (!env.DB) throw Error("Storage unavailable");
  return env.DB;
}
export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
export const failure = (message: string, status = 400) => json({ error: message }, status);
export async function protectedRequest(req: Request, fn: (owner: string) => Promise<Response>) {
  try {
    const user = await getChatGPTUser();
    if (!user || req.headers.get("X-Daymark-Account") !== user.userId)
      return failure("Please sign in again to sync.", 401);
    if (req.method === "POST") {
      const origin = req.headers.get("origin");
      if (
        !origin ||
        new URL(req.url).origin !== origin ||
        !req.headers.get("content-type")?.startsWith("application/json")
      )
        return failure("Open Daymark in its own window to sync.", 403);
      if (Number(req.headers.get("content-length")) > 1_000_000)
        return failure("Split this change into smaller groups.", 413);
    }
    return await fn(user.userId);
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof z.ZodError)
      return failure("Check the information you entered.");
    return failure("The planner could not reach storage. Your local changes will retry.", 503);
  }
}
export const changeSchema = z
  .object({
    id: key.refine((id) => !["constructor", "prototype", "__proto__"].includes(id)),
    seq: z.number().int().nonnegative().safe(),
    value: entrySchema.nullable(),
  })
  .refine((c) => !c.value || (c.value.id === c.id && validRecord(c.value)));
type DbRow = { seq: number; key: string; payload: string | null };
const asChange = (row: DbRow): Change => ({
  seq: row.seq,
  id: row.key,
  value: row.payload === null ? null : (JSON.parse(row.payload) as Entry),
});
export async function changesSince(owner: string, seq: number, limit = 150) {
  const { results } = await db()
    .prepare("SELECT seq,key,payload FROM records WHERE owner = ? AND seq > ? ORDER BY seq LIMIT ?")
    .bind(owner, seq, limit + 1)
    .all<DbRow>();
  return { changes: results.slice(0, limit).map(asChange), more: results.length > limit };
}
export async function allEntries(owner: string) {
  const entries: Change[] = [];
  let after = 0;
  for (let i = 0; i < 60; i++) {
    const page = await changesSince(owner, after, 250);
    entries.push(...page.changes);
    if (!page.more) return entries.filter((row) => row.value && !row.value.sample);
    after = page.changes.at(-1)!.seq;
  }
  throw Error("Too many entries for this view");
}
export async function lookup(owner: string, id: string): Promise<Change> {
  const row = await db()
    .prepare("SELECT seq,key,payload FROM records WHERE owner=? AND key=?")
    .bind(owner, id)
    .first<DbRow>();
  return row ? asChange(row) : { id, seq: 0, value: null };
}
// Compare with the last seen version in the same SQLite statement. A stale
// write cannot erase another device's change. Returning the current record
// allows the client to reconcile separate fields and retry.
export async function saveChanges(owner: string, changes: Change[]) {
  const store = db();
  const stmts = changes.map((c) =>
    store
      .prepare(
        "INSERT OR REPLACE INTO records (owner,key,payload) SELECT ?,?,? WHERE IFNULL((SELECT seq FROM records WHERE owner=? AND key=?),0)=? RETURNING seq,key,payload",
      )
      .bind(owner, c.id, c.value ? JSON.stringify(c.value) : null, owner, c.id, c.seq),
  );
  const rows = await store.batch<DbRow>(stmts);
  return await Promise.all(
    rows.map(async (r, i) => {
      const row = r.results[0];
      return row
        ? { ...asChange(row), accepted: true }
        : { ...(await lookup(owner, changes[i].id)), accepted: false };
    }),
  );
}
