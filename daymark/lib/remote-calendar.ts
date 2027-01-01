import { env } from "cloudflare:workers";
import { type Provider } from "./feeds";
const enc = new TextEncoder();
const decode = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
const encode = (x: Uint8Array) => btoa(String.fromCharCode(...x));
async function feedKey() {
  if (!env.FEED_KEY) throw Error("unavailable");
  return crypto.subtle.importKey("raw", decode(env.FEED_KEY), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
export async function seal(link: string, owner: string, provider: Provider) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const buffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(owner + ":" + provider) },
    await feedKey(),
    enc.encode(link),
  );
  return encode(iv) + "." + encode(new Uint8Array(buffer));
}
export async function open(sealed: string, owner: string, provider: Provider) {
  const [a, b] = sealed.split(".");
  const buffer = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: decode(a),
      additionalData: enc.encode(owner + ":" + provider),
    },
    await feedKey(),
    decode(b),
  );
  return new TextDecoder().decode(buffer);
}
export async function readCalendar(url: string) {
  const response = await fetch(url, {
    // Workers supports manual redirects. Reject a redirect like any non-2xx
    // response, so a private calendar request never follows a new destination.
    redirect: "manual",
    headers: { Accept: "text/calendar,application/octet-stream;q=0.8" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok || !response.body) throw Error("unavailable");
  const stream = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0,
    content = "";
  while (true) {
    const { value, done } = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > 5_000_000) {
      await stream.cancel();
      throw Error("size");
    }
    content += decoder.decode(value, { stream: true });
  }
  content += decoder.decode();
  if (!/^BEGIN:VCALENDAR/i.test(content.trim()) || !content.includes("END:VCALENDAR"))
    throw Error("invalid");
  return content;
}
