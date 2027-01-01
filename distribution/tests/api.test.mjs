import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdtemp, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const qa = path.resolve("work/qa");
await mkdir(qa, { recursive: true });
const root = await mkdtemp(path.join(qa, "db-"));
const file = path.join(root, "backend.mjs");
await build({
  stdin: {
    contents:
      'export {internalRequest} from "./windows/api.mjs";export {openDatabase,env} from "./windows/database.mjs";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: file,
  tsconfig: "../daymark/tsconfig.json",
  loader: { ".sql": "text" },
  alias: {
    "cloudflare:workers": path.resolve("windows/database.mjs"),
    "@/app/chatgpt-auth": path.resolve("windows/identity.mjs"),
  },
});
const { internalRequest, openDatabase, env } = await import(pathToFileURL(file));
const forms = {
  canvas: "https://example.instructure.com/feeds/calendars/sample-course.ics",
  teams: "https://outlook.office.com/owa/calendar/demo@example.org/meeting.ics",
  w2w: "https://calendar.google.com/calendar/ical/demo%40example.org/private-dummy/basic.ics",
};
function call(endpoint, data, headers = {}) {
  const url = new URL("daymark://planner/api/" + endpoint);
  const request = new Request(url, {
    method: data ? "POST" : "GET",
    body: data ? JSON.stringify(data) : undefined,
    headers: {
      Origin: "daymark://planner",
      "Content-Type": "application/json",
      "X-Daymark-Account": "windows",
      ...headers,
    },
  });
  return internalRequest(request, url, () => {
    throw Error("Unexpected management call");
  });
}

test("Installed calendar routes store and refresh feeds locally between launches", async (t) => {
  const secrets = new Map();
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString(key) {
      const id = randomUUID();
      secrets.set(id, key);
      return Buffer.from(id);
    },
    decryptString(id) {
      return secrets.get(id.toString());
    },
  };
  let db = openDatabase(root, storage);
  t.after(() => db.close());
  let revision = 0;
  const mock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.redirect, "manual");
    assert(Object.values(forms).includes(url));
    return new Response(
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VEVENT",
        "UID:example",
        "SUMMARY:Example " + revision,
        "DTSTART:20270401T120000Z",
        "DTEND:20270401T160000Z",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
  });
  assert.equal((await call("sync", null, { Origin: "https://example.org" })).status, 403);
  assert.equal((await call("sync", null, { "X-Daymark-Account": "another" })).status, 403);
  assert.equal((await call("desktop", { action: "view" })).status, 404);
  assert.equal((await call("wallpaper", { action: "execute" })).status, 400);
  assert.equal(
    (
      await call("feeds", {
        provider: "w2w",
        action: "connect",
        link: "https://example.org/not-a-feed",
      })
    ).status,
    400,
  );
  assert.equal(mock.mock.callCount(), 0);
  for (const [provider, link] of Object.entries(forms)) {
    const response = await call("feeds", { action: "connect", provider, link });
    assert.equal(response.status, 200);
    assert.match((await response.json()).content, /Example 0/);
  }
  const rows = env.DB.prepare("SELECT provider,sealed FROM feeds").all().results;
  assert.equal(rows.length, 3);
  assert(rows.every((row) => !row.sealed.includes("http")));
  db.close();
  db = openDatabase(root, storage);
  revision = 1;
  const state = await (await call("feeds")).json();
  assert.equal(state.feeds.length, 3);
  assert(!JSON.stringify(state).includes("https:"));
  for (const provider of Object.keys(forms)) {
    const res = await call("feeds", { action: "refresh", provider });
    assert.equal(res.status, 200);
    assert.match((await res.json()).content, /Example 1/);
    assert.equal((await call("feeds", { provider, action: "disconnect" })).status, 200);
  }
  assert.equal(mock.mock.callCount(), 6);
  assert.equal((await (await call("feeds")).json()).feeds.length, 0);
  db.close();
  db = openDatabase(root, null);
  assert.equal((await (await call("feeds")).json()).available, false);
});
