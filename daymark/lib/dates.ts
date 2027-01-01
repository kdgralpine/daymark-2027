import type { Habit, Item, Prefs } from "./model";
export const pad = (n: number) => String(n).padStart(2, "0");
export const asDate = (s: string) => new Date(s + "T12:00:00");
export const iso = (d: Date) =>
  d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const forYear = (s: string) =>
  s < "2027-01-01" ? "2027-01-01" : s > "2027-12-31" ? "2027-12-31" : s;
export const pretty = (s: string, options: Intl.DateTimeFormatOptions) =>
  asDate(s).toLocaleDateString("en-US", options);
export const fullDate = (s: string) =>
  pretty(s, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
export const md = (s: string) => pretty(s, { month: "short", day: "numeric" });
export const weekday = (s: string, short = true) =>
  pretty(s, { weekday: short ? "short" : "long" });
export const monthName = (s: string) => pretty(s, { month: "long", year: "numeric" });
export function addDays(s: string, n: number) {
  const d = asDate(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export function addMonths(s: string, n: number) {
  const d = asDate(s);
  const a = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(a, last));
  return iso(d);
}
export const span = (s: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(s, i));
export const diffDays = (a: string, b: string) =>
  Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
export const weekStart = (s: string, monday = true) =>
  addDays(s, -((asDate(s).getDay() + (monday ? 6 : 0)) % 7));
export function gridMonth(s: string, monday = true, fixed = false) {
  const first = s.slice(0, 7) + "-01",
    start = weekStart(first, monday);
  return span(start, fixed ? 42 : 7 * Math.ceil(diffDays(addMonths(first, 1), start) / 7));
}
export const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
export const hhmm = (m: number) => pad(Math.floor(m / 60) % 24) + ":" + pad(m % 60);
export function displayTime(s: string, military = false, short = false) {
  if (!s) return "All day";
  if (military) return s;
  const hr = +s.slice(0, 2);
  return (
    (hr % 12 || 12) + (short && s.endsWith(":00") ? "" : s.slice(2)) + (hr >= 12 ? " PM" : " AM")
  );
}
export function timeRange(item: Item, military = false) {
  if (!item.time) return "All day";
  const end = minutes(item.time) + item.minutes;
  const a = displayTime(item.time, military),
    b = displayTime(hhmm(end), military);
  return (
    (!military && a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a) +
    " – " +
    b +
    (end >= 1440 ? " (+1 day)" : "")
  );
}
export function duration(m: number) {
  return m < 60 ? m + " min" : Math.floor(m / 60) + "h" + (m % 60 ? " " + (m % 60) + "m" : "");
}
export function zoned(d: Date, zone: string) {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zone,
  });
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: p.year + "-" + p.month + "-" + p.day, time: p.hour + ":" + p.minute };
}
export function instant(date: string, time: string, zone: string) {
  const intended = Date.parse(date + "T" + (time || "09:00") + ":00Z");
  let t = intended;
  for (let i = 0; i < 3; i++) {
    const { date: d, time: h } = zoned(new Date(t), zone);
    const delta = intended - Date.parse(d + "T" + h + ":00Z");
    if (!delta) break;
    t += delta;
  }
  return t;
}
export function occurs(it: Item, d: string) {
  if (d < it.date || it.skip.includes(d) || (it.until && d > it.until)) return false;
  if (it.date === d) return true;
  if (it.endDate && d <= it.endDate) return true;
  switch (it.repeat) {
    case "daily":
      return true;
    case "weekdays":
      return ![0, 6].includes(asDate(d).getDay());
    case "weekly":
      return diffDays(d, it.date) % 7 === 0;
    case "monthly":
      return d.slice(8) === it.date.slice(8);
    case "yearly":
      return d.slice(5) === it.date.slice(5);
    default:
      return false;
  }
}
export const ordered = (a: Item, b: Item) =>
  a.time.localeCompare(b.time) || a.title.localeCompare(b.title);
export const byPriority = (a: Item, b: Item) =>
  b.priority - a.priority || (a.time || "25").localeCompare(b.time || "25");
