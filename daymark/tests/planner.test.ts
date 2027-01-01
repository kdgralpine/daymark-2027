import test from "node:test";
import assert from "node:assert/strict";
import { defaultPrefs, makeItem, initialLists, makeHabit, isItem } from "../lib/model";
import {
  gridMonth,
  weekStart,
  span,
  addMonths,
  planDay,
  occurs,
  instant,
  zoned,
  streak,
} from "../lib/dates";
import { parseCalendar, compareImport } from "../lib/import";
import { calendarText, planBrief } from "../lib/export";
import { normalizeLink } from "../lib/feeds";
import { parseQuick, splitOccurrence } from "../lib/quick";
import { mergeFields } from "../lib/sync";
import { encryptedBackup, newBackupKey, openBackup, previewBackup } from "../lib/backup";

const prefs = defaultPrefs("", "America/Denver");
const date = "2027-01-01";
const ics = (body: string) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", body.trim(), "END:VCALENDAR"]
    .join("\n")
    .replaceAll("\n", "\r\n");
test("Encrypted backup restores private entries, drops samples, and rejects wrong keys and damaged files", async () => {
  const entry = makeItem("task", date, { title: "Entry 🏔️", notes: "Sample private text" });
  const sampleEntry = makeItem("event", date, { title: "Sample event", sample: true });
  const key = newBackupKey();
  const json = await encryptedBackup([prefs, entry, sampleEntry], key);
  assert.ok(!json.includes(entry.notes) && !json.includes(key));
  const envelope = JSON.parse(json);
  assert.deepEqual(await openBackup(envelope, key), [prefs, entry]);
  await assert.rejects(openBackup(envelope, newBackupKey()));
  await assert.rejects(openBackup(envelope, key.replace("DMB1-", "DM1-")));
  await assert.rejects(openBackup({ ...envelope, vault: "0".repeat(32) }, key));
  await assert.rejects(openBackup({ ...envelope, sealed: envelope.sealed.slice(0, -4) }, key));
  assert.throws(() => previewBackup({ format: "daymark-v1", entries: [entry, entry] }));
  assert.throws(() =>
    previewBackup({ format: "daymark-v1", entries: [{ ...entry, id: "__proto__" }] }),
  );
});
const sample = ics(
  "BEGIN:VEVENT\nUID:assignment-142\nSUMMARY:Proposal\\, first draft\nDTSTART:20270101T190000Z\nDTEND:20270101T190000Z\nURL:https://school.instructure.com/courses/33/assignments/42\nEND:VEVENT",
);
test("Each 2027 date appears once in its month for Sunday and Monday starts", () => {
  for (const monday of [true, false]) {
    const days: string[] = [];
    for (let i = 0; i < 12; i++) {
      const d = addMonths(date, i);
      const row = gridMonth(d, monday);
      assert.equal(row.length % 7, 0);
      assert.equal(weekStart(row[0], monday), row[0]);
      days.push(...row.filter((x) => x.slice(0, 7) === d.slice(0, 7)));
    }
    assert.deepEqual(days, span(date, 365));
  }
});
test("Spring and fall time changes use the planner zone", () => {
  assert.deepEqual(zoned(new Date(instant("2027-03-14", "09:30", prefs.zone)), prefs.zone), {
    date: "2027-03-14",
    time: "09:30",
  });
  assert.equal(
    (instant("2027-03-14", "09:30", prefs.zone) - instant("2027-03-13", "09:30", prefs.zone)) /
      3600000,
    23,
  );
  assert.equal(
    (instant("2027-11-07", "09:30", prefs.zone) - instant("2027-11-06", "09:30", prefs.zone)) /
      3600000,
    25,
  );
});
test("Repeating tasks can be rescheduled once without moving the series", () => {
  const task = makeItem("task", "2027-01-01", {
    title: "Plan",
    repeat: "weekly",
    until: "2027-01-16",
  });
  const [original, instance] = splitOccurrence(task, "2027-01-08", {
    date: "2027-01-09",
    time: "14:00",
  });
  assert(
    !occurs(original, "2027-01-08") &&
      occurs(original, "2027-01-15") &&
      !occurs(original, "2027-01-22"),
  );
  assert(occurs(instance, "2027-01-09") && !occurs(instance, "2027-01-16"));
  assert.equal(instance.time, "14:00");
});
test("Planner respects occupied slots and keeps overflow untimed", () => {
  const items = [
    makeItem("event", date, { title: "Class", time: "08:20", minutes: 40 }),
    makeItem("event", date, { title: "Standup", time: "09:20", minutes: 10 }),
    makeItem("task", date, { title: "Brief", minutes: 10, id: "brief" }),
    makeItem("task", date, { title: "Big task", minutes: 30, id: "task", priority: 2 }),
    makeItem("task", date, { title: "Longer", minutes: 75, id: "long", priority: 1 }),
  ];
  const result = planDay(items, date, ["brief", "task", "long"], {
    start: "08:00",
    end: "10:00",
  });
  assert.deepEqual(
    result.map((x) => [x.item.id, x.time]),
    [
      ["task", "09:30"],
      ["long", ""],
      ["brief", "08:00"],
    ],
  );
  assert.equal(planDay(items, date, ["brief"], prefs, { date, time: "09:41" })[0].time, "09:45");
});
test("Quick capture separates title, time, date, calendar, priority and estimate", () => {
  assert.deepEqual(
    parseQuick("Study tomorrow at 4pm for 45m #School !high", date, initialLists),
    {
      title: "Study",
      date: "2027-01-02",
      time: "16:00",
      minutes: 45,
      list: "school",
      priority: 2,
    },
  );
});
test("Habit streak skips rest days and preserves an unfinished today", () => {
  const habit = {
    ...makeHabit("Stretch", "move", date),
    weekdays: [1, 2, 3, 4, 5],
    days: ["2027-01-01", "2027-01-04"],
  };
  assert.equal(streak(habit, "2027-01-05"), 2);
  assert.equal(streak(habit, "2027-01-06"), 0);
});
test("Concurrent edits retain independent changes", () => {
  const a = makeItem("task", date, { title: "Read" }),
    b = { ...a, done: [date] },
    c = { ...a, title: "Read textbook" };
  assert.deepEqual(mergeFields(a, b, c), { ...c, done: [date] });
});
test("Canvas deadline upsert, time conversion, completion and deduplication", async () => {
  const batch = await parseCalendar(sample, "canvas", prefs, true);
  assert.equal(batch.items[0].title, "Proposal, first draft");
  assert.equal(batch.items[0].time, "12:00");
  assert.equal(batch.items[0].kind, "task");
  assert.equal(compareImport(batch, "canvas", batch.items, true).ops.length, 0);
  const updated = await parseCalendar(
    sample.replaceAll("20270101", "20270103"),
    "canvas",
    prefs,
    true,
  );
  const report = compareImport(updated, "canvas", [{ ...batch.items[0], done: [date] }], true);
  assert.equal(report.changed, 1);
  assert.equal(report.added, 0);
  const changed = report.ops[0].value;
  assert(changed && isItem(changed));
  assert.deepEqual(changed.done, ["2027-01-03"]);
  assert.equal(
    compareImport({ ...batch, items: [], skipped: 1 }, "canvas", batch.items, true).removed,
    0,
  );
});
test("Teams series imports with exceptions, link and canceled event", async () => {
  const batch = await parseCalendar(
    ics(
      "BEGIN:VEVENT\nUID:teamMeeting\nSUMMARY:Project\nDTSTART;TZID=America/New_York:20270111T110000\nDTEND;TZID=America/New_York:20270111T120000\nRRULE:FREQ=WEEKLY;COUNT=4\nEXDATE;TZID=America/New_York:20270118T110000\nDESCRIPTION:Join https://teams.microsoft.com/l/meetup-join/thing\nEND:VEVENT\nBEGIN:VEVENT\nUID:teamMeeting\nRECURRENCE-ID;TZID=America/New_York:20270125T110000\nDTSTART;TZID=America/New_York:20270125T160000\nDTEND;TZID=America/New_York:20270125T170000\nSUMMARY:Project moved\nEND:VEVENT\nBEGIN:VEVENT\nUID:cancelled\nSTATUS:CANCELLED\nEND:VEVENT",
    ),
    "teams",
    prefs,
    true,
  );
  assert.equal(batch.cancelled.length, 1);
  assert.deepEqual(
    batch.items.map((i) => [i.date, i.time, i.minutes]),
    [
      ["2027-01-11", "09:00", 60],
      ["2027-01-25", "14:00", 60],
      ["2027-02-01", "09:00", 60],
    ],
  );
  assert.equal(batch.items[0].url, "https://teams.microsoft.com/l/meetup-join/thing");
});
test("Export to Apple Calendar round-trips UTC times, UTF-8 text and alarms", async () => {
  const item = makeItem("event", date, {
    title: "🍒".repeat(40) + " · Swim, then lunch",
    minutes: 45,
    time: "17:00",
    location: "Field; trip",
    notes: "A\nB",
  });
  const data = calendarText([item], date, date, prefs);
  assert.match(data.text, /TRIGGER:-PT15M/);
  assert(data.text.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
  const parsed = await parseCalendar(data.text, "file", prefs);
  assert.equal(parsed.items[0].title, item.title);
  assert.equal(parsed.items[0].time, "17:00");
  assert.equal(parsed.items[0].location, item.location);
});
test("Exports and briefs omit sample data and private fields", () => {
  const it = makeItem("task", date, {
    title: "Private",
    notes: "do not share",
    url: "https://example.com/private",
  });
  assert(!planBrief([it], date, prefs).includes("do not share"));
  assert(!planBrief([it], date, prefs).includes("example.com"));
  assert(!calendarText([{ ...it, sample: true }], date, date, prefs).count);
});
test("Feed hosts and URL types are restricted to known provider calendars", () => {
  assert.equal(
    normalizeLink("canvas", "webcal://demo.instructure.com/feeds/calendars/user_123.ics"),
    "https://demo.instructure.com/feeds/calendars/user_123.ics",
  );
  assert.equal(
    normalizeLink("teams", "https://outlook.office365.com/owa/calendar/62/7/calendar.ics"),
    "https://outlook.office365.com/owa/calendar/62/7/calendar.ics",
  );
  assert.throws(() => normalizeLink("canvas", "https://calendar.example.org/public.ics"));
  assert.throws(() => normalizeLink("teams", "http://outlook.office.com/owa/calendar/test.ics"));
});

import { continuing, weekOfShifts, conflictsOn } from "../lib/shifts";
import { checkInCalendar } from "../lib/export";
test("WhenToWork VCAL shifts import, split on week boundary, and block the next morning", async () => {
  const vcal = [
    "BEGIN:VCALENDAR",
    "VERSION:1.0",
    "BEGIN:VEVENT",
    "SUMMARY;ENCODING=QUOTED-PRINTABLE:Front=20desk",
    "DTSTART:20270103T220000",
    "DTEND:20270104T060000",
    "AALARM:20270103T210000",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const batch = await parseCalendar(vcal, "w2w", prefs);
  const shift = batch.items[0];
  assert.equal(shift.title, "Front desk");
  assert.equal(shift.list, "work");
  assert.equal(shift.minutes, 480);
  assert.equal(weekOfShifts([shift], "2026-12-28").total, 120);
  assert.equal(weekOfShifts([shift], "2027-01-04").total, 360);
  assert(continuing(shift, "2027-01-04"));
  const task = makeItem("task", "2027-01-04", { title: "Plan school", id: "plan" });
  const alarm = makeItem("event", "2027-01-04", { title: "Gym", time: "05:30" });
  assert.equal(conflictsOn([shift], alarm, alarm.date)[0].id, shift.id);
  assert.equal(conflictsOn([alarm], shift, shift.date)[0].id, alarm.id);
  assert.equal(
    planDay([shift, task], task.date, ["plan"], { start: "04:30", end: "09:00" })[0].time,
    "06:00",
  );
});
test("W2W uses the private Google Calendar feed and skips the public URL", () => {
  const feed =
    "https://calendar.google.com/calendar/ical/work%40group.calendar.google.com/private-abc123/basic.ics";
  assert.equal(normalizeLink("w2w", feed), feed);
  assert.throws(() => normalizeLink("w2w", feed.replace("private-abc123", "public")));
});
test("Daily check-in export ends December 31 and follows local time", async () => {
  const text = checkInCalendar("2027-01-01", "08:00", "20:00", "https://example.org/");
  const parsed = await parseCalendar(text, "file", prefs);
  assert.equal(parsed.items.length, 730);
  assert.equal(parsed.items.at(-1)?.time, "20:00");
  assert.equal(parsed.items.at(-1)?.date, "2027-12-31");
});

import { effectiveReminder, leaveBy, freeWindows } from "../lib/dates";
test("A shift protects travel time on both days in planning, handoffs and Calendar alerts", () => {
  const settings = { ...prefs, start: "00:00", end: "23:59", commute: 40 };
  const late = makeItem("event", date, {
    title: "Night desk",
    time: "22:00",
    minutes: 510,
    shift: true,
  });
  const next = "2027-01-02";
  const study = makeItem("task", next, { title: "Biology", minutes: 30 });
  const items = [late, study];
  assert.equal(effectiveReminder(late, settings), 40);
  assert.equal(effectiveReminder({ ...late, reminder: -1 }, settings), -1);
  assert.equal(effectiveReminder({ ...late, reminder: 60 }, settings), 60);
  assert.equal(leaveBy(late, settings), "Leave by 9:20 PM");
  assert.equal(freeWindows(items, date, settings)[0].end, "21:20");
  assert.equal(freeWindows(items, next, settings)[0].start, "07:10");
  assert.equal(planDay(items, next, [study.id], settings)[0].time, "07:10");
  const brief = planBrief(items, next, settings);
  assert.match(brief, /Until 6:30 AM · Night desk \(from yesterday\)/);
  assert.match(brief, /7:10 AM/);
  assert.match(calendarText(items, date, date, settings).text, /TRIGGER:-PT40M/);
  assert.equal(weekOfShifts(items, weekStart(date)).total, 510);
  const early = { ...late, date: next, time: "00:10", minutes: 300 };
  assert.equal(freeWindows([early], date, settings)[0].end, "23:30");
  assert.equal(leaveBy(early, settings), "Leave by 11:30 PM the night before");
  assert.equal(freeWindows([early], next, settings)[0].start, "05:50");
});
test("Spring and fall W2W shifts keep their wall clock endpoints through import and iCloud export", async () => {
  for (const [start, end, day] of [
    ["20270314T050000Z", "20270314T120000Z", "2027-03-13"],
    ["20271107T040000Z", "20271107T130000Z", "2027-11-06"],
  ]) {
    const batch = await parseCalendar(
      ics(
        "BEGIN:VEVENT\nUID:test-shift\nSUMMARY:Night desk\nDTSTART:" +
          start +
          "\nDTEND:" +
          end +
          "\nEND:VEVENT",
      ),
      "w2w",
      prefs,
      true,
    );
    assert.equal(batch.items[0].date, day);
    assert.equal(batch.items[0].time, "22:00");
    assert.equal(batch.items[0].minutes, 480);
    const result = calendarText(batch.items, day, day, prefs).text;
    assert(result.includes("DTSTART:" + start));
    assert(result.includes("DTEND:" + end));
  }
});
test("Available windows use the busy union and skip finished tasks", () => {
  const items = [
    makeItem("event", date, { time: "08:15", minutes: 60 }),
    makeItem("event", date, { time: "08:20", minutes: 15 }),
    makeItem("task", date, { time: "09:15", minutes: 30, done: [date] }),
    makeItem("event", date, { time: "09:50", minutes: 90 }),
  ];
  assert.deepEqual(
    freeWindows(items, date, { start: "08:00", end: "10:00" }, { date, time: "08:05" }),
    [
      { start: "08:05", end: "08:15", minutes: 10 },
      { start: "09:15", end: "09:50", minutes: 35 },
    ],
  );
});
