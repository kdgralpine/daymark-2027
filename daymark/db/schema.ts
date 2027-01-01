import { sqliteTable, text, integer, uniqueIndex, index } from "drizzle-orm/sqlite-core";

// Replacing a record allocates a fresh sequence number. Null payloads are
// tombstones, so even a long-offline client can learn about deletions.
export const records = sqliteTable(
  "records",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    owner: text("owner").notNull(),
    key: text("key").notNull(),
    payload: text("payload"),
  },
  (table) => [
    uniqueIndex("owner_key").on(table.owner, table.key),
    index("owner_sequence").on(table.owner, table.seq),
  ],
);

// Feed URLs are bearer secrets. Store only sealed links, separately from
// planner data, with no path to backups or assistant tools.
export const feeds = sqliteTable(
  "feeds",
  {
    owner: text("owner").notNull(),
    provider: text("provider").notNull(),
    sealed: text("sealed").notNull(),
    lastSuccess: integer("last_success").notNull(),
    // An owner may opt this calendar in to refresh by the paired installation.
    desktopKey: text("desktop_key"),
    desktopAttempt: integer("desktop_attempt").notNull().default(0),
  },
  (table) => [uniqueIndex("owner_provider").on(table.owner, table.provider)],
);

// One owner-approved Windows companion. Only the hash of its independent
// pairing key lives here. Pairing is separate from backups and planner rows.
export const desktopLink = sqliteTable("desktop_link", {
  slot: text("slot").primaryKey(),
  keyHash: text("key_hash").notNull(),
  owner: text("owner"),
  requested: integer("requested").notNull(),
  approved: integer("approved"),
});