export const habitDue = (h: Habit, d: string) =>
  h.since <= d && h.weekdays.includes(asDate(d).getDay());
export function streak(h: Habit, date: string) {
  let s = 0;
  const done = new Set(h.days);
  for (let d = date; d >= h.since && diffDays(date, d) < 4000; d = addDays(d, -1)) {
    if (!habitDue(h, d)) continue;
    if (done.has(d)) s++;
    else if (d !== date) break;
  }
  return s;
}
export const isShift = (it: Item) =>
  it.kind === "event" && Boolean(it.shift || it.source === "w2w");
export const travelTime = (it: Item, prefs: Pick<Prefs, "commute">) =>
  it.time && isShift(it) ? prefs.commute || 0 : 0;
export const effectiveReminder = (it: Item, prefs: Pick<Prefs, "commute">) =>
  it.reminder < 0 ? -1 : Math.max(it.reminder, travelTime(it, prefs));
export function leaveBy(it: Item, prefs: Pick<Prefs, "commute" | "military">) {
  const trip = travelTime(it, prefs);
  if (!trip) return "";
  const at = minutes(it.time) - trip;
  return (
    "Leave by " + displayTime(hhmm(at + 1440), prefs.military) + (at < 0 ? " the night before" : "")
  );
}
type DayPrefs = Pick<Prefs, "start" | "end" | "commute">;
// Travel can start on the prior evening or extend into the following morning.
// Use the same occupied intervals for planning and assistant suggestions.
export function occupied(items: Item[], date: string, prefs: Pick<Prefs, "commute">) {
  const intervals: [number, number][] = [];
  const dates = [-2, -1, 0, 1].map((delta) => ({
    offset: delta * 1440,
    day: addDays(date, delta),
  }));
  for (const it of items) {
    if (!it.time) continue;
    const t = minutes(it.time),
      commute = travelTime(it, prefs);
    for (const { day, offset } of dates) {
      const from = Math.max(0, offset + t - commute);
      const to = Math.min(1440, offset + t + it.minutes + commute);
      if (from < to && occurs(it, day) && !it.done.includes(day)) intervals.push([from, to]);
    }
  }
  return intervals.sort((a, b) => a[0] - b[0]);
}
export function freeWindows(
  items: Item[],
  date: string,
  prefs: DayPrefs,
  now?: { date: string; time: string },
) {
  const gaps: { start: string; end: string; minutes: number }[] = [];
  let from = Math.max(minutes(prefs.start), now?.date === date ? minutes(now.time) : 0);
  const end = minutes(prefs.end);
  const gap = (to: number) => {
    if (to > from) gaps.push({ start: hhmm(from), end: hhmm(to), minutes: to - from });
  };
  for (const [a, b] of occupied(items, date, prefs)) {
    if (a >= end) break;
    gap(a);
    from = Math.max(from, b);
  }
  gap(end);
  return gaps;
}
export function planDay(
  items: Item[],
  date: string,
  pick: string[],
  prefs: DayPrefs,
  now?: { date: string; time: string },
) {
  const today = items.filter((i) => occurs(i, date));
  const busy = occupied(items, date, prefs);
  const candidates = today
    .filter((i) => i.kind === "task" && !i.time && !i.done.includes(date) && pick.includes(i.id))
    .sort(byPriority);
  const start = Math.max(
    minutes(prefs.start),
    now?.date === date ? Math.ceil(minutes(now.time) / 5) * 5 : 0,
  );
  return candidates.map((item) => {
    let at = start;
    for (const [a, b] of busy.sort((x, y) => x[0] - y[0])) {
      if (at < a && at + item.minutes <= a) break;
      if (at < b) at = b;
    }
    if (at + item.minutes > minutes(prefs.end)) return { item, time: "" };
    busy.push([at, at + item.minutes + 5]);
    return { item, time: hhmm(at) };
  });
}
export function titleWhen(d: string, today: string) {
  return d === today
    ? "Today"
    : d === addDays(today, 1)
      ? "Tomorrow"
      : d === addDays(today, -1)
        ? "Yesterday"
        : md(d);
}
