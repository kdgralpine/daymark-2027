import { env } from "cloudflare:workers";
import { z } from "zod";
import { db, failure, json, protectedRequest } from "@/lib/server";
import { normalizeLink } from "@/lib/feeds";
import { readCalendar, open, seal } from "@/lib/remote-calendar";
export const dynamic = "force-dynamic";
async function approvedPC(owner: string) {
  return (
    (
      await db()
        .prepare(
          "SELECT key_hash FROM desktop_link WHERE slot='desktop' AND owner=? AND approved IS NOT NULL",
        )
        .bind(owner)
        .first<{ key_hash: string }>()
    )?.key_hash ?? null
  );
}
export function GET(req: Request) {
  return protectedRequest(req, async (owner) => {
    const pc = await approvedPC(owner);
    const status = await db()
      .prepare(
        "SELECT provider,last_success AS lastSuccess,desktop_key=? AS desktop,desktop_attempt AS attempt FROM feeds WHERE owner = ?",
      )
      .bind(pc, owner)
      .all<{
        provider: string;
        lastSuccess: number;
        desktop: number | null;
        attempt: number;
      }>();
    return json({
      feeds: status.results.map(({ attempt, ...row }) => ({
        ...row,
        desktop: !!row.desktop,
        refreshing: !!row.desktop && attempt > row.lastSuccess && Date.now() - attempt < 60000,
      })),
      available: !!env.FEED_KEY,
      linked: !!pc,
    });
  });
}
const form = z.object({
  provider: z.enum(["canvas", "teams", "w2w"]),
  action: z.enum(["connect", "refresh", "disconnect", "desktop"]),
  desktop: z.boolean().optional(),
  link: z.string().max(3000).optional(),
});
export function POST(req: Request) {
  return protectedRequest(req, async (owner) => {
    const { provider, action, link, desktop } = form.parse(await req.json());
    const pc =
      desktop && (action === "connect" || action === "desktop") ? await approvedPC(owner) : null;
    if (desktop && !pc) return failure("Link this PC before turning on desktop refresh.", 409);
    if (action === "desktop") {
      if (typeof desktop !== "boolean" || link !== undefined)
        return failure("Choose whether to refresh on this PC.");
      const update = await db()
        .prepare("UPDATE feeds SET desktop_key=?,desktop_attempt=0 WHERE owner=? AND provider=?")
        .bind(pc, owner, provider)
        .run();
      if (!update.meta.changes) return failure("Connect this calendar first.", 404);
      return json({ ok: true, desktop: !!pc });
    }
    if (action === "disconnect") {
      await db()
        .prepare("DELETE FROM feeds WHERE owner=? AND provider=?")
        .bind(owner, provider)
        .run();
      return json({ ok: true });
    }
    const old = await db()
      .prepare(
        "SELECT sealed,desktop_key IS NOT NULL AS desktop FROM feeds WHERE owner=? AND provider=?",
      )
      .bind(owner, provider)
      .first<{ sealed: string; desktop: number }>();
    if (action === "refresh" && !old) return failure("Connect a calendar before refreshing.", 404);
    const candidate = action === "refresh" ? await open(old!.sealed, owner, provider) : link || "";
    let url;
    try {
      url = normalizeLink(provider, candidate);
    } catch {
      return failure(
        provider === "w2w"
          ? "Use the secret iCal address for your WhenToWork calendar in Google Calendar."
          : provider === "teams"
            ? "Use an Outlook calendar publishing link ending in .ics, or import the file."
            : "Use your instructure.com Calendar Feed link or import an .ics file for a custom school address.",
      );
    }
    let content;
    try {
      content = await readCalendar(url);
    } catch {
      return failure(
        "Could not read the calendar. Check the feed link, access and 5 MB limit. Your existing items are unchanged.",
        502,
      );
    }
    const lastSuccess = Date.now();
    if (action === "connect") {
      const encrypted = await seal(url, owner, provider);
      await db()
        .prepare(
          "INSERT OR REPLACE INTO feeds (owner,provider,sealed,last_success,desktop_key) VALUES (?,?,?,?,?)",
        )
        .bind(owner, provider, encrypted, lastSuccess, pc)
        .run();
    } else {
      const updated = await db()
        .prepare("UPDATE feeds SET last_success=? WHERE owner=? AND provider=? AND sealed=?")
        .bind(lastSuccess, owner, provider, old!.sealed)
        .run();
      if (!updated.meta.changes)
        return failure("The connection changed. Refresh before trying again.", 409);
    }
    return json({
      provider,
      lastSuccess,
      content,
      desktop: action === "connect" ? !!pc : !!old?.desktop,
    });
  });
}
