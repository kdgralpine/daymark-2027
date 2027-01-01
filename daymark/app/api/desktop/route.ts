import { z } from "zod";
import { db, failure, json, protectedRequest, lookup, saveChanges } from "@/lib/server";
import { day, defaultPrefs, entrySchema, type Change } from "@/lib/model";
import { addDays, zoned } from "@/lib/dates";
import { desktopPlan, desktopRange, checkedRecord } from "@/lib/wallpaper";

export const dynamic = "force-dynamic";
const slot = "desktop";
const lifetime = 15 * 60_000;
const code = (digest: string) => digest.slice(0, 8).toUpperCase();
type Link = {
  key_hash: string;
  owner: string | null;
  requested: number;
  approved: number | null;
};
const link = () =>
  db()
    .prepare("SELECT key_hash,owner,requested,approved FROM desktop_link WHERE slot=?")
    .bind(slot)
    .first<Link>();
const invalid = (row: Link) => !row.owner && row.requested < Date.now() - lifetime;
const uiSchema = z
  .object({
    action: z.enum(["allow", "revoke"]),
    code: z.string().regex(/^[0-9A-F]{8}$/),
  })
  .strict();

async function status(owner: string) {
  const row = await link();
  if (!row || invalid(row) || (row.owner && row.owner !== owner)) return json({ state: "off" });
  return json({
    state: row.owner ? "linked" : "pending",
    code: code(row.key_hash),
    since: row.approved,
  });
}
export async function GET(req: Request) {
  return protectedRequest(req, status);
}
async function ui(req: Request, owner: string) {
  const v = uiSchema.parse(await req.json());
  const row = await link();
  if (!row || invalid(row) || code(row.key_hash) !== v.code || (row.owner && row.owner !== owner))
    return failure("This request changed. Check again.", 409);
  if (v.action === "allow") {
    await db()
      .prepare(
        "UPDATE desktop_link SET owner=?,approved=? WHERE slot=? AND owner IS NULL AND key_hash=?",
      )
      .bind(owner, Date.now(), slot, row.key_hash)
      .run();
  } else {
    await db().batch([
      db()
        .prepare(
          "UPDATE feeds SET desktop_key=NULL,desktop_attempt=0 WHERE owner=? AND desktop_key=?",
        )
        .bind(owner, row.key_hash),
      db()
        .prepare(
          "DELETE FROM desktop_link WHERE slot=? AND key_hash=? AND (owner=? OR owner IS NULL)",
        )
        .bind(slot, row.key_hash, owner),
    ]);
  }
  return status(owner);
}
const agentRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enroll") }).strict(),
  z.object({ action: z.literal("refreshFeeds") }).strict(),
  z
    .object({
      action: z.literal("view"),
      date: day.optional(),
      reveal: z.boolean().default(false),
    })
    .strict(),
  z
    .object({
      action: z.literal("check"),
      date: day,
      rev: z.number().int().positive().safe(),
      done: z.boolean(),
    })
    .strict(),
]);
async function digest(key: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function POST(req: Request) {
  const key = req.headers.get("X-Daymark-Link");
  if (key === null) return protectedRequest(req, (owner) => ui(req, owner));
  // Dispatch checks the Site service credential. The per-PC pairing key is
  // independent and cannot be used until a signed-in owner accepts it.
  if (
    req.headers.has("Origin") ||
    !/^[a-f0-9]{64}$/.test(key) ||
    !req.headers.get("Content-Type")?.startsWith("application/json") ||
    Number(req.headers.get("Content-Length")) > 4096
  )
    return failure("Invalid companion request.", 403);
  try {
    const r = agentRequest.parse(await req.json());
    const hash = await digest(key);
    if (r.action === "enroll") {
      await db()
        .prepare(
          "INSERT INTO desktop_link (slot,key_hash,owner,requested,approved) VALUES(?,?,NULL,?,NULL) ON CONFLICT(slot) DO UPDATE SET key_hash=excluded.key_hash,requested=excluded.requested WHERE owner IS NULL AND (key_hash=excluded.key_hash OR requested<?)",
        )
        .bind(slot, hash, Date.now(), Date.now() - lifetime)
        .run();
    }
    const row = await link();
    if (!row || row.key_hash !== hash || invalid(row)) return failure("Reconnect in Daymark.", 403);
    if (!row.owner || r.action === "enroll")
      return json({
        state: row.owner ? "linked" : "pending",
        code: code(hash),
      });
    const owner = row.owner;
    if (r.action === "refreshFeeds") {
      const { pollCalendar } = await import("@/lib/refresh-calendar");
      return json(await pollCalendar(owner, hash));
    }
    const settings = (await lookup(owner, "prefs")).value;
    const prefs = settings?.kind === "prefs" ? settings : defaultPrefs("", "UTC");
    const at = new Date(),
      today = zoned(at, prefs.zone).date;
    const date = r.date || today;
    const [first, last] = desktopRange(today);
    if (date < first || date > last) return failure("Choose a day within 31 days of today.");
    if (r.action === "check") {
      const active = await db()
        .prepare("SELECT key,payload FROM records WHERE owner=? AND seq=? AND payload IS NOT NULL")
        .bind(owner, r.rev)
        .first<{ key: string; payload: string }>();
      if (!active) return failure("That item changed. Refresh the day.", 409);
      const value = checkedRecord(JSON.parse(active.payload), date, today, r.done);
      if (!value) return failure("This check-in is unavailable.", 409);
      const [saved] = await saveChanges(owner, [
        { id: active.key, seq: r.rev, value: entrySchema.parse(value) },
      ]);
      return saved.accepted
        ? json({ state: "saved", rev: saved.seq })
        : failure("Refresh and try again.", 409);
    }
    const { results } = await db()
      .prepare(
        "SELECT seq,key,payload FROM records WHERE owner=? AND payload IS NOT NULL AND (" +
          "json_extract(payload,'$.kind') IN ('habit','list') OR (json_extract(payload,'$.kind') IN ('task','event') AND json_extract(payload,'$.date')<=? AND (json_extract(payload,'$.date')>=? OR json_extract(payload,'$.repeat')!='none' OR json_extract(payload,'$.endDate')>=?))) ORDER BY seq LIMIT 1200",
      )
      .bind(owner, date, addDays(date, -1), date)
      .all<{ seq: number; key: string; payload: string }>();
    const rows: Change[] = results.map((e) => ({
      id: e.key,
      seq: e.seq,
      value: JSON.parse(e.payload),
    }));
    return json({
      state: "linked",
      ...desktopPlan(rows, prefs, date, r.reveal, at),
    });
  } catch (e) {
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return failure("Check the desktop request.");
    return failure("Could not sync the wallpaper.", 503);
  }
}
