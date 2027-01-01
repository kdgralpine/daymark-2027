import { z } from "zod";

export const key = z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/);
export const day = z
  .string()
  .regex(/^(19|20|21)\d{2}-\d\d-\d\d$/)
  .refine((s) => {
    const d = new Date(s + "T12:00:00Z");
    return !isNaN(+d) && d.toISOString().slice(0, 10) === s;
  });
export const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const optionalTime = z.union([clock, z.literal("")]);
export const colors = ["jade", "orange", "violet", "blue", "rose", "lemon", "gray"] as const;
export const sources = ["canvas", "teams", "w2w", "file"] as const;
export type Source = (typeof sources)[number];
export const sourceName = {
  canvas: "Canvas",
  teams: "Microsoft Teams",
  w2w: "WhenToWork",
  file: "Calendar file",
  planner: "Daymark",
};
export const habitIcons = [
  "read",
  "water",
  "move",
  "mind",
  "sleep",
  "run",
  "music",
  "study",
  "heart",
  "sun",
  "food",
  "art",
] as const;
export const repeats = {
  none: "Never",
  daily: "Daily",
  weekdays: "Weekdays",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
} as const;
export const reminders = [
  [-1, "No reminder"],
  [0, "At start"],
  [5, "5 minutes before"],
  [10, "10 minutes before"],
  [15, "15 minutes before"],
  [30, "30 minutes before"],
  [60, "1 hour before"],
  [1440, "1 day before"],
] as const;
export const safeUrl = (s: string) => {
  try {
    const parsed = new URL(s);
    return ["https:", "http:"].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
};
const link = z
  .string()
  .max(2048)
  .refine((s) => !s || safeUrl(s));
export const titleSchema = z.string().trim().min(1).max(256);
const base = { id: key, sample: z.boolean().optional() };
const caption = { ...base, title: titleSchema };
const days = z.array(day).max(4000);
const steps = z.array(z.object({ title: titleSchema, done: z.boolean() })).max(75);
const itemFields = {
  ...caption,
  date: day,
  time: optionalTime,
  minutes: z.number().int().min(1).max(1440),
  list: key,
  priority: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  repeat: z.enum(["none", "daily", "weekdays", "weekly", "monthly", "yearly"]),
  until: z.union([day, z.literal("")]),
  done: days,
  skip: days,
  steps,
  reminder: z.number().int().min(-1).max(10080),
  location: z.string().max(300),
  url: link,
  notes: z.string().max(12000),
  source: z.enum(sources).optional(),
  imported: z.string().max(128).optional(),
  endDate: day.optional(),
  shift: z.boolean().optional(),
};
export const taskSchema = z.object({ ...itemFields, kind: z.literal("task") });
export const eventSchema = z.object({ ...itemFields, kind: z.literal("event") });
const habitSchema = z.object({
  ...caption,
  kind: z.literal("habit"),
  symbol: z.enum(habitIcons),
  since: day,
  days,
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
});
const listSchema = z.object({ ...caption, kind: z.literal("list"), color: z.enum(colors) });
const noteSchema = z.object({
  ...caption,
  kind: z.literal("note"),
  date: day,
  body: z.string().max(20000),
  pinned: z.boolean(),
  updated: z.number(),
});
const goalSchema = z.object({
  ...caption,
  kind: z.literal("goal"),
  date: day,
  steps,
  list: key,
  notes: z.string().max(12000),
});
const updateSchema = z.object({
  ...caption,
  kind: z.literal("update"),
  created: z.number(),
  source: z.enum(["canvas", "teams", "w2w", "file", "planner"]),
  read: z.boolean(),
  detail: z.string().max(600),
  linked: key.optional(),
});
const sessionSchema = z.object({
  ...caption,
  kind: z.literal("session"),
  date: day,
  minutes: z.number().int().min(1).max(720),
  task: key.optional(),
  created: z.number(),
});
const prefsSchema = z.object({
  ...base,
  kind: z.literal("prefs"),
  id: z.literal("prefs"),
  name: z.string().trim().max(48),
  monday: z.boolean(),
  military: z.boolean(),
  start: clock,
  end: clock,
  focus: z.number().int().min(1).max(180),
  rest: z.number().int().min(1).max(60),
  reminder: z.number().int().min(-1).max(1440),
  commute: z.number().int().min(0).max(180).optional(),
  zone: z
    .string()
    .max(100)
    .refine((s) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: s });
        return true;
      } catch {
        return false;
      }
    }),
});
export const entrySchema = z.discriminatedUnion("kind", [
  taskSchema,
  eventSchema,
  habitSchema,
  listSchema,
  noteSchema,
  goalSchema,
  updateSchema,
  sessionSchema,
  prefsSchema,
]);
export type Entry = z.infer<typeof entrySchema>;
export type Item = z.infer<typeof taskSchema> | z.infer<typeof eventSchema>;
export type Habit = z.infer<typeof habitSchema>;
export type Goal = z.infer<typeof goalSchema>;
export type List = z.infer<typeof listSchema>;
export type Note = z.infer<typeof noteSchema>;
export type Update = z.infer<typeof updateSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Prefs = z.infer<typeof prefsSchema>;
export type Change = { id: string; seq: number; value: Entry | null };
export type Operation = { id: string; value: Entry | null };
export type Version = { seq: number; value: Entry | null };
export type Person = { id: string; name: string } | null;
export type Page =
  | "Today"
  | "Calendar"
  | "Tasks"
  | "Inbox"
  | "Habits"
  | "Goals"
  | "Notes"
  | "Focus"
  | "Work shifts"
  | "Connections"
  | "Settings";

