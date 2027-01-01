// The system browser talks to Google. The only app callback is a short-lived,
// loopback-only authorization code redirect, bound to a one-time PKCE verifier.
// No production localhost Firebase auth domain or OAuth secret is required.
import { createServer } from "node:http";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { once } from "node:events";

const opaque = () => randomBytes(32).toString("base64url");
function matches(value, expected) {
  const a = Buffer.from(value || "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
function reply(res, status, message) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy":
      "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    Connection: "close",
  });
  res.end(
    "<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Daymark</title><h1>Daymark 2027</h1><p>" +
      message +
      "</p></html>",
  );
}

async function redeem(params, signal) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    credentials: "omit",
    signal,
    body: params,
  });
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    if (typeof details?.error_description === "string" && /client[_ ]secret/i.test(details.error_description))
      throw Error("client-required");
    throw Error("login");
  }
  const { id_token } = await response.json();
  return id_token;
}

export async function googleLogin(clientId, launch, signal, exchange = redeem) {
  if (!/^\d+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw Error("setup");
  const state = opaque();
  const nonce = opaque();
  const verifier = opaque();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const server = createServer({
    maxHeaderSize: 16384,
    headersTimeout: 6000,
    requestTimeout: 10000,
  });
  server.maxConnections = 8;
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const host = "127.0.0.1:" + server.address().port;
  const redirect = "http://" + host + "/";
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(180000)]);
  let consumed = false;
  const consent = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  consent.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: "code",
    scope: "openid email",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    nonce,
    prompt: "select_account",
    access_type: "online",
  }).toString();
  try {
    return await new Promise((resolve, reject) => {
      const cancel = () => reject(Error("cancelled"));
      if (deadline.aborted) return cancel();
      deadline.addEventListener("abort", cancel, { once: true });
      server.on("request", (req, res) => {
        if (
          consumed ||
          req.method !== "GET" ||
          req.headers.host !== host ||
          req.socket.remoteAddress !== "127.0.0.1" ||
          !req.url?.startsWith("/?")
        )
          return reply(res, 404, "This page is unavailable.");
        const query = new URL(req.url, redirect).searchParams;
        if (query.getAll("state").length !== 1 || !matches(query.get("state"), state))
          return reply(res, 403, "Return to Daymark and try again.");
        consumed = true;
        const code = query.get("code");
        if (
          query.has("error") ||
          query.getAll("code").length !== 1 ||
          !code ||
          code.length > 4096
        ) {
          reply(res, 400, "Google sign-in was canceled. You can close this tab.");
          cancel();
          return;
        }
        reply(res, 200, "Return to Daymark to finish signing in. You can close this tab.");
        const params = new URLSearchParams({
          client_id: clientId,
          code,
          code_verifier: verifier,
          redirect_uri: redirect,
          grant_type: "authorization_code",
        });
        void exchange(params, deadline)
          .then((id) => {
            if (
              deadline.aborted ||
              typeof id !== "string" ||
              id.length > 16384 ||
              id.split(".").length !== 3
            )
              throw Error("login");
            // This is only a correlation check. Firebase verifies Google's actual
            // token and mints the signed identity checked by Firestore rules.
            const claims = JSON.parse(Buffer.from(id.split(".")[1], "base64url"));
            if (
              claims.aud !== clientId ||
              typeof claims.nonce !== "string" ||
              !matches(claims.nonce, nonce)
            )
              throw Error("login");
            resolve(id);
          })
          .catch((error) => {
            if (deadline.aborted) return cancel();
            reject(Error(error?.message === "client-required" ? "client-required" : "login"));
          });
      });
      void Promise.resolve()
        .then(() => launch(consent.href))
        .catch(() => reject(Error("login")));
    });
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
