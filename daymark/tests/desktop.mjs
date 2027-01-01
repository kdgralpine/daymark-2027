// Offline Worker integration test. The database, identity, provider responses and all keys are local fixtures.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import assert from "node:assert/strict";
const bundle = await build({
  stdin: {
    contents:
      'import {GET, POST} from "./app/api/desktop/route";export default {fetch(req){return (req.method==="GET"?GET:POST)(req)}}',
    resolveDir: process.cwd(),
    loader: "ts",
  },
  format: "esm",
  platform: "browser",
  bundle: true,
  write: false,
  external: ["cloudflare:workers"],
  plugins: [
    {
      name: "synthetic-test-user",
      setup(b) {
        b.onResolve({ filter: /app\/chatgpt-auth$/ }, () => ({
          path: "only-for-unit-tests",
          namespace: "localtest",
        }));
        b.onLoad({ filter: /.*/, namespace: "localtest" }, () => ({
          contents: 'export async function getChatGPTUser(){return {userId:"test-user"}}',
        }));
      },
    },
  ],
});

const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: "2025-02-01",
    d1Databases: ["DB"],
  }),
);
const key = randomBytes(32).toString("hex");
const endpoint = "http://localhost/api/desktop";
async function run(data, status = 200, auth = key) {
  const headers =
    auth === "web"
      ? { Origin: "http://localhost", "X-Daymark-Account": "test-user" }
      : { "X-Daymark-Link": auth };
  const response = await mf.dispatchFetch(endpoint, {
    method: data ? "POST" : "GET",
    headers: { ...headers, "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await response.json();
  assert.equal(
    response.status,
    status,
    JSON.stringify({ expected: status, actual: response.status, error: result.error }),
  );
  return result;
}
try {
  const db = await mf.getD1Database("DB");
  for (const name of fs
    .readdirSync("drizzle")
    .filter((s) => s.endsWith(".sql"))
    .sort()) {
    for (const sql of fs
      .readFileSync("drizzle/" + name, "utf8")
      .split("--> statement-breakpoint"))
      if (sql.trim()) await db.prepare(sql.trim()).run();
  }
  const date = new Date().toISOString().slice(0, 10);
  const dayBefore = new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10);
  const base = {
    kind: "task",
    id: "test-23",
    title: "Private task",
    date,
    time: "11:45",
    minutes: 45,
    priority: 1,
    done: [],
    skip: [],
    repeat: "none",
    until: "",
    list: "personal",
    steps: [],
    notes: "NEVER",
    location: "NEVER",
    reminder: 10,
    url: "https://example.org/NEVER",
  };
  const habit = {
    kind: "habit",
    title: "Private habit",
    id: "habit-43",
    since: dayBefore,
    symbol: "water",
    weekdays: [1, 2, 3, 4, 5, 6, 0],
    days: [],
  };
  const shift = {
    ...base,
    date: dayBefore,
    id: "test-10",
    kind: "event",
    title: "Private shift",
    source: "w2w",
    time: "21:00",
    minutes: 480,
  };
  for (const value of [base, habit, shift])
    await db
      .prepare("INSERT INTO records(owner,key,payload) VALUES(?,?,?)")
      .bind("test-user", value.id, JSON.stringify(value))
      .run();
  await db
    .prepare("INSERT INTO records(owner,key,payload) VALUES(?,?,?)")
    .bind("another", "other-id", JSON.stringify({ ...base, title: "NEVER" }))
    .run();
  assert.equal((await run(undefined, 200, "web")).state, "off");
  await run({ action: "view" }, 403);
  const pair = await run({ action: "enroll" });
  assert.equal(pair.state, "pending");
  assert.equal(pair.code.length, 8);
  assert.equal((await run({ action: "view", reveal: true })).state, "pending");
  assert.equal((await run({ action: "allow", code: pair.code }, 200, "web")).state, "linked");
  await run({ action: "view", reveal: true }, 403, randomBytes(32).toString("hex"));
  const hidden = await run({ action: "view" });
  assert(!JSON.stringify(hidden).match(/Private|NEVER|test-user|test-23|habit-43/));
  assert.equal(hidden.schedule[0].carry, true);
  assert.equal(hidden.schedule[0].length, 300);
  const visible = await run({ action: "view", reveal: true });
  assert(!JSON.stringify(visible).includes("NEVER"));
  assert.equal(visible.tasks[0].title, base.title);
  assert.equal(visible.schedule[0].title, shift.title);
  assert.equal(visible.habits[0].title, habit.title);
  for (const rev of [hidden.tasks[0].rev, hidden.habits[0].rev]) {
    const check = { action: "check", date, done: true, rev };
    const ack = await run(check);
    assert(ack.rev > rev);
    await run(check, 409);
  }
  assert((await run({ action: "view" })).tasks[0].done);
  assert((await run({ action: "view" })).habits[0].done);
  await run({ action: "check", date, done: true, rev: hidden.schedule[0].rev }, 409);
  await run({ action: "check", date, done: true, rev: 4 }, 409);
  await run(
    {
      action: "view",
      date: new Date(Date.parse(date) + 86400000 * 32).toISOString().slice(0, 10),
    },
    400,
  );
  assert.equal((await run({ action: "revoke", code: pair.code }, 200, "web")).state, "off");
  await run({ action: "view", reveal: true }, 403);
  console.log(
    "PASS wallpaper enrollment, owner approval, hidden fields, overnight carry, task and habit edits, stale revisions, date boundaries, account separation and revocation.",
  );
} finally {
  await mf.dispose();
}
