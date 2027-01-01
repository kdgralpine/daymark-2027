import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { googleLogin } from "../windows/login.mjs";

const client = "1234567890-desktop.apps.googleusercontent.com";
const response = (nonce, aud = client) =>
  "mock." + Buffer.from(JSON.stringify({ nonce, aud })).toString("base64url") + ".mock";

test("Desktop flow uses the system browser and one short-lived, loopback-only PKCE callback", async () => {
  const control = new AbortController();
  let query,
    base,
    verifierMatch = false,
    untrusted,
    denied,
    consumed;
  const simulateBrowser = async (url) => {
    const target = new URL(url);
    assert.equal(target.origin, "https://accounts.google.com");
    query = target.searchParams;
    assert.equal(query.get("scope"), "openid email");
    assert.equal(query.get("response_type"), "code");
    assert.equal(query.get("access_type"), "online");
    assert.equal(query.get("code_challenge_method"), "S256");
    assert.equal(query.has("client_secret"), false);
    assert.equal(query.has("code_verifier"), false);
    base = query.get("redirect_uri");
    assert.match(base, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    const first = await fetch(base + "?state=not-an-attempt&code=no");
    untrusted = first.status;
    await first.text();
    const wrong = await fetch(base + "?state=" + query.get("state") + "&code=demo", {
      method: "POST",
    });
    denied = wrong.status;
    await wrong.text();
    const success = await fetch(base + "?state=" + query.get("state") + "&code=demo");
    consumed = success.status;
    assert.equal(success.headers.get("referrer-policy"), "no-referrer");
    await success.text();
  };
  let release;
  const finish = new Promise((resolve) => {
    release = resolve;
  });
  const fakeExchange = async (params) => {
    assert.equal(params.get("code"), "demo");
    assert.equal(params.get("redirect_uri"), base);
    assert.equal(params.has("client_secret"), false);
    verifierMatch =
      createHash("sha256").update(params.get("code_verifier")).digest("base64url") ===
      query.get("code_challenge");
    await finish;
    return response(query.get("nonce"));
  };
  const token = await googleLogin(
    client,
    async (url) => {
      await simulateBrowser(url);
      release();
    },
    control.signal,
    fakeExchange,
  );
  assert.equal(untrusted, 403);
  assert.equal(denied, 404);
  assert.equal(consumed, 200);
  assert.ok(verifierMatch);
  assert.equal(token, response(query.get("nonce")));
  await assert.rejects(fetch(base));
});
test("Cancellation, mismatched callback identity and unsupported credential types stop desktop sign-in", async () => {
  const control = new AbortController();
  control.abort();
  await assert.rejects(googleLogin(client, () => assert.fail(), control.signal));
  await assert.rejects(
    googleLogin("https://example.invalid", () => assert.fail(), new AbortController().signal),
  );
  const open = async (url) => {
    const query = new URL(url).searchParams;
    await fetch(query.get("redirect_uri") + "?state=" + query.get("state") + "&code=sample");
  };
  await assert.rejects(
    googleLogin(client, open, new AbortController().signal, async () => response("unrelated")),
  );
});

test("Exchange failures report a safe reason and keep provider details out of the app", async () => {
  const launch = async (url) => {
    const params = new URL(url).searchParams;
    const callback = new URL(params.get("redirect_uri"));
    callback.search = new URLSearchParams({ state: params.get("state"), code: "sample" });
    const res = await fetch(callback);
    await res.text();
  };
  for (const [cause, safe] of [
    ["client-required", "client-required"],
    ["network error with confidential details", "login"],
  ]) {
    await assert.rejects(
      googleLogin(client, launch, new AbortController().signal, async () => {
        throw Error(cause);
      }),
      { message: safe },
    );
  }
});
