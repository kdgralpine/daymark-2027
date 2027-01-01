import { addDays, asDate, hhmm, iso } from "./dates";
import { day, makeItem, type Item, type List } from "./model";
export type QuickPart = Partial<
  Pick<Item, "date" | "time" | "minutes" | "repeat" | "priority" | "list">
> & { title: string };

export function parseQuick(input: string, anchor: string, lists: List[]): QuickPart {
  let s = " " + input.trim() + " ";
  const out: QuickPart = { title: "" };
  const takeMatch = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = s.match(re);
    if (m) {
      fn(m);
      s = s.replace(m[0], " ");
    }
  };
  takeMatch(/\s+(?:on\s+)?(today|tomorrow|tmr|tonight)\b/i, (m) => {
    out.date = addDays(anchor, /tomorrow|tmr/i.test(m[1]) ? 1 : 0);
    if (m[1].toLowerCase() === "tonight") out.time = "19:00";
  });
  takeMatch(/\s+(?:on\s+)?(20\d\d-\d\d-\d\d)\b/i, (m) => {
    if (day.safeParse(m[1]).success) out.date = m[1];
  });
  takeMatch(
    /\s+(?:on\s+)?(next\s+)?(sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)\b/i,
    (m) => {
      const wd = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(
        m[2].toLowerCase().slice(0, 3),
      );
      const delta = (wd - asDate(anchor).getDay() + 7) % 7;
      out.date = addDays(anchor, delta || 7);
    },
  );
  takeMatch(
    /\s+(?:on\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?\b/i,
    (m) => {
      const month = [
        "jan",
        "feb",
        "mar",
        "apr",
        "may",
        "jun",
        "jul",
        "aug",
        "sep",
        "oct",
        "nov",
        "dec",
      ].indexOf(m[1].toLowerCase().slice(0, 3));
      const d = new Date(+(m[3] || anchor.slice(0, 4)), month, +m[2], 12);
      if (d.getMonth() === month) out.date = iso(d);
    },
  );
  takeMatch(
    /\s+(?:(?:at|@)\s*)?(?:(0?[1-9]|1[0-2])(?::([0-5]\d))?\s*(am|pm)|([01]?\d|2[0-3]):([0-5]\d)|(noon|midnight))\b/i,
    (m) => {
      out.time = m[6]
        ? m[6].toLowerCase() === "noon"
          ? "12:00"
          : "00:00"
        : m[4]
          ? hhmm(+m[4] * 60 + Number(m[5]))
          : hhmm(((+m[1] % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0)) * 60 + Number(m[2] || 0));
    },
  );
  takeMatch(/\s+(?:for\s+)?(\d{1,3})\s*(min(?:utes?)?|m|h(?:ours?|rs?)?)\b/i, (m) => {
    out.minutes = Math.max(
      1,
      Math.min(1440, Number(m[1]) * (m[2].toLowerCase()[0] === "h" ? 60 : 1)),
    );
  });
  takeMatch(/\s+!(high|medium|low|1|2|3)\b/i, (m) => {
    out.priority = /high|1/i.test(m[1]) ? 2 : /medium|2/i.test(m[1]) ? 1 : 0;
  });
  takeMatch(/\s+(every day|every week|daily|weekdays|weekly|monthly|yearly)\b/i, (m) => {
    const v = m[1].toLowerCase();
    out.repeat =
      v === "every day" ? "daily" : v === "every week" ? "weekly" : (v as Item["repeat"]);
  });
  for (const l of lists) {
    const marker = "#" + l.title.toLowerCase();
    const start = s.toLowerCase().indexOf(" " + marker + " ");
    if (start >= 0) {
      out.list = l.id;
      s = s.slice(0, start + 1) + s.slice(start + 1 + marker.length);
      break;
    }
  }
  out.title = s.trim().replace(/\s+/g, " ");
  return out;
}
export function splitOccurrence(it: Item, date: string, changes: Partial<Item>) {
  const edited = makeItem(it.kind, date, {
    ...it,
    ...changes,
    id: crypto.randomUUID(),
    repeat: "none",
    date: changes.date ?? date,
    until: "",
    done: changes.done ?? (it.done.includes(date) ? [date] : []),
    skip: [],
  });
  delete edited.source;
  delete edited.imported;
  return [{ ...it, skip: [...new Set([...it.skip, date])] }, edited];
}
