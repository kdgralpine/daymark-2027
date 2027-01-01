import assert from "node:assert/strict";
const base = "http://127.0.0.1:5173";
const login = await fetch(base + "/signin-with-chatgpt?return_to=/", { redirect: "manual" });
const cookies = login.headers
  .getSetCookie()
  .map((s) => s.split(";")[0])
  .join("; ");
assert(cookies);
async function rpc(method, params = {}, auth = true) {
  const r = await fetch(base + "/mcp", {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    headers: { "Content-Type": "application/json", ...(auth ? { Cookie: cookies } : {}) },
  });
  const res = await r.json();
  assert(res.result, JSON.stringify(res.error));
  return res.result;
}
assert((await rpc("server/discover")).supportedVersions.includes("2026-07-28"));
const tools = await rpc("tools/list");
assert.deepEqual(
  tools.tools.map((t) => t.name),
  ["read_plan", "add_to_plan", "set_task_done"],
);
const bad = await rpc(
  "tools/call",
  { name: "read_plan", arguments: { date: "2027-04-05" } },
  false,
);
assert(bad.isError);
const call = async (name, args) => {
  const res = await rpc("tools/call", { name, arguments: args });
  assert(!res.isError, res.content[0].text);
  return JSON.parse(res.content[0].text);
};
const args = {
  date: "2027-04-05",
  request_id: crypto.randomUUID(),
  title: "Test agent task",
  kind: "task",
  time: "08:30",
  calendar_id: "school",
};
const created = await call("add_to_plan", args);
const retained = await call("add_to_plan", args);
assert(retained.alreadySaved);
const plan = await call("read_plan", { date: args.date, days: 2 });
const item = plan.dates[0].items.find((i) => i.id === created.id);
assert(item);
assert.equal(item.calendar_id, "school");
assert(!("url" in item));
assert(!("notes" in item));
assert(!("location" in item));
const checked = await call("set_task_done", {
  id: item.id,
  revision: item.revision,
  date: args.date,
  done: true,
});
assert(checked.done);
const stale = await rpc("tools/call", {
  name: "set_task_done",
  arguments: { id: item.id, date: args.date, revision: item.revision, done: false },
});
assert(stale.isError);
const date = "2027-01-01";
const filtered = await call("read_plan", { date });
assert(!filtered.dates[0].items.some((i) => i.id.startsWith("example-")));
console.log(
  "PASS assistant discovery, identity check, date window, field privacy, idempotent creation, completion and stale edit rejection.",
);

const night = await call("add_to_plan", {
  request_id: crypto.randomUUID(),
  date: "2027-05-17",
  title: "Overnight time block",
  kind: "event",
  time: "23:30",
  minutes: 570,
});
const tomorrow = await call("read_plan", { date: "2027-05-18" });
const carry = tomorrow.dates[0].continuing_from_yesterday.find((i) => i.id === night.id);
assert.equal(carry.until, "09:00");
assert(!("location" in carry));
assert(!tomorrow.dates[0].free_windows.some((gap) => gap.start < "09:00"));
console.log("PASS overnight availability and privacy in read_plan.");