export function uid() {
  return crypto.randomUUID();
}
export const initialLists: List[] = [
  { kind: "list", id: "personal", title: "Personal", color: "jade" },
  { kind: "list", id: "school", title: "School", color: "orange" },
  { kind: "list", id: "work", title: "Work", color: "violet" },
  { kind: "list", id: "health", title: "Health", color: "blue" },
];
export function defaultPrefs(
  name = "",
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): Prefs {
  return {
    id: "prefs",
    kind: "prefs",
    name: name.slice(0, 48),
    zone,
    monday: true,
    military: false,
    start: "08:00",
    end: "18:00",
    focus: 25,
    rest: 5,
    reminder: 15,
  };
}
export function makeItem(kind: Item["kind"], date: string, overrides: Partial<Item> = {}): Item {
  return {
    id: uid(),
    kind,
    date,
    time: "",
    title: "",
    minutes: kind === "task" ? 30 : 60,
    list: "personal",
    priority: 0,
    repeat: "none",
    until: "",
    done: [],
    skip: [],
    steps: [],
    reminder: kind === "task" ? -1 : 15,
    location: "",
    url: "",
    notes: "",
    ...overrides,
  } as Item;
}
export function makeHabit(title: string, symbol: Habit["symbol"], since: string): Habit {
  return {
    id: uid(),
    kind: "habit",
    title,
    symbol,
    since,
    days: [],
    weekdays: [0, 1, 2, 3, 4, 5, 6],
  };
}
export const addOrRemove = (xs: string[], s: string) =>
  xs.includes(s) ? xs.filter((x) => x !== s) : [...xs, s];
export const put = (value: Entry) => ({ id: value.id, value });
export const remove = (id: string) => ({ id, value: null });
export const isItem = (e: Entry): e is Item => e.kind === "task" || e.kind === "event";
export const validRecord = (e: Entry) =>
  (e.id === "prefs") === (e.kind === "prefs") &&
  !["constructor", "prototype", "__proto__"].includes(e.id) &&
  (!initialLists.some((l) => l.id === e.id) || e.kind === "list");
export function displayName(name: string) {
  return name.trim().split(/\s+/)[0].slice(0, 22);
}
