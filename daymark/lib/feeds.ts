import type { Source } from "./model";
export type Provider = Exclude<Source, "file">;
export type FeedInfo = {
  provider: Provider;
  lastSuccess: number;
  desktop?: boolean;
  refreshing?: boolean;
};
export function normalizeLink(provider: Provider, link: string) {
  const url = new URL(link.trim().replace(/^webcal:/i, "https:"));
  const { hostname: host, pathname: path } = url;
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    link.length > 3000
  )
    throw Error("link");
  if (provider === "canvas") {
    if (
      !/^(?:[a-z0-9-]+\.)+instructure\.com$/.test(host) ||
      !/^\/feeds\/calendars\/[A-Za-z0-9_-]+\.ics$/i.test(path)
    )
      throw Error("link");
  } else if (provider === "w2w") {
    if (
      !["calendar.google.com", "www.google.com"].includes(host) ||
      !/^\/calendar\/ical\/[^/]+\/private-[a-z0-9_-]+\/basic\.ics$/i.test(path)
    )
      throw Error("link");
  } else {
    const allowed = [
      "outlook.office365.com",
      "outlook.office.com",
      "outlook.live.com",
      "outlook.office365.us",
    ];
    if (!allowed.includes(host) || !/^\/(?:owa|calendar)\/[a-zA-Z0-9.@%_~+/-]+\.ics$/i.test(path))
      throw Error("link");
  }
  return url.href;
}
