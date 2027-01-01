import { addDays, minutes, occurs, span, isShift } from "./dates";
import type { Item } from "./model";
export { isShift };
export const overnight = (it: Item) =>
  !!(it.kind === "event" && it.time && minutes(it.time) + it.minutes > 1440);
export const continuing = (it: Item, d: string) => overnight(it) && occurs(it, addDays(d, -1));
export type Slot = {
  item: Item;
  day: string;
  start: number;
  end: number;
  carry: boolean;
  following: boolean;
};
export function daySlots(items: Item[], d: string): Slot[] {
  const result: Slot[] = [];
  const prev = addDays(d, -1);
  for (const it of items) {
    if (!it.time || (it.kind === "task" && it.done.includes(d))) continue;
    const at = minutes(it.time),
      end = at + it.minutes;
    if (occurs(it, d))
      result.push({
        item: it,
        day: d,
        start: at,
        end: Math.min(end, 1440),
        carry: false,
        following: end > 1440,
      });
    if (continuing(it, d))
      result.push({
        item: it,
        day: prev,
        start: 0,
        end: end - 1440,
        carry: true,
        following: false,
      });
  }
  return result.sort((a, b) => a.start - b.start);
}
export const busyMinutes = (entries: Slot[]) => {
  let sum = 0,
    end = 0;
  for (const e of entries) {
    sum += Math.max(0, e.end - Math.max(e.start, end));
    end = Math.max(end, e.end);
  }
  return sum;
};
export const overlaps = (a: Slot, b: Slot) =>
  a.item.id !== b.item.id && a.start < b.end && b.start < a.end;
export function conflictsOn(items: Item[], item: Item, d: string) {
  const others = items.filter((i) => i.id !== item.id);
  const result = new Map<string, Item>();
  const candidate = { ...item, date: d, repeat: "none" as const, skip: [], until: "" };
  for (const date of [d, ...(overnight(candidate) ? [addDays(d, 1)] : [])]) {
    const test = daySlots([candidate], date)[0];
    if (!test) continue;
    for (const b of daySlots(others, date)) if (overlaps(test, b)) result.set(b.item.id, b.item);
  }
  return [...result.values()];
}
export function weekOfShifts(items: Item[], start: string) {
  const shiftItems = items.filter(isShift);
  const days = span(start, 7).map((d) => {
    const slots = daySlots(shiftItems, d);
    return { date: d, slots, minutes: busyMinutes(slots) };
  });
  return {
    days,
    total: days.reduce((n, d) => n + d.minutes, 0),
    count: days.reduce((n, d) => n + d.slots.filter((s) => !s.carry).length, 0),
  };
}
