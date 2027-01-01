// Offline Worker integration test. The database, identity, provider responses and all keys are local fixtures.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import assert from "node:assert/strict";
const bundle = await build({
  stdin: {
    contents:
      'import {GET, POST} from "./app/api/feeds/route";import {POST as desktop} from "./app/api/desktop/route";export default {fetch(req){return req.url.endsWith("/desktop")?desktop(req):(req.method==="GET"?GET:POST)(req)}}',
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
const forms = {
  w2w: "https://calendar.google.com/calendar/ical/demo%40group.calendar.google.com/private-fixture-01/basic.ics",
  canvas: "https://course.instructure.com/feeds/calendars/fixture-02.ics",
  teams: "https://outlook.office365.com/owa/calendar/fixture-03@invalid/calendar.ics",
};
let callCount = 0,
  pauseNext = false,
  release,
  markReady;
let update = 1,
  lastRequest = "";
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: "2025-02-01",
    d1Databases: ["DB"],
    bindings: { FEED_KEY: randomBytes(32).toString("base64") },
    outboundService: async (req) => {
      lastRequest = req.url;
      callCount++;
      if (pauseNext) {
        pauseNext = false;
        await new Promise((resolve) => {
          release = resolve;
          markReady();
        });
      }
      if (!Object.values(forms).includes(req.url))
        return new Response("not in fixture", { status: 403 });
      if (update === 4)
        return new Response(null, {
          status: 302,
          headers: { Location: "https://example.invalid/redirect" },
        });
      if (update === 3) return new Response("offline", { status: 502 });
      const content = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VEVENT",
        "UID:sample-assignment",
        ...(update === 5 ? ["STATUS:CANCELLED"] : []),
        "SUMMARY:Sample " + update,
        update === 2 ? "DTSTART:20270401T130000Z" : "DTSTART:20270401T120000Z",
        "DTEND:20270401T160000Z",
        "END:VEVENT",
        ...(update === 6 ? ["BEGIN:VEVENT", "UID:skipped", "END:VEVENT"] : []),
        "END:VCALENDAR",
      ].join("\r\n");
      return new Response(content, {
        headers: { "Content-Type": "text/calendar" },
      });
    },
  }),
);
try {
  const db = await mf.getD1Database("DB");
  for (const file of fs
    .readdirSync("drizzle")
    .filter((f) => f.endsWith(".sql"))
    .sort())
    for (const sql of fs
      .readFileSync("drizzle/" + file, "utf8")
      .split("--> statement-breakpoint"))
      if (sql.trim()) await db.prepare(sql.trim()).run();
  const endpoint = "http://localhost/api/feeds";
  const run = async (data, code = 200, user = "test-user") => {
    const res = await mf.dispatchFetch(endpoint, {
      method: data ? "POST" : "GET",
      headers: {
        "X-Daymark-Account": user,
        Origin: "http://localhost",
        "Content-Type": "application/json",
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const result = await res.json();
    assert.equal(
      res.status,
      code,
      JSON.stringify({
        expected: code,
        actual: res.status,
        error: result.error,
      }),
    );
    for (const fake of Object.values(forms)) assert(!JSON.stringify(result).includes(fake));
    return result;
  };
  assert.equal((await run()).available, true);
  await run(undefined, 401, "not-test-user");
  for (const [provider, link] of Object.entries(forms)) {
    update = 1;
    const first = await run({ provider, action: "connect", link });
    assert(first.content.includes("Sample 1"));
    assert.equal(lastRequest, link);
    const record = await db
      .prepare("SELECT sealed FROM feeds WHERE owner=? AND provider=?")
      .bind("test-user", provider)
      .first();
    assert(record.sealed && !record.sealed.includes("fixture") && !record.sealed.includes(link));
    update = 2;
    const refresh = await run({ provider, action: "refresh" });
    assert(refresh.content.includes("Sample 2"));
    assert.equal(lastRequest, link);
    update = 3;
    await run({ provider, action: "refresh" }, 502);
    update = 4;
    await run({ provider, action: "refresh" }, 502);
    assert.equal(lastRequest, link);
    assert(
      (await run()).feeds.find((f) => f.provider === provider).lastSuccess ===
        refresh.lastSuccess,
    );
    await run({ provider, action: "disconnect" });
    assert.equal((await run()).feeds.length, 0);
    await run({ provider, action: "refresh" }, 404);
    console.log(
      "PASS",
      provider,
      "local provider simulation, protected cloud storage, refresh, provider failure, disconnect and secret isolation.",
    );
  }
  const device = randomBytes(32).toString("hex");
  async function pc(data, web = false, expected = 200) {
    const res = await mf.dispatchFetch("http://localhost/api/desktop", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(web
          ? { Origin: "http://localhost", "X-Daymark-Account": "test-user" }
          : { "X-Daymark-Link": device }),
      },
      body: JSON.stringify(data),
    });
    const msg = await res.json();
    assert.equal(res.status, expected);
    assert(
      !/private-fixture|sample-assignment|Sample |test-user|secret|calendar\.google|instructure\.com|office365/i.test(
        JSON.stringify(msg),
      ),
    );
    return msg;
  }
  const tick = () => pc({ action: "refreshFeeds" });
  const expire = () =>
    db.prepare("UPDATE feeds SET last_success=1,desktop_attempt=0 WHERE owner='test-user'").run();
  assert.equal((await run()).linked, false);
  await run({ provider: "w2w", action: "connect", link: forms.w2w, desktop: true }, 409);
  const { code } = await pc({ action: "enroll" });
  assert.equal((await tick()).state, "pending");
  await pc({ action: "allow", code }, true);
  assert.equal((await run()).linked, true);
  for (const [provider, link] of Object.entries(forms)) {
    update = 1;
    await run({ provider, action: "connect", link, desktop: false });
    await expire();
    const before = callCount;
    assert.equal((await tick()).changed, false);
    assert.equal(callCount, before);
    await run({ provider, action: "desktop", desktop: true });
    assert.equal((await run()).feeds[0].desktop, true);
    const a = await tick();
    assert.deepEqual(a, { state: "refreshed", delay: 15, changed: true, review: false });
    const late = await tick();
    assert(!late.changed && late.delay > 850);
    const getItem = async () =>
      db
        .prepare("SELECT seq, payload FROM records WHERE owner=? AND key GLOB ?")
        .bind("test-user", "ics-" + provider + "-*")
        .first();
    const first = await getItem();
    const row = JSON.parse(first.payload);
    assert.equal(row.title, "Sample 1");
    assert.equal(row.kind, provider === "canvas" ? "task" : "event");
    if (provider === "w2w") assert.equal(row.shift, true);
    const manual = { ...row, notes: "Do not replace my note", priority: 2 };
    await db
      .prepare("INSERT OR REPLACE INTO records(owner,key,payload) VALUES(?,?,?)")
      .bind("test-user", row.id, JSON.stringify(manual))
      .run();
    update = 2;
    await expire();
    const [p1, p2] = await Promise.all([tick(), tick()]);
    assert.equal(Number(p1.changed) + Number(p2.changed), 1);
    assert.equal(callCount, before + 2);
    const newer = await getItem();
    assert(newer.seq > first.seq);
    const parsed = JSON.parse(newer.payload);
    assert.equal(parsed.title, "Sample 2");
    assert.equal(parsed.time, "13:00");
    assert.equal(row.time, "12:00");
    assert.equal(parsed.notes, "Do not replace my note");
    assert.equal(parsed.priority, 2);
    for (update of [3, 4, 6]) {
      await expire();
      assert((await tick()).review);
      assert.equal((await getItem()).seq, newer.seq);
      assert((await tick()).delay > 850);
    }
    update = 5;
    await expire();
    assert((await tick()).changed);
    assert.equal((await getItem()).payload, null);
    update = 1;
    await expire();
    assert((await tick()).changed);
    const third = await getItem();
    assert(third.payload);
    update = 2;
    await expire();
    // Stop the feed while a fetch is in flight. No stale write may be committed.
    const ready = new Promise((ok) => {
      markReady = ok;
    });
    pauseNext = true;
    const delayed = tick();
    await ready;
    await run({ provider, action: "desktop", desktop: false });
    release();
    await delayed;
    assert.equal((await getItem()).seq, third.seq);
    assert.equal((await run()).feeds[0].desktop, false);
    await run({ provider, action: "disconnect" });
    console.log(
      "PASS",
      provider,
      "PC opt-in, throttling, concurrent edits, updates, cancellations, malformed responses and mid-refresh disconnect.",
    );
  }
  await run({ provider: "w2w", link: forms.w2w, action: "connect", desktop: true });
  await pc({ action: "revoke", code }, true);
  await pc({ action: "refreshFeeds" }, false, 403);
  const revoked = await run();
  assert(!revoked.linked && !revoked.feeds[0].desktop);
  assert.equal(
    (await db.prepare("SELECT desktop_key FROM feeds WHERE owner='test-user'").first())
      .desktop_key,
    null,
  );
} finally {
  if (release) release();
  await mf.dispose();
}
