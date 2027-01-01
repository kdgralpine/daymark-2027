import ICAL from "ical.js";
import {
  safeUrl,
  makeItem,
  sourceName,
  put,
  remove,
  entrySchema,
  isItem,
  type Item,
  type Entry,
  type Operation,
  type Source,
  type Prefs,
} from "./model";
import { zoned, instant, addDays, md, displayTime, iso, minutes, diffDays } from "./dates";
type Time = InstanceType<typeof ICAL.Time>;
type Event = InstanceType<typeof ICAL.Event>;
type Component = InstanceType<typeof ICAL.Component>;
export type ImportBatch = {
  items: Item[];
  skipped: number;
  cancelled: string[];
  outside: number;
};
const windowStart = "2026-12-01",
  windowEnd = "2028-02-01";
const windowsZones: Record<string, string> = {
  "Pacific Standard Time": "America/Los_Angeles",
  "Central Standard Time": "America/Chicago",
  "Mountain Standard Time": "America/Denver",
  "US Mountain Standard Time": "America/Phoenix",
  "Eastern Standard Time": "America/New_York",
  "GMT Standard Time": "Europe/London",
  "W. Europe Standard Time": "Europe/Berlin",
  "India Standard Time": "Asia/Kolkata",
  UTC: "UTC",
  "AUS Eastern Standard Time": "Australia/Sydney",
};
function itemTime(t: Time, field: string, c: Component, zone: string) {
  const ymd = t.toString().slice(0, 10);
  if (t.isDate) return { date: ymd, time: "", ms: Date.parse(ymd + "T00:00:00Z") };
  let native = t.toJSDate();
  if (t.zone.tzid === "floating") {
    const id = String(c.getFirstProperty(field)?.getParameter("tzid") || "");
    const target = windowsZones[id] || id || zone;
    native = new Date(instant(ymd, t.toString().slice(11, 16), target));
  }
  return { ...zoned(native, zone), ms: +native };
}
const digest = async (s: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))).slice(0, 15),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
const trimText = (s: string | undefined, n: number) =>
  (s || "").replace(/\s+/g, " ").trim().slice(0, n);
