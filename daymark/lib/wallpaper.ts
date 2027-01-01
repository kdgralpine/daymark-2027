import { type Change, type Prefs, type Entry, initialLists, isItem } from "./model";
import {
  addDays,
  occurs,
  habitDue,
  isShift,
  travelTime,
  minutes,
  zoned,
  ordered,
  byPriority,
} from "./dates";
import { continuing } from "./shifts";

// The companion never receives a planner record, user ID, link or note.
// Numeric revisions double as opaque targets and stale-write guards.
export function desktopPlan(
  records: Change[],
  prefs: Prefs,
  date: string,
  reveal: boolean,
  now = new Date(),
) {
  const today = zoned(now, prefs.zone).date;
  const rev = new Map(records.map((r) => [r.id, r.seq]));
  const entries = records.flatMap((r) => (r.value ? [r.value] : []));
  const colors = new Map(initialLists.map((l) => [l.id, l.color]));
  for (const e of entries) if (e.kind === "list") colors.set(e.id, e.color);
  const meta = (e: Extract<Entry, { kind: "task" | "event" | "habit" }>) => ({
    rev: rev.get(e.id),
    example: !!e.sample,
    ...(reveal ? { title: e.title } : {}),
  });
  const items = entries.filter(isItem);
  const events = items.filter((e) => e.kind === "event");
  const schedule = [
    ...events
      .filter((t) => continuing(t, date))
      .map((t) => ({
        ...meta(t),
        color: colors.get(t.list) || "jade",
        time: "00:00",
        length: minutes(t.time) + t.minutes - 1440,
        shift: isShift(t),
        carry: true,
        travel: 0,
      })),
    ...events
      .filter((t) => occurs(t, date))
      .sort(ordered)
      .map((t) => ({
        ...meta(t),
        color: colors.get(t.list) || "jade",
        time: t.time,
        length: t.minutes,
        shift: isShift(t),
        carry: false,
        travel: travelTime(t, prefs),
      })),
  ];
  const tasks = items
    .filter((t) => t.kind === "task" && occurs(t, date))
    .sort(
      (a, b) => Number(a.done.includes(date)) - Number(b.done.includes(date)) || byPriority(a, b),
    )
    .map((t) => ({
      ...meta(t),
      time: t.time,
      length: t.minutes,
      done: t.done.includes(date),
      priority: t.priority,
      color: colors.get(t.list) || "jade",
    }));
  const habits = entries.flatMap((h) =>
    h.kind === "habit" && habitDue(h, date)
      ? [{ ...meta(h), symbol: h.symbol, done: h.days.includes(date) }]
      : [],
  );
  return {
    date,
    today,
    zone: prefs.zone,
    military: prefs.military,
    focus: prefs.focus,
    monday: prefs.monday,
    rest: prefs.rest,
    schedule,
    tasks,
    habits,
  };
}
export function checkedRecord(e: Entry, date: string, today: string, done: boolean) {
  if (e.kind === "task" && occurs(e, date))
    return {
      ...e,
      done: done ? [...new Set([...e.done, date])] : e.done.filter((d) => d !== date),
    };
  if (e.kind === "habit" && date <= today && habitDue(e, date))
    return {
      ...e,
      days: done ? [...new Set([...e.days, date])] : e.days.filter((d) => d !== date),
    };
  return null;
}
export const desktopRange = (today: string) => [addDays(today, -31), addDays(today, 31)] as const;
