import { addDays, forYear, iso } from "./dates";
import {
  defaultPrefs,
  initialLists,
  makeHabit,
  makeItem,
  type Entry,
  type Item,
  type Update,
} from "./model";

export function starter(name: string, includeSamples: boolean): Entry[] {
  const prefs = defaultPrefs(name);
  const entries: Entry[] = [prefs, ...initialLists];
  if (!includeSamples) return entries;
  const d = forYear(iso(new Date()));
  const date = (n = 0) => addDays(d, n);
  function item(
    id: string,
    kind: Item["kind"],
    title: string,
    list: string,
    time: string,
    minutes: number,
    n = 0,
    extras: Partial<Item> = {},
  ) {
    entries.push(
      makeItem(kind, date(n), {
        sample: true,
        title,
        list,
        time,
        minutes,
        id: "example-" + id,
        ...extras,
      }),
    );
  }
  item("walk", "event", "Morning walk", "personal", "08:00", 45, 0, { location: "Riverside Park" });
  item("studio", "event", "Design studio", "school", "10:00", 90, 0, {
    location: "Arts building, Room 204",
  });
  item("team", "event", "Project check-in", "work", "13:00", 45, 0, { location: "Microsoft Teams" });
  item("gym", "event", "Strength training", "health", "17:30", 60, 0, { location: "Fitness center" });
  item("club", "event", "Book club", "personal", "19:30", 60, 0, { location: "The Reading Room" });
  item("essay", "task", "Submit design proposal", "school", "", 45, 0, {
    priority: 2,
    steps: [
      { title: "Check references", done: true },
      { title: "Export final PDF", done: false },
      { title: "Upload to Canvas", done: false },
    ],
  });
  item("slides", "task", "Prepare slides for check-in", "work", "", 40, 0, { priority: 1 });
  item("groceries", "task", "Pick up groceries", "personal", "", 30, 0, {
    notes: "Oats, berries, coffee and fresh basil.",
  });
  item("read", "task", "Read chapter 4", "school", "", 25, 0, { done: [d] });
  item("shift", "event", "Evening shift", "work", "17:00", 300, 1, {
    shift: true,
    location: "Main desk",
  });
  item("yoga", "event", "Morning yoga", "health", "09:00", 45, 1);
  item("lunch", "event", "Lunch with Sam", "personal", "12:30", 60, 1);
  item("paper", "task", "Outline research paper", "school", "", 55, 1);
  item("prep", "task", "Plan the week", "personal", "", 20, 2);
  item("meet", "event", "Studio critique", "school", "10:30", 90, 3);
  item("standup", "event", "Team sync", "work", "11:00", 30, 4);
  item("call", "event", "Call home", "personal", "18:00", 30, 6);
  item("library", "event", "Library study session", "school", "14:00", 60, -1);
  item("run", "event", "Evening run", "health", "18:00", 30, -2);
  item("brief", "event", "Project review", "work", "09:00", 60, -2);
  item("market", "event", "Farmers market", "personal", "09:00", 45, -4);
  item("class", "event", "Typography workshop", "school", "14:30", 60, -4);
  item("brunch", "event", "Sunday brunch", "personal", "11:00", 60, -5);
  item("hike", "event", "Trail hike", "health", "10:00", 90, 8);
  item("crit", "task", "Turn in portfolio", "school", "", 45, 12, { priority: 2 });
  item("review", "event", "Quarterly review", "work", "13:30", 60, 14);
  const addHabit = (
    title: string,
    symbol: Parameters<typeof makeHabit>[1],
    id: string,
    days: number[],
  ) => {
    entries.push({
      ...makeHabit(title, symbol, date(-8)),
      id: "example-" + id,
      sample: true,
      days: days.map((x) => date(-x)),
    });
  };
  addHabit("Drink water", "water", "water", [0, 1, 2, 3, 4, 5]);
  addHabit("Move", "move", "move", [1, 2, 3]);
  addHabit("Read", "read", "books", [0, 1, 2, 3, 4, 5, 6, 7]);
  addHabit("Meditate", "mind", "mind", [1, 2]);
  const news = (
    title: string,
    source: Update["source"],
    detail: string,
    linked: string,
    offset: number,
  ) => {
    entries.push({
      id: "example-u" + offset,
      kind: "update",
      sample: true,
      created: Date.now() - offset * 60000,
      read: false,
      title,
      source,
      detail,
      linked: "example-" + linked,
    });
  };
  news(
    "Design proposal due",
    "canvas",
    "The design studio submission is on your task list.",
    "essay",
    12,
  );
  news("Project check-in moved", "teams", "The project meeting has a new start time.", "team", 45);
  entries.push({
    kind: "note",
    id: "example-note",
    sample: true,
    title: "Studio ideas",
    body: "Collect three examples of hand lettering.\nStudy how the colors change in the evening light.\nTry a smaller type scale on the cover.",
    date: d,
    pinned: true,
    updated: Date.now(),
  });
  entries.push({
    kind: "goal",
    id: "example-goal",
    sample: true,
    title: "Build my portfolio",
    date: "2027-12-31",
    list: "school",
    notes: "A collection of work I would be proud to show.",
    steps: [
      "Choose six projects",
      "Write the case studies",
      "Share a first draft",
      "Publish the collection",
    ].map((title, i) => ({ title, done: i === 0 })),
  });
  return entries;
}