function validLink(raw: string) {
  return safeUrl(raw) &&
    raw.length <= 2048 &&
    !/\/feeds\/calendars\/|\/owa\/calendar\/.+\.ics/i.test(raw)
    ? raw
    : "";
}
function eventLink(event: Event) {
  const description = (event.description || "") + " " + (event.location || "");
  const teams = description
    .match(/https:\/\/teams\.(?:microsoft\.com|live\.com|cloud\.microsoft)\/[^\s<>"']+/i)?.[0]
    ?.replace(/&amp;/g, "&")
    .replace(/[).,]+$/, "");
  const canvas = description.match(
    /https:\/\/[^\s<>"']+\/courses\/\d+\/(?:assignments|quizzes|discussion_topics)\/[^\s<>"']+/i,
  )?.[0];
  return (
    validLink(teams || "") ||
    validLink(String(event.component.getFirstPropertyValue("url") || "")) ||
    validLink(canvas || "")
  );
}
export async function parseCalendar(
  input: string,
  source: Source,
  prefs: Prefs,
  live = false,
): Promise<ImportBatch> {
  const raw = upgradeVCalendar(input.trim().replace(/^\uFEFF/, ""));
  if (raw.length > 5_000_000 || !/^BEGIN:VCALENDAR/i.test(raw) || !/END:VCALENDAR$/i.test(raw))
    throw Error("Choose a valid iCalendar file up to 5 MB.");
  if (/RRULE[^\r\n]*FREQ=(?:SECONDLY|MINUTELY|HOURLY)/i.test(raw))
    throw Error(
      "This calendar repeats more often than daily. Export a shorter schedule as individual events.",
    );
  let calendar: Component;
  try {
    calendar = new ICAL.Component(ICAL.parse(raw));
  } catch {
    throw Error("The calendar format could not be read. Try a new .ics export.");
  }
  const list =
    source === "canvas" ? "school" : source === "teams" || source === "w2w" ? "work" : "personal";
  const events = calendar.getAllSubcomponents("vevent");
  const exceptions = new Map<string, Component[]>();
  for (const c of events) {
    if (!c.hasProperty("recurrence-id")) continue;
    const id = String(c.getFirstPropertyValue("uid"));
    exceptions.set(id, [...(exceptions.get(id) || []), c]);
  }
  const rows = new Map<string, Item>(),
    cancelled: string[] = [];
  const cancelAll = String(calendar.getFirstPropertyValue("method")).toUpperCase() === "CANCEL";
  let skipped = 0,
    outside = 0,
    iterations = 0;
  const identifier = async (id: string, seriesKey: string) =>
    "ics-" + source + "-" + (await digest(id + "|" + seriesKey));
  async function convert(
    event: Event,
    start: Time,
    end: Time,
    seriesKey: string,
    parentUid: string,
  ) {
    const c = event.component;
    const id = await identifier(parentUid, seriesKey);
    if (cancelAll || String(c.getFirstPropertyValue("status")).toUpperCase() === "CANCELLED") {
      cancelled.push(id);
      return;
    }
    const a = itemTime(start, "dtstart", c, prefs.zone);
    const b = itemTime(end, "dtend", c, prefs.zone);
    if (a.date < windowStart || a.date >= windowEnd) {
      outside++;
      return;
    }
    const title =
      trimText(event.summary, 256) || (source === "w2w" ? "Work shift" : "Untitled event");
    const url = eventLink(event);
    const task =
      source === "canvas" &&
      (/assignment|quiz|discussion_topic/i.test(parentUid + " " + url) || b.ms === a.ms);
    // Durations in Daymark describe wall-clock time. Preserve both displayed
    // endpoints on a night when the clocks change.
    const wallMinutes =
      a.time && b.time ? diffDays(b.date, a.date) * 1440 + minutes(b.time) - minutes(a.time) : 0;
    let length = wallMinutes > 0 ? wallMinutes : Math.round((b.ms - a.ms) / 60000);
    if (length < 0 && length > -1440 && source === "w2w") length += 1440;
    const block = makeItem(task ? "task" : "event", a.date, {
      id,
      title,
      list,
      source,
      shift: source === "w2w" || undefined,
      time: a.time,
      reminder: prefs.reminder,
      minutes: task ? 30 : Math.min(1440, Math.max(1, length || 60)),
      location: trimText(event.location, 300),
      url,
      endDate: !a.time && length > 1440 ? addDays(b.date, -1) : undefined,
    });
    const stamp = await digest(
      [title, a.date, a.time, block.minutes, block.endDate, block.location, url, block.kind].join(
        "|",
      ),
    );
    block.imported = (live ? "live-" : "file-") + stamp;
    const result = entrySchema.safeParse(block);
    if (result.success && isItem(result.data)) rows.set(id, result.data);
    else skipped++;
  }
  for (const c of events) {
    if (c.hasProperty("recurrence-id")) continue;
    const key = String(
      c.getFirstPropertyValue("uid") ||
        c.getFirstPropertyValue("summary") + " " + c.getFirstPropertyValue("dtstart"),
    );
    try {
      if (cancelAll || String(c.getFirstPropertyValue("status")).toUpperCase() === "CANCELLED") {
        cancelled.push(await identifier(key, ""));
        continue;
      }
      if (!c.hasProperty("dtstart")) {
        skipped++;
        continue;
      }
      const event = new ICAL.Event(c, {
        exceptions: exceptions.get(key) || [],
      });
      if (event.isRecurring()) {
        const it = event.iterator();
        for (let i = 0; i < 24000; i++) {
          if (++iterations > 50000) throw Error("limit");
          const next = it.next();
          if (!next || next.toString().slice(0, 10) > windowEnd) break;
          if (next.toString().slice(0, 10) < "2026-11-30") continue;
          const occurrence = event.getOccurrenceDetails(next);
          await convert(
            occurrence.item,
            occurrence.startDate,
            occurrence.endDate,
            next.toString(),
            key,
          );
          if (rows.size > 2000) throw Error("limit");
        }
      } else await convert(event, event.startDate, event.endDate, "", key);
      if (rows.size > 2000) throw Error("limit");
    } catch (err) {
      if (err instanceof Error && err.message === "limit")
        throw Error("Too many events. Try a smaller calendar with up to 2,000 items.");
      skipped++;
    }
  }
  if (events.length && !rows.size && skipped && !outside && !cancelled.length)
    throw Error("No events could be parsed. Check that this file contains dated events.");
  return { items: [...rows.values()], skipped, cancelled, outside };
}
export function compareImport(
  batch: ImportBatch,
  source: Source,
  existing: Entry[],
  live = false,
  now = Date.now(),
  today = iso(new Date(now)),
) {
  const byId = new Map(existing.filter(isItem).map((e) => [e.id, e]));
  const { items, skipped, cancelled } = batch;
  const ops: Operation[] = [];
  let added = 0,
    changed = 0,
    removed = 0;
  const names: string[] = [];
  const current = new Set(items.map((i) => i.id));
  for (const item of items) {
    const old = byId.get(item.id);
    if (old?.imported === item.imported) continue;
    if (old?.imported?.startsWith("live-") && !live) continue;
    if (old) {
      changed++;
      const next: Item = {
        ...item,
        list: old.list,
        done: old.done.includes(old.date) ? [item.date] : [],
        priority: old.priority,
        reminder: old.reminder,
        steps: old.steps,
        notes: old.notes,
        skip: old.skip,
      };
      ops.push(put(next));
    } else {
      added++;
      ops.push(put(item));
    }
    names.push(
      item.title + " · " + md(item.date) + (item.time ? " at " + displayTime(item.time) : ""),
    );
  }
  for (const old of byId.values()) {
    if (old.source !== source || current.has(old.id)) continue;
    const explicit = cancelled.includes(old.id);
    // A partial or empty snapshot is never treated as a mass cancellation.
    const absent =
      live && items.length && !skipped && old.date >= today && old.imported?.startsWith("live-");
    if ((explicit || absent) && !old.done.includes(old.date)) {
      ops.push(remove(old.id));
      removed++;
      names.push(old.title + " · removed");
    }
  }
  const summary = [
    added ? added + " new" : "",
    changed ? changed + " changed" : "",
    removed ? removed + " removed" : "",
  ]
    .filter(Boolean)
    .join(", ");
  if (ops.length) {
    const linked = ops.find((o) => o.value)?.id;
    const id =
      "notice-" +
      source +
      "-" +
      ops[0].id.slice(-18) +
      "-" +
      (items.find((x) => x.id === linked)?.imported?.slice(-18) || "removed") +
      "-" +
      ops.length;
    ops.push(
      put({
        id,
        kind: "update",
        title: sourceName[source] + " · " + summary,
        created: now,
        source,
        linked,
        read: false,
        detail: (
          names.slice(0, 3).join(" · ") +
          (names.length > 3 ? " and " + (names.length - 3) + " more" : "")
        ).slice(0, 590),
      }),
    );
  }
  return { ops, summary, added, removed, changed };
}

function upgradeVCalendar(input: string) {
  if (!/VERSION:1\.0/i.test(input) && !/END:VCALENDAR\s+BEGIN:VCALENDAR/i.test(input)) return input;
  // W2W can produce a vCalendar 1.0 document, a file containing several
  // documents, or a newer iCalendar export.
  const body = input.replace(/\r?\n[ \t]/g, "").replace(/=\r?\n/g, "");
  const events = body.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/gi) || [];
  if (!events.length) return input;
  return (
    "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" +
    events
      .map((s) =>
        s
          .split(/\r?\n/)
          .map((line) => {
            if (!/;ENCODING=QUOTED-PRINTABLE/i.test(line)) return line;
            const k = line.indexOf(":");
            const raw = line.slice(k + 1);
            const bytes = raw.replace(/%/g, "%25").replace(/=([A-Fa-f\d]{2})/g, "%$1");
            try {
              return (
                line
                  .slice(0, k)
                  .replace(/;ENCODING=QUOTED-PRINTABLE/i, "")
                  .replace(/;CHARSET=[^;:]*/i, "") +
                ":" +
                decodeURIComponent(bytes).replace(/[\r\n]+/g, " ")
              );
            } catch {
              return line;
            }
          })
          .filter((line) => !/^[ADMP]ALARM[;:]/i.test(line))
          .join("\r\n"),
      )
      .join("\r\n") +
    "\r\nEND:VCALENDAR"
  );
}
