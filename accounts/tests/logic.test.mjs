import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "../../distribution/node_modules/esbuild/lib/main.js";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
await build({
  absWorkingDir: root,
  stdin: {
    contents: `
    export * from "./src/records.mjs";
    export * from "../daymark/lib/model";
    export {starter} from "../daymark/lib/starter";
    export {protectedStore} from "./src/store.mjs";
    `,
    resolveDir: root,
  },
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: "work/logic.mjs",
  define: { __DAYMARK_TESTING__: "false", __DAYMARK_TARGET__: '"pages"' },
});
const {
  makeItem,
  makeHabit,
  put,
  remove,
  starter,
  fromEntries,
  collect,
  mergePlan,
  afterCommit,
  protectedStore,
} = await import("../work/logic.mjs");
const task = makeItem("task", "2027-01-01", { title: "Groceries" });
const habit = makeHabit("Read", "sun", "2027-01-01");
const original = fromEntries([...starter("", false), task, habit]);
const edits = (...ops) => collect(Object.create(null), original, ops);
const version = (...ops) => mergePlan(original, edits(...ops)).records;
test("Separate fields and independent check-ins made on two devices survive", () => {
  const local = edits(put({ ...task, title: "Market" }), put({ ...habit, days: ["2027-01-01"] }));
  const other = version(put({ ...task, minutes: 90 }), put({ ...habit, days: ["2027-01-02"] }));
  const { records, recovered } = mergePlan(other, local);
  assert.equal(records[task.id].title, "Market");
  assert.equal(records[task.id].minutes, 90);
  assert.deepEqual(records[habit.id].days.sort(), ["2027-01-01", "2027-01-02"]);
  assert.equal(recovered, false);
});
test("Same text conflicts and edit-versus-delete preserve a copy. Retrying is idempotent", () => {
  const local = edits(put({ ...task, title: "Home" }));
  const other = version(put({ ...task, title: "Work" }));
  const a = mergePlan(other, local);
  assert.equal(a.recovered, true);
  assert.equal(a.records[task.id].title, "Home");
  assert.equal(a.records[local[task.id].alternative].title, "Work");
  assert.deepEqual(mergePlan(a.records, local).records, a.records);
  const b = mergePlan(version(remove(task.id)), local);
  assert.equal(b.records[task.id], undefined);
  assert.equal(b.records[local[task.id].alternative].title, "Home");
  const c = mergePlan(other, edits(remove(task.id)));
  assert.equal(c.records[task.id], undefined);
  assert.ok(Object.values(c.records).some((item) => item.title === "Work"));
});
test("Edits made while a save is in flight preserve another device's changed fields", () => {
  const first = { ...task, title: "One" };
  const sent = edits(put(first));
  const pending = collect(sent, original, [put({ ...first, title: "Two" })]);
  const result = mergePlan(version(put({ ...task, minutes: 100 })), sent);
  const rest = afterCommit(pending, sent, result);
  assert.equal(rest[task.id].value.minutes, 100);
  assert.equal(rest[task.id].value.title, "Two");
  assert.equal(rest[task.id].base.title, "One");
});
test("Corrupt entries, duplicate IDs and reserved keys stop the write", () => {
  for (const input of [
    { ...task, id: "__proto__" },
    { ...task, title: "" },
    { ...task, badField: "newer-format" },
  ]) {
    assert.throws(() => edits(put(input)));
  }
  assert.throws(() => fromEntries([...Object.values(original), task]));
  assert.throws(() => edits(remove("prefs")));
  assert.throws(() => fromEntries([]));
  assert.throws(() => edits(remove("constructor")));
});
test("Account planner never serializes to guest localStorage", () => {
  let writes = 0;
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      setItem() {
        writes++;
      },
    },
    configurable: true,
  });
  const store = protectedStore({
    remote: { uid: "sample" },
    row: { vault: "a".repeat(32), revision: 1 },
    records: original,
  });
  store.emit("Synced");
  assert.equal(writes, 0);
  assert.equal(store.user, null);
  assert.equal(store.current(task.id).title, "Groceries");
  assert.throws(() => store.apply([put(task)]));
  delete globalThis.localStorage;
});
