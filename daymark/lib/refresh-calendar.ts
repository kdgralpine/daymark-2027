import { db, lookup, changeSchema } from "./server";
import { normalizeLink, type Provider } from "./feeds";
import { open, readCalendar } from "./remote-calendar";
import { parseCalendar, compareImport } from "./import";
import { zoned } from "./dates";
import { defaultPrefs, isItem, type Entry } from "./model";

const frequency = 15 * 60_000;
type Row = { key: string; seq: number; payload: string | null };
type Saved = {
  provider: Provider;
  sealed: string;
  last_success: number;
  desktop_attempt: number;
};
const result = (delay = 900, changed = false, review = false) => ({
  state: "refreshed",
  delay,
  changed,
  review,
});

// Called only by the paired native client. Identifiers, feeds and the names of
// changed items never go in the response, even if the wallpaper is revealed.
export async function pollCalendar(owner: string, pc: string) {
  const store = db();
  const now = Date.now();
  const feed = await store
    .prepare(
      "SELECT provider,sealed,last_success,desktop_attempt FROM feeds WHERE owner=? AND desktop_key=? ORDER BY MAX(last_success,desktop_attempt),provider LIMIT 1",
    )
    .bind(owner, pc)
    .first<Saved>();
  if (!feed) return result();
  const due = Math.max(feed.last_success, feed.desktop_attempt) + frequency;
  if (due > now) return result(Math.max(15, Math.min(900, Math.ceil((due - now) / 1000))));
  const { provider, sealed, last_success } = feed;
  if (!["canvas", "teams", "w2w"].includes(provider)) return result(900, false, true);
  const claim = await store
    .prepare(
      "UPDATE feeds SET desktop_attempt=? WHERE owner=? AND provider=? AND desktop_key=? AND sealed=? AND last_success=? AND desktop_attempt=? AND EXISTS(SELECT 1 FROM desktop_link WHERE key_hash=? AND owner=? AND approved IS NOT NULL)",
    )
    .bind(now, owner, provider, pc, sealed, last_success, feed.desktop_attempt, pc, owner)
    .run();
  if (!claim.meta.changes) return result(30);
  try {
    const prefRow = await lookup(owner, "prefs");
    const prefs = prefRow.value?.kind === "prefs" ? prefRow.value : defaultPrefs("", "UTC");
    const url = normalizeLink(provider, await open(sealed, owner, provider));
    const raw = await readCalendar(url);
    const data = await parseCalendar(raw, provider, prefs, true);
    // A partial export must not erase previously imported events.
    if (data.skipped) return result(15, false, true);
    const prefix = "ics-" + provider + "-";
    const { results } = await store
      .prepare("SELECT key,seq,payload FROM records WHERE owner=? AND key GLOB ? LIMIT 6001")
      .bind(owner, prefix + "*")
      .all<Row>();
    if (results.length > 6000) return result(15, false, true);
    const revisions = new Map(results.map((row) => [row.key, row.seq]));
    const existing: Entry[] = [];
    for (const row of results) {
      if (!row.payload) continue;
      const item: Entry = JSON.parse(row.payload);
      if (!isItem(item) || item.id !== row.key || item.source !== provider)
        return result(15, false, true);
      existing.push(item);
    }
    const { ops, removed } = compareImport(
      data,
      provider,
      existing,
      true,
      now,
      zoned(new Date(now), prefs.zone).date,
    );
    // Keep large or unusual changes for the full planner's import path.
    if (ops.length > 100 || removed > 20) return result(15, false, true);
    const changes = [];
    for (const op of ops) {
      if (op.value?.kind === "update") {
        const old = await lookup(owner, op.id);
        if (old.value && (old.value.kind !== "update" || old.value.source !== provider))
          return result(15, false, true);
        revisions.set(op.id, old.seq);
      } else {
        if (!op.id.startsWith(prefix)) return result(15, false, true);
        // Only a record imported by this live provider can be removed by Link.
        if (
          op.value === null &&
          !existing.some((x) => x.id === op.id && isItem(x) && x.imported?.startsWith("live-"))
        )
          return result(15, false, true);
      }
      const change = changeSchema.parse({
        ...op,
        seq: revisions.get(op.id) ?? 0,
      });
      changes.push({
        id: change.id,
        seq: change.seq,
        payload: change.value === null ? null : JSON.stringify(change.value),
      });
    }
    const serialized = JSON.stringify(changes);
    if (new TextEncoder().encode(serialized).length > 450000) return result(15, false, true);
    // Check the connection, calendar generation, time zone and every revision
    // at write time. A concurrent edit or disconnect cancels the whole import.
    const guard =
      "EXISTS(SELECT 1 FROM feeds f JOIN desktop_link l ON l.owner=f.owner AND l.key_hash=f.desktop_key AND l.approved IS NOT NULL WHERE f.owner=? AND f.provider=? AND f.desktop_key=? AND f.sealed=? AND f.last_success=? AND f.desktop_attempt=?)";
    const args = [owner, provider, pc, sealed, last_success, now] as const;
    if (changes.length) {
      const saved = await store
        .prepare(
          "WITH incoming AS MATERIALIZED (SELECT json_extract(value,'$.id') AS id, json_extract(value,'$.seq') AS rev, json_extract(value,'$.payload') AS body FROM json_each(?)), allowed AS MATERIALIZED (SELECT 1 WHERE " +
            guard +
            " AND IFNULL((SELECT seq FROM records WHERE owner=? AND key='prefs'),0)=? AND NOT EXISTS(SELECT 1 FROM incoming i LEFT JOIN records r ON r.owner=? AND r.key=i.id WHERE IFNULL(r.seq,0)!=i.rev)) " +
            "INSERT OR REPLACE INTO records(owner,key,payload) SELECT ?,i.id,i.body FROM incoming i CROSS JOIN allowed",
        )
        .bind(serialized, ...args, owner, prefRow.seq, owner, owner)
        .run();
      if (saved.meta.changes !== changes.length) return result(15, false, true);
    }
    const updated = await store
      .prepare("UPDATE feeds SET last_success=? WHERE owner=? AND provider=? AND " + guard)
      .bind(Date.now(), owner, provider, ...args)
      .run();
    return result(15, !!updated.meta.changes && changes.length > 0);
  } catch {
    // No response, exception, URL, or source content is sent back to Windows.
    return result(15, false, true);
  }
}
