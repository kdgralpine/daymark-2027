"use client";
import { useEffect, useRef, useState, type ReactNode, type ChangeEvent } from "react";
import {
  Bell,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Keyboard,
  LockKeyhole,
  Link2,
  LogOut,
  MessageCircle,
  MonitorSmartphone,
  Monitor,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Watch,
  Wifi,
  Sun,
  Moon,
} from "lucide-react";
import {
  type Layer,
  Dialog,
  PanelHead,
  StatusIcon,
  type DeviceOptions,
  usePlanner,
  FeedIcon,
} from "./workspace";
import {
  type Source,
  sourceName,
  entrySchema,
  type Entry,
  type Prefs,
  put,
  reminders,
} from "@/lib/model";
import { addDays, md, displayTime, diffDays, forYear } from "@/lib/dates";
import { download, planBrief, downloadCalendar, checkInCalendar } from "@/lib/export";
import { normalizeLink, type Provider } from "@/lib/feeds";
import BackupDialog, { type FileAction } from "./BackupDialog";
import { encryptedFormat, previewBackup } from "@/lib/backup";
import { AccountSettings, useAccount } from "./Account";
import { warmOffline } from "@/lib/device";
import { desktopAlert, prepareSound } from "./engagement";
import type { ImportBatch } from "@/lib/import";

import { localApp, pagesApp, windowsApp, statusLabel, webHome } from "@/lib/platform";
import { InstallGuide, StorageCard, WallpaperSetup } from "./Install";

const plannerLink = () => (localApp ? webHome : window.location.origin + "/");
const localPreview = () => !localApp && ["127.0.0.1", "localhost"].includes(location.hostname);

function Service({
  icon,
  title,
  subtitle,
  action,
  fn,
  children,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  action: string;
  fn: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="service">
      <div className="service-logo">{icon}</div>
      <div className="service-info">
        <h3>{title}</h3>
        <p>{subtitle}</p>
        {children}
      </div>
      <button className="btn outline" onClick={fn}>
        {action}
      </button>
    </div>
  );
}
function CalendarService({ provider }: { provider: Provider }) {
  const { feeds, open, store } = usePlanner();
  const importOnly = pagesApp || store.protected;
  const calendar = feeds.infos.find((f) => f.provider === provider);
  const active = feeds.busy.includes(provider);
  return (
    <Service
      title={sourceName[provider]}
      icon={<FeedIcon source={provider} size={34} />}
      subtitle={
        importOnly
          ? provider === "w2w"
            ? "Bring in published shifts from a .vcs or .ics file."
            : provider === "canvas"
              ? "Import the .ics file from Calendar Feed in Canvas."
              : "Import meetings from an Outlook calendar file."
          : provider === "w2w"
            ? "Sync your shifts from the Google calendar that WhenToWork creates."
            : provider === "canvas"
              ? "Assignments, due dates and class events from your Canvas Calendar Feed."
              : "Meetings and schedule changes from your Outlook calendar. Teams chat stays in Teams."
      }
      action={importOnly ? "Import" : calendar ? "Manage" : "Connect"}
      fn={() =>
        open(importOnly ? { type: "import", source: provider } : { type: "feed", provider })
      }
    >
      {calendar && (
        <div className="feed-status">
          <span>
            <Check size={15} />
            Last read{" "}
            {new Date(calendar.lastSuccess).toLocaleString([], {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          </span>
          <button className="text-link" disabled={active} onClick={() => feeds.refresh(provider)}>
            <RefreshCw className={active ? "spinning" : ""} size={15} />
            {active ? "Refreshing" : "Refresh"}
          </button>
          {calendar.desktop && (
            <span>
              <Monitor size={15} /> Daymark Link
            </span>
          )}
        </div>
      )}
      {feeds.error[provider] && <p className="error">{feeds.error[provider]}</p>}
    </Service>
  );
}
export function Connections() {
  const { open, go, person, status, store } = usePlanner();
  return (
    <div className="stack settings-wrap">
      <div className="section-top">
        <h1>Connections</h1>
        <button className="btn primary" onClick={() => open({ type: "install" })}>
          <MonitorSmartphone size={18} />
          Add a device
        </button>
      </div>
      <section className="paper service-group">
        <PanelHead title="Calendars">
          <button className="text-link" onClick={() => go("Inbox")}>
            View inbox
          </button>
        </PanelHead>
        <p className="hint">
          {store.protected
            ? "Imported entries sync with this account. Live feed addresses stay with the local Windows planner."
            : pagesApp
              ? "Import a calendar file to add events. Reimport the latest file for changes. The Windows app also supports live feeds."
              : windowsApp
                ? "Daymark checks linked calendars about every 15 minutes while the app is running, including in the tray. Calendar providers may publish updates later."
                : "Daymark checks feeds about every 15 minutes while open. With a linked PC, you can also check them while the browser is closed. Some calendars publish updates later."}
        </p>
        <CalendarService provider="canvas" />
        <CalendarService provider="teams" />
        <CalendarService provider="w2w" />
        <Service
          icon={<FileUp />}
          title="Import a calendar"
          subtitle="Bring in a one-time .ics file from school, work, Apple Calendar or Google Calendar."
          action="Import"
          fn={() => open({ type: "import", source: "file" })}
        />
      </section>
      <section className="paper service-group">
        <PanelHead title="Devices" />
        <Service
          icon={<MonitorSmartphone />}
          title="Phone, tablet & computer"
          subtitle={
            store.protected
              ? "Use the same Gmail address and recovery key to open this plan on another device."
              : localApp
                ? "Each device keeps its own plan. Use a private backup to transfer your entries."
                : person
                  ? "Open this private planner with the same ChatGPT account on each device."
                  : "This local preview saves to this browser. Use the private hosted version for sync."
          }
          action="Set up"
          fn={() => open({ type: "install" })}
        >
          <div className="feed-status">
            <span>
              <StatusIcon status={status} />
              {store.protected ? status : statusLabel(status)}
            </span>
            {(person || store.protected) && (
              <button className="text-link" onClick={store.sync}>
                {windowsApp && !store.protected ? "Save now" : "Sync now"}
              </button>
            )}
          </div>
        </Service>
        <Service
          icon={<Monitor />}
          title="Wallpaper Engine"
          subtitle={
            store.protected
              ? "Wallpaper Engine displays the local Windows planner. Private account entries stay off the wallpaper."
              : "View your day and check off tasks and habits from your Windows desktop."
          }
          action="Manage"
          fn={() => open({ type: "desktop" })}
        />
        <Service
          icon={<Watch />}
          title="Apple Watch & Calendar"
          subtitle="Get daily check-ins, import a schedule or mirror subscribed calendars from your iPhone."
          action="Set up"
          fn={() => open({ type: "export" })}
        />
        <Service
          icon={<Bell />}
          title="Reminders"
          subtitle="Set quiet hours, a morning briefing and an evening review on this device."
          action="Manage"
          fn={() => open({ type: "alerts" })}
        />
      </section>
      <section className="paper service-group">
        <PanelHead title="Personal assistants" />
        <Service
          icon={<Sparkles />}
          title="ChatGPT & Dot"
          subtitle={
            localApp
              ? "Review your plan and copy a brief to share with your assistant."
              : "Use the private Daymark plugin in ChatGPT where available. Review a handoff for your dot."
          }
          action="Options"
          fn={() => open({ type: "share" })}
        />
        <Service
          icon={<MessageCircle />}
          title="Meta Muse"
          subtitle="Preview and copy a day plan into Muse. You choose exactly what to share."
          action="Preview"
          fn={() => open({ type: "share" })}
        />
      </section>
    </div>
  );
}
function FeedDialog({ provider }: { provider: Provider }) {
  const { open, close, feeds, person } = usePlanner();
  const [url, setUrl] = useState("");
  const [localError, setLocalError] = useState("");
  const [disconnecting, setDisconnecting] = useState(false);
  const [clear, setClear] = useState(false);
  const active = feeds.infos.find((f) => f.provider === provider);
  const [choice, setChoice] = useState<boolean>();
  const desktop = !windowsApp && feeds.linked && (choice ?? (active ? !!active.desktop : true));
  const toggleOnly = !!active && !url.trim() && feeds.linked && desktop !== !!active.desktop;
  const w2w = provider === "w2w";
  const canvas = provider === "canvas";
  const name = sourceName[provider];
  const busy = feeds.busy.includes(provider);
  const link = w2w
    ? "https://when2work.com/help/emp/eh-google/"
    : canvas
      ? "https://community.instructure.com/en/instructure/kb/articles/662804-unknown"
      : "https://support.microsoft.com/en-us/outlook/share-your-calendar-in-outlook-on-the-web";
  const save = async () => {
    if (disconnecting) {
      if (await feeds.disconnect(provider, clear)) close();
      return;
    }
    setLocalError("");
    if (toggleOnly) {
      if (await feeds.setDesktopRefresh(provider, desktop)) close();
      return;
    }
    try {
      normalizeLink(provider, url);
    } catch {
      setLocalError(
        w2w
          ? "Use the Google Calendar secret iCal address for your W2W calendar."
          : canvas
            ? "Paste an instructure.com link ending with /feeds/calendars/… .ics. For a school domain, import a file."
            : "Paste an Outlook calendar publishing link ending in .ics. A Teams meeting link won’t work.",
      );
      return;
    }
    if (await feeds.refresh(provider, url, false, desktop)) close();
  };
  return (
    <Dialog
      title={disconnecting ? "Disconnect " + name + "?" : name + " calendar"}
      actions={
        <>
          {active && !disconnecting && (
            <button
              className="text-link danger-text"
              disabled={busy}
              onClick={() => setDisconnecting(true)}
            >
              Disconnect
            </button>
          )}
          <div className="grow" />
          <button
            className="btn ghost"
            disabled={busy}
            onClick={() => (disconnecting ? setDisconnecting(false) : close())}
          >
            Cancel
          </button>
          {(disconnecting || (feeds.available && person)) && (
            <button
              className={"btn " + (disconnecting ? "danger" : "primary")}
              onClick={save}
              disabled={busy || (!disconnecting && !url.trim() && !toggleOnly)}
            >
              {busy
                ? "Please wait…"
                : disconnecting
                  ? "Disconnect"
                  : toggleOnly
                    ? "Save"
                    : active
                      ? "Replace"
                      : "Connect"}
            </button>
          )}
        </>
      }
    >
      {disconnecting ? (
        <>
          <p>Daymark will forget the feed link and stop checking for updates.</p>
          <label className="check-field">
            <input type="checkbox" checked={clear} onChange={() => setClear(!clear)} />
            Also remove items from this live feed
          </label>
        </>
      ) : (
        <>
          <div className="notice-line">
            <FeedIcon size={28} source={provider} />
            <span>
              {w2w
                ? "Use only your dedicated WhenToWork calendar. Every timed event on it will count as a shift."
                : canvas
                  ? "Dated assignments become tasks. Other class events go on your schedule."
                  : "This reads the published Outlook calendar, including meetings beyond Teams. Choose the smallest calendar you need."}
            </span>
          </div>
          {w2w ? (
            <ol className="instructions">
              <li>
                Sign in to{" "}
                <a href="https://whentowork.com/" target="_blank" rel="noreferrer">
                  WhenToWork
                </a>{" "}
                on a computer. Under <strong>Info</strong>, choose{" "}
                <strong>Connect or Remove Google Calendar</strong> and approve the export.
              </li>
              <li>
                In{" "}
                <a
                  href="https://calendar.google.com/calendar/u/0/r/settings"
                  target="_blank"
                  rel="noreferrer"
                >
                  Google Calendar settings
                </a>
                , select the new schedule calendar and open <strong>Integrate calendar</strong>.
              </li>
              <li>
                Copy the <strong>Secret address in iCal format</strong> into this private form.
                Keep the address private. If it’s unavailable, use the VCAL file from My Schedule.
              </li>
            </ol>
          ) : canvas ? (
            <ol className="instructions">
              <li>
                Open Canvas in a browser and choose <strong>Calendar</strong>.
              </li>
              <li>
                Select <strong>Calendar Feed</strong> and copy the iCal address.
              </li>
            </ol>
          ) : (
            <ol className="instructions">
              <li>
                In Outlook on the web, open{" "}
                <strong>Settings → Calendar → Shared calendars</strong>.
              </li>
              <li>
                If your organization allows publishing, choose a calendar under{" "}
                <strong>Publish a calendar</strong> and copy the ICS link. Anyone with that link
                can read the published details.
              </li>
            </ol>
          )}
          <a href={link} target="_blank" rel="noopener noreferrer" className="text-link">
            View {w2w ? "WhenToWork" : canvas ? "Canvas" : "Microsoft"} instructions{" "}
            <ExternalLink size={15} />
          </a>
          {person && feeds.available ? (
            <>
              <label>
                {active ? "Replacement feed link" : "Private iCal feed link"}
                <input
                  type="password"
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  value={url}
                  placeholder="https://… .ics"
                  onChange={(e) => {
                    setLocalError("");
                    setUrl(e.target.value);
                  }}
                />
              </label>
              <p className="hint">
                {windowsApp
                  ? "The feed address is encrypted on this PC."
                  : "The link is encrypted on the server."}{" "}
                Daymark reads events from December 2026 through January 2028. Refreshes can update
                or remove items from this feed.
              </p>
              {!windowsApp && feeds.linked && (
                <div className="how-to">
                  <label className="check-field">
                    <input
                      type="checkbox"
                      checked={desktop}
                      disabled={busy}
                      onChange={(e) => setChoice(e.target.checked)}
                    />
                    Keep updating with Daymark Link
                  </label>
                  <p className="hint">
                    While your linked PC is on and Daymark Link is running, Daymark checks this
                    calendar about every 15 minutes, even with the browser closed. The feed link
                    stays on the server. You can turn off calendar change alerts in the tray menu.
                  </p>
                </div>
              )}
            </>
          ) : (
            <p className="hint">
              {feeds.loaded
                ? pagesApp
                  ? "Import a calendar file here. For automatic feeds, use the Windows app."
                  : windowsApp
                    ? "Secure calendar storage is unavailable. You can still import a file."
                    : "Feed sync requires the signed-in hosted planner. You can import a file here."
                : "Checking feed access…"}
            </p>
          )}
          <button
            className="text-link"
            onClick={() => open({ type: "import", source: provider })}
          >
            <Upload size={17} />
            {w2w ? "Import a VCAL or .ics file instead" : "Import an .ics file instead"}
          </button>
        </>
      )}
      {(localError || feeds.error[provider]) && (
        <p role="alert" className="error">
          {localError || feeds.error[provider]}
        </p>
      )}
    </Dialog>
  );
}
function ImportCalendar({ source }: { source: Source }) {
  const { close, store, commit, prefs } = usePlanner();
  const [provider, setProvider] = useState(source);
  const [raw, setRaw] = useState("");
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const [preview, setPreview] = useState<ReturnType<
    (typeof import("@/lib/import"))["compareImport"]
  > | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const process = async (text: string, src: Source) => {
    setError("");
    setPreview(null);
    setBatch(null);
    setRaw(text);
    if (!text) return;
    setBusy(true);
    try {
      const { parseCalendar, compareImport } = await import("@/lib/import");
      const parsed = await parseCalendar(text, src, prefs);
      setBatch(parsed);
      setPreview(compareImport(parsed, src, store.get().entries));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please check this file.");
    } finally {
      setBusy(false);
    }
  };
  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5000000) {
      setError("Choose a file under 5 MB.");
      setPreview(null);
      setBatch(null);
      setRaw("");
      return;
    }
    await process(await file.text(), provider);
  };
  const apply = async () => {
    if (!preview || !batch) return;
    const { compareImport } = await import("@/lib/import");
    const current = compareImport(batch, provider, store.get().entries);
    if (commit(current.ops, current.summary || "Already imported", current.ops.length < 100))
      close();
  };
  return (
    <Dialog
      title="Import calendar"
      actions={
        <>
          <button className="btn ghost" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !preview?.ops.length} onClick={apply}>
            Import
          </button>
        </>
      }
    >
      <p className="hint">
        One-time import for December 2026 through January 2028. Reimport an updated file to pick
        up changes with matching event IDs.
      </p>
      <label>
        Source
        <select
          value={provider}
          disabled={busy}
          onChange={(e) => {
            setProvider(e.target.value as Source);
            void process(raw, e.target.value as Source);
          }}
        >
          <option value="file">Other calendar</option>
          <option value="canvas">Canvas</option>
          <option value="teams">Outlook / Teams</option>
          <option value="w2w">WhenToWork shifts</option>
        </select>
      </label>
      {provider === "w2w" && (
        <p className="notice-line">
          In W2W, open My Schedule, choose the week or month, then select VCAL. Upload the
          downloaded .vcs or .ics file here.
        </p>
      )}
      <label>
        Calendar file
        <input
          type="file"
          accept=".ics,.vcs,.vcal,text/calendar,text/x-vcalendar"
          onChange={read}
          disabled={busy}
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {busy && <p className="hint">Reading events…</p>}
      {batch && preview && (
        <>
          <h3>{preview.summary || "No new entries"}</h3>
          <div className="preview-events">
            {batch.items
              .sort((a, b) => a.date.localeCompare(b.date))
              .slice(0, 8)
              .map((i) => (
                <div className="inline spread" key={i.id}>
                  <span>{i.title}</span>
                  <small>
                    {md(i.date)} · {displayTime(i.time, prefs.military)}
                  </small>
                </div>
              ))}
          </div>
          {!!(batch.outside || batch.skipped) && (
            <p className="hint">
              {batch.outside} outside the date window · {batch.skipped} unreadable
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}
function InstallDialog() {
  const { close, open } = usePlanner();
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const local = localPreview();
  useEffect(() => {
    if (!local)
      import("qrcode")
        .then((m) =>
          m.default.toDataURL(plannerLink(), {
            width: 260,
            margin: 1,
            color: { dark: "#124b3e" },
          }),
        )
        .then(setQr)
        .catch(() => {});
  }, [local]);
  return (
    <Dialog
      title="Add a device"
      actions={
        <>
          <button className="text-link" onClick={() => open({ type: "export" })}>
            <Watch size={17} />
            Apple Watch
          </button>
          <div className="grow" />
          <button className="btn primary" onClick={close}>
            Done
          </button>
        </>
      }
    >
      {local ? (
        <p className="notice-line">
          <MonitorSmartphone size={25} />
          This preview is local. Open your hosted planner for the device QR code.
        </p>
      ) : (
        <>
          <div className="qr-block">
            {qr && (
              <img
                src={qr}
                width={144}
                height={144}
                alt="Scan to open this private Daymark site"
              />
            )}
            <div>
              <h3>Scan on your phone or iPad</h3>
              <p className="hint">
                Sign in with the same ChatGPT account on each device. Your planner stays private.
              </p>
              <button
                className="text-link"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(plannerLink());
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                <Copy size={16} />
                {copied ? "Link copied" : "Copy private link"}
              </button>
            </div>
          </div>
          <input
            aria-label="Private planner URL"
            readOnly
            value={plannerLink()}
            onFocus={(e) => e.target.select()}
          />
        </>
      )}
      <div className="how-to">
        <strong>iPhone & iPad</strong>
        <p>Open in Safari. Tap Share, Add to Home Screen, then Open as Web App.</p>
      </div>
      <div className="how-to">
        <strong>MacBook</strong>
        <p>Open in Safari and choose File → Add to Dock.</p>
      </div>
      <div className="how-to">
        <strong>Windows PC</strong>
        <p>
          Open in Edge or Chrome and choose the install option in the browser menu, or bookmark
          this link.
        </p>
      </div>
      <p className="hint">
        Enable alerts on each device separately. A local copy of your plan stays in the browser.
        Use a private device.
      </p>
    </Dialog>
  );
}
function ExportCalendar() {
  const { close, date, prefs, items, device, now } = usePlanner();
  const account = useAccount();
  const [mode, setMode] = useState<"Check-ins" | "Schedule" | "Live feeds">("Check-ins");
  const [from, setFrom] = useState(forYear(date)),
    [to, setTo] = useState(addDays(forYear(date), 6));
  const [morning, setMorning] = useState(device.brief),
    [wrap, setWrap] = useState(device.wrap);
  const [samples, setSamples] = useState(false);
  const [includeTasks, setTasks] = useState(true);
  const [status, setStatus] = useState("");
  const start = forYear(now.date);
  const save = () => {
    if (mode === "Check-ins") {
      download(
        checkInCalendar(start, morning, wrap, account?.signed ? account.home : plannerLink()),
        "Daymark-check-ins-2027.ics",
        "text/calendar;charset=utf-8",
      );
      setStatus("Check-ins downloaded. Import them once into a separate iCloud calendar.");
    } else {
      const count = downloadCalendar(
        items.filter((i) => includeTasks || i.kind === "event"),
        from,
        to,
        prefs,
        samples,
      );
      setStatus(
        count ? count + " calendar entries downloaded." : "No matching items in this date range.",
      );
    }
  };
  const invalid =
    mode === "Schedule"
      ? !from || !to || from > to || diffDays(to, from) > 365
      : !morning && !wrap;
  return (
    <Dialog
      title="Apple Watch & Calendar"
      actions={
        <>
          <button className="btn ghost" onClick={close}>
            Done
          </button>
          {mode !== "Live feeds" && (
            <button className="btn primary" disabled={invalid} onClick={save}>
              <Download size={17} />
              Download .ics
            </button>
          )}
        </>
      }
    >
      <div className="segments equal">
        {(["Check-ins", "Schedule", "Live feeds"] as const).map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            onClick={() => {
              setStatus("");
              setMode(m);
            }}
          >
            {m}
          </button>
        ))}
      </div>
      {mode === "Check-ins" ? (
        <>
          <p>Set recurring reminders to open your planner, even when it’s closed.</p>
          <div className="fields">
            <label>
              Plan the day
              <input type="time" value={morning} onChange={(e) => setMorning(e.target.value)} />
            </label>
            <label>
              Evening review
              <input type="time" value={wrap} onChange={(e) => setWrap(e.target.value)} />
            </label>
          </div>
          <p className="hint">
            Clear a time to skip it. Each check-in lasts five minutes and shows you as free, from{" "}
            {md(start)} through December 31, 2027. Calendar controls its own alerts.
          </p>
          {localPreview() && (
            <p className="hint">
              Download from the hosted site for links that open across devices.
            </p>
          )}
        </>
      ) : mode === "Schedule" ? (
        <>
          <p>
            Export a snapshot of your schedule with reminders. Later changes in Daymark need a new
            export.
          </p>
          <div className="fields">
            <label>
              From
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              Through
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
          <label className="check-field">
            <input
              type="checkbox"
              checked={includeTasks}
              onChange={() => setTasks(!includeTasks)}
            />
            Include open tasks (untimed tasks at 9 AM)
          </label>
          {items.some((i) => i.sample) && (
            <label className="check-field">
              <input type="checkbox" checked={samples} onChange={() => setSamples(!samples)} />
              Include sample entries
            </label>
          )}
          <p className="hint">
            Includes all calendars, notes on events and meeting links. Keep this file private.
            Choose up to 366 days.
          </p>
          {invalid && <p className="error">Check the date range.</p>}
        </>
      ) : (
        <>
          <p>
            For live Canvas, Outlook or W2W changes on your watch, subscribe to the original
            calendar on your iPhone as well.
          </p>
          <ol className="instructions">
            <li>Open Calendar → Calendars → Add Calendar → Add Subscription Calendar.</li>
            <li>
              Paste the same private .ics feed address you used here. Choose Find, then add it to
              iCloud.
            </li>
            <li>Enable Event Alerts and choose the calendar in the Watch app.</li>
          </ol>
          <p className="hint">
            Daymark edits stay in Daymark. Source feeds refresh on Apple’s schedule. Keep feed
            links private.
          </p>
          <a
            className="text-link"
            href="https://support.apple.com/guide/iphone/use-multiple-calendars-iph3d1110d4/ios"
            target="_blank"
            rel="noreferrer"
          >
            Apple calendar subscriptions <ExternalLink size={15} />
          </a>
        </>
      )}
      {mode !== "Live feeds" && (
        <div className="how-to">
          <strong>Send to Apple Watch</strong>
          <p>
            On a Mac, open Calendar → File → Import and choose an iCloud calendar. On iPhone, open
            Watch → My Watch → Calendar to mirror that calendar and enable notifications. Import
            each file only once to avoid duplicates.
          </p>
        </div>
      )}
      {status && (
        <p className="notice-line" role="status">
          {status}
        </p>
      )}
    </Dialog>
  );
}

export function ConnectionDialog({ layer }: { layer: Layer }) {
  switch (layer.type) {
    case "feed":
      return <FeedDialog provider={layer.provider} />;
    case "import":
      return <ImportCalendar source={layer.source} />;
    case "install":
      return localApp ? <InstallGuide /> : <InstallDialog />;
    case "desktop":
      return localApp ? <WallpaperSetup /> : <DesktopDialog />;
    case "export":
      return <ExportCalendar />;
    case "alerts":
      return <AlertDialog />;
    case "share":
      return <ShareDialog />;
    default:
      return null;
  }
}
export function Settings() {
  return <Preferences />;
}

function AlertDialog() {
  const { device, setDevice, notify, close, open } = usePlanner();
  const [draft, setDraft] = useState(device);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const allowed = typeof Notification !== "undefined";
  const patch = (next: Partial<DeviceOptions>) => setDraft((p) => ({ ...p, ...next }));
  const enable = async () => {
    prepareSound();
    setMessage("");
    if (!allowed) {
      setMessage(
        "On iPhone or iPad, open Daymark from the Home Screen in web app mode. You can also use Calendar check-ins.",
      );
      return;
    }
    if (Notification.permission === "denied") {
      setMessage(
        "Notifications are blocked. Allow them in your system or browser settings, then try again.",
      );
      return;
    }
    setPending(true);
    try {
      const permission =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage("Alerts need permission on this device.");
        return;
      }
      const delivered = await desktopAlert(
        "Daymark",
        "Your reminders are ready on this device.",
        "test",
      );
      if (delivered) {
        patch({ enabled: true });
        setMessage("Test sent. Save to keep device alerts on.");
      } else
        setMessage(
          "Your browser could not show a test. Open the installed web app or use Calendar check-ins.",
        );
    } catch {
      setMessage(
        "This browser couldn’t show an alert. Try the installed app or Calendar check-ins.",
      );
    } finally {
      setPending(false);
    }
  };
  const save = () => {
    if (draft.sound) prepareSound();
    setDevice(draft);
    notify("Reminder settings saved on this device");
    close();
  };
  return (
    <Dialog
      title="Reminders & check-ins"
      actions={
        <>
          <button className="btn ghost" onClick={close}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={save}
            disabled={pending || !draft.quietStart || !draft.quietEnd}
          >
            Save settings
          </button>
        </>
      }
    >
      <p className="hint">
        You’ll see reminders inside the planner. Turn on device alerts for notifications while
        Daymark is running. Phones may suspend background tabs.
      </p>
      <div className="inline spread">
        <button className="btn subtle" onClick={enable} disabled={pending}>
          <Bell size={17} />
          {draft.enabled ? "Send test" : "Enable & test alerts"}
        </button>
        {draft.enabled && (
          <button
            className="text-link"
            onClick={() => {
              patch({ enabled: false });
              setMessage("Save to turn off device alerts.");
            }}
          >
            Turn off
          </button>
        )}
      </div>
      {message && (
        <p role="status" className="notice-line">
          {message}
        </p>
      )}
      <div className="fields">
        <label>
          Morning briefing
          <input
            type="time"
            value={draft.brief}
            onChange={(e) => patch({ brief: e.target.value })}
          />
        </label>
        <label>
          Evening review
          <input
            type="time"
            value={draft.wrap}
            onChange={(e) => patch({ wrap: e.target.value })}
          />
        </label>
      </div>
      <p className="hint close-hint">
        Briefings use device alerts. Clear a time to skip that check-in.
      </p>
      <div className="fields">
        <label>
          Quiet hours start
          <input
            type="time"
            value={draft.quietStart}
            onChange={(e) => patch({ quietStart: e.target.value })}
          />
        </label>
        <label>
          Quiet hours end
          <input
            type="time"
            value={draft.quietEnd}
            onChange={(e) => patch({ quietEnd: e.target.value })}
          />
        </label>
      </div>
      <label className="check-field">
        <input
          type="checkbox"
          checked={draft.sound}
          onChange={() => patch({ sound: !draft.sound })}
        />
        Play a gentle alert sound when available
      </label>
      <div className="how-to">
        <strong>When Daymark is closed</strong>
        <p>
          Use Calendar for scheduled check-ins and Apple Watch alerts. Calendar has separate
          notification settings.
        </p>
        <button className="text-link" onClick={() => open({ type: "export" })}>
          Set up Calendar <CalendarPlus size={17} />
        </button>
      </div>
    </Dialog>
  );
}
function ShareDialog() {
  const { close, date, prefs, entries } = usePlanner();
  const [d, setDay] = useState(date);
  const [details, setDetails] = useState(false);
  const [examples, setExamples] = useState(false);
  const content = planBrief(entries, d || date, prefs, details, examples);
  const [edited, setEdited] = useState<{ source: string; text: string } | null>(null);
  const [receipt, setReceipt] = useState<{ source: string; text: string } | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const value = edited?.source === content ? edited.text : content;
  const label = receipt?.source === value ? receipt.text : "";
  const setLabel = (text: string) => setReceipt({ source: value, text });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setLabel("Copied. Paste into Muse or your dot.");
    } catch {
      ref.current?.focus();
      ref.current?.select();
      setLabel("Text selected. Use Copy on your device.");
    }
  };
  const share = async () => {
    try {
      await navigator.share({ text: value, title: "Daymark · " + md(d) });
      setLabel("Shared through your device.");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setLabel("Use Copy instead.");
    }
  };
  return (
    <Dialog
      title="Plan with an assistant"
      actions={
        <>
          {typeof navigator.share === "function" && (
            <button className="btn outline" onClick={share}>
              <Share2 size={16} />
              Share
            </button>
          )}
          <div className="grow" />
          <button className="btn ghost" onClick={close}>
            Done
          </button>
          <button className="btn primary" onClick={copy}>
            <Copy size={17} />
            Copy plan
          </button>
        </>
      }
    >
      <div className="how-to">
        <strong>ChatGPT & Dot</strong>
        <p>
          {localApp
            ? "Copy the brief below into a chat. This local planner only shares what you choose to paste."
            : "Look for Daymark in ChatGPT’s personal plugins. If available, enable it for your dot under Customize → Plugins. Ask it to read your plan, add an event, or complete a task."}
        </p>
      </div>
      <p className="hint">
        For Muse or a manual handoff, review and edit this text. Nothing is sent automatically.
        Links, locations and your notebook stay out.
      </p>
      <label>
        Day
        <input type="date" value={d} onChange={(e) => setDay(e.target.value)} />
      </label>
      <label className="check-field">
        <input type="checkbox" checked={details} onChange={() => setDetails(!details)} />
        Include task and event notes
      </label>
      {entries.some((e) => e.sample) && (
        <label className="check-field">
          <input type="checkbox" checked={examples} onChange={() => setExamples(!examples)} />
          Include examples
        </label>
      )}
      <textarea
        ref={ref}
        aria-label="Text to share"
        rows={9}
        value={value}
        onChange={(e) => setEdited({ source: content, text: e.target.value })}
      />
      {label && (
        <p role="status" className="notice-line">
          {label}
        </p>
      )}
    </Dialog>
  );
}
function Backup() {
  const { store, commit } = usePlanner();
  const [fileAction, setFileAction] = useState<FileAction | null>(null);
  const [toAdd, setToAdd] = useState<Entry[]>([]);
  const [message, setMessage] = useState("");
  const [replace, setReplace] = useState(false);
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const preview = (data: Entry[]) => {
    setToAdd(data);
    setReplace(false);
    setMessage(
      data.length +
        " entries in this backup. Matching entries will be kept unless you choose to replace them.",
    );
  };
  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setToAdd([]);
    setMessage("");
    setLoading(true);
    try {
      if (file.size > 18_000_000) throw Error();
      const content = JSON.parse(await file.text());
      if (content?.format === encryptedFormat) setFileAction({ kind: "open", file: content });
      else preview(previewBackup(content));
    } catch {
      setMessage("Choose a Daymark JSON backup under 18 MB.");
    } finally {
      setLoading(false);
      if (input.current) input.current.value = "";
    }
  };
  const restore = () => {
    const ops = toAdd.filter((e) => replace || !store.current(e.id)).map(put);
    if (!ops.length) {
      setMessage("All entries already exist.");
      return;
    }
    if (commit(ops, "Restored " + ops.length + " entries", ops.length < 100)) {
      setToAdd([]);
      setMessage("");
      setReplace(false);
    }
  };
  return (
    <section className="paper preferences">
      <h2>Backup & restore</h2>
      <p className="hint">
        Backups contain your planner and notes. Sample entries and calendar subscription links are
        excluded. Store the key separately from an encrypted backup.
      </p>
      <div className="inline wrap">
        <button className="btn primary" onClick={() => setFileAction({ kind: "create" })}>
          <LockKeyhole size={17} />
          Encrypt backup
        </button>
        <button className="btn outline" onClick={() => input.current?.click()} disabled={loading}>
          <Upload size={17} />
          Restore a file
        </button>
        <input
          hidden
          type="file"
          ref={input}
          accept=".json,application/json"
          onChange={read}
          aria-label="Daymark backup"
        />
      </div>
      <button className="text-link" onClick={() => setFileAction({ kind: "plain" })}>
        <Download size={16} /> Download unencrypted JSON
      </button>
      {fileAction && (
        <BackupDialog action={fileAction} close={() => setFileAction(null)} preview={preview} />
      )}
      {message && (
        <p role="status" className="hint">
          {message}
        </p>
      )}
      {!!toAdd.length && (
        <>
          <label className="check-field">
            <input type="checkbox" checked={replace} onChange={() => setReplace(!replace)} />
            Replace matching entries
          </label>
          <div className="inline">
            <button className="btn primary" onClick={restore}>
              Restore entries
            </button>
            <button
              className="btn ghost"
              onClick={() => {
                setToAdd([]);
                setMessage("");
              }}
            >
              Cancel
            </button>
          </div>
        </>
      )}
    </section>
  );
}
function Preferences() {
  const {
    prefs,
    commit,
    person,
    entries,
    store,
    status,
    open,
    go,
    device,
    notify,
    theme,
    setTheme,
  } = usePlanner();
  const [draft, setDraft] = useState(prefs);
  const [confirmSignOut, setConfirm] = useState(false);
  const [offline, setOffline] = useState(() => {
    try {
      return localStorage.getItem(store.storageKey + ".offline") === "yes";
    } catch {
      return false;
    }
  });
  const [warming, setWarming] = useState(false);
  const toggleOffline = async () => {
    setWarming(true);
    const ok = await warmOffline(!offline, offline);
    if (ok) {
      try {
        localStorage.setItem(store.storageKey + ".offline", offline ? "no" : "yes");
      } catch {}
      setOffline(!offline);
      notify(offline ? "Offline reopening disabled" : "Offline access saved on this device");
    } else {
      if (!offline) await warmOffline(false, true);
      notify("Open Daymark in Safari, Chrome or Edge while online and try again.");
    }
    setWarming(false);
  };
  const patch = (p: Partial<Prefs>) => setDraft((old) => ({ ...old, ...p }));
  const zones = [
    ...new Set([
      prefs.zone,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      "UTC",
      ...(Intl.supportedValuesOf?.("timeZone") || []),
    ]),
  ];
  const save = () => {
    if (commit([put(draft)], "Preferences saved", false)) setDraft(draft);
  };
  const signOut = async () => {
    await store.sync();
    if (Object.keys(store.data.pending).length) {
      notify("Sync your remaining changes before signing out.");
      return;
    }
    await warmOffline(false, true);
    try {
      localStorage.removeItem(store.storageKey + ".offline");
      localStorage.removeItem(store.storageKey);
      localStorage.removeItem(store.storageKey + ".device");
      localStorage.removeItem(store.storageKey + ".device.timer");
      localStorage.removeItem(store.storageKey + ".device.recent");
    } catch {}
    location.assign(new URL("/signout-with-chatgpt?return_to=/", location.origin).href);
  };
  return (
    <div className="stack settings-wrap">
      <div className="section-top">
        <h1>Preferences</h1>
        <button className="btn outline" onClick={() => open({ type: "help" })}>
          <Keyboard size={18} />
          Shortcuts
        </button>
      </div>
      <div className="preferences-grid">
        <div className="stack">
          <section className="paper preferences">
            <h2>My planner</h2>
            <div>
              <div className="field-label">Appearance on this device</div>
              <div className="segments equal theme-picker">
                {(["light", "dark", "system"] as const).map((t) => {
                  const Icon = t === "dark" ? Moon : t === "light" ? Sun : MonitorSmartphone;
                  return (
                    <button aria-pressed={t === theme} key={t} onClick={() => setTheme(t)}>
                      <Icon size={16} />
                      {t[0].toUpperCase() + t.slice(1)}
                    </button>
                  );
                })}
              </div>
            </div>
            <label>
              Display name
              <input
                value={draft.name}
                maxLength={48}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="Your name"
              />
            </label>
            <div className="fields">
              <label>
                Week starts on
                <select
                  value={draft.monday ? "Mon" : "Sun"}
                  onChange={(e) => patch({ monday: e.target.value === "Mon" })}
                >
                  <option value="Mon">Monday</option>
                  <option value="Sun">Sunday</option>
                </select>
              </label>
              <label>
                Clock
                <select
                  value={draft.military ? "24" : "12"}
                  onChange={(e) => patch({ military: e.target.value === "24" })}
                >
                  <option value="12">12 hour</option>
                  <option value="24">24 hour</option>
                </select>
              </label>
            </div>
            <label>
              Planner time zone
              <select value={draft.zone} onChange={(e) => patch({ zone: e.target.value })}>
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            <p className="hint close-hint">
              {localApp
                ? "Your plan uses this time zone."
                : "Times use this zone across devices."}{" "}
              Changing zones keeps existing entries at their written clock time.
            </p>
            <h3>Planning window</h3>
            <div className="fields">
              <label>
                Start
                <input
                  type="time"
                  value={draft.start}
                  onChange={(e) => patch({ start: e.target.value })}
                />
              </label>
              <label>
                End
                <input
                  type="time"
                  value={draft.end}
                  onChange={(e) => patch({ end: e.target.value })}
                />
              </label>
            </div>
            <label>
              New event reminders
              <select
                value={draft.reminder}
                onChange={(e) => patch({ reminder: +e.target.value })}
              >
                {reminders.map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <h3>Focus timer</h3>
            <div className="fields">
              <label>
                Focus minutes
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={draft.focus || ""}
                  onChange={(e) => patch({ focus: Math.floor(+e.target.value) })}
                />
              </label>
              <label>
                Break minutes
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={draft.rest || ""}
                  onChange={(e) => patch({ rest: Math.floor(+e.target.value) })}
                />
              </label>
            </div>
            {draft.start >= draft.end && (
              <p className="error">End time should follow start time.</p>
            )}
            <button
              className="btn primary"
              disabled={!entrySchema.safeParse(draft).success || draft.start >= draft.end}
              onClick={save}
            >
              Save preferences
            </button>
          </section>
        </div>
        <div className="stack">
          <AccountSettings />
          <section className="paper preferences">
            <h2>{localApp ? "Storage & devices" : "Account & devices"}</h2>
            <p className="hint inline">
              <StatusIcon status={status} />
              {store.protected ? status : statusLabel(status)}
            </p>
            <button className="pref-link" onClick={() => open({ type: "install" })}>
              <MonitorSmartphone />
              Add a device
              <ChevronRight />
            </button>
            <button className="pref-link" onClick={() => open({ type: "alerts" })}>
              <Bell />
              Device alerts {device.enabled ? "on" : "off"}
              <ChevronRight />
            </button>
            <button className="pref-link" onClick={() => go("Connections")}>
              <Link2 />
              Connections
              <ChevronRight />
            </button>
            <button className="pref-link" onClick={() => open({ type: "filters" })}>
              <CalendarDays />
              Manage calendars
              <ChevronRight />
            </button>
            {entries.some((e) => e.sample) && (
              <button className="pref-link" onClick={() => open({ type: "samples" })}>
                <Trash2 />
                Clear sample plan
                <ChevronRight />
              </button>
            )}
            {person && !localApp && (
              <button className="pref-link" onClick={() => setConfirm(true)}>
                <LogOut />
                Sign out
                <ChevronRight />
              </button>
            )}
          </section>
          {store.protected ? null : localApp ? (
            <StorageCard />
          ) : (
            <section className="paper preferences">
              <h2>Offline access</h2>
              <p className="hint">
                Allow this browser to reopen Daymark without a connection. Anyone using this
                browser could view the saved plan offline. Enable only on your personal devices.
              </p>
              <button className="btn outline" disabled={warming} onClick={toggleOffline}>
                <Wifi size={16} />
                {warming
                  ? "Preparing…"
                  : offline
                    ? "Disable offline access"
                    : "Enable offline access"}
              </button>
            </section>
          )}
          <Backup />
          <section className="paper preferences">
            <h2>Export & share</h2>
            <button className="pref-link" onClick={() => open({ type: "export" })}>
              <Watch />
              Apple Watch & Calendar
              <ChevronRight />
            </button>
            <button className="pref-link" onClick={() => open({ type: "share" })}>
              <Sparkles />
              Preview assistant handoff
              <ChevronRight />
            </button>
          </section>
        </div>
      </div>
      {confirmSignOut && (
        <Dialog
          title="Sign out on this device?"
          onClose={() => setConfirm(false)}
          actions={
            <>
              <button className="btn ghost" onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button className="btn primary" onClick={signOut}>
                Sign out
              </button>
            </>
          }
        >
          <p>
            Daymark will sync your changes, remove this browser’s local copy and clear your device
            alerts and timer. Close any other Daymark tabs first.
          </p>
        </Dialog>
      )}
    </div>
  );
}

type DesktopState = {
  state: "linked" | "pending" | "off";
  code?: string;
  since?: number;
};
async function desktopStatus(id: string, action?: "allow" | "revoke", code?: string) {
  const res = await fetch("/api/desktop", {
    method: action ? "POST" : "GET",
    cache: "no-store",
    headers: { "X-Daymark-Account": id, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(12000),
    ...(action ? { body: JSON.stringify({ action, code }) } : {}),
  });
  if (!res.ok) throw Error();
  return (await res.json()) as DesktopState;
}
function DesktopDialog() {
  const { person, close } = usePlanner();
  const [data, setData] = useState<DesktopState>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(!!person);
  const [confirm, setConfirm] = useState(false);
  async function update(action?: "allow" | "revoke") {
    if (!person || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await desktopStatus(person.id, action, data?.code);
      setData(next);
      if (action) window.dispatchEvent(new Event("daymark:desktop"));
      setConfirm(false);
    } catch {
      setError("Couldn’t check the connection. Refresh to try again.");
    } finally {
      setBusy(false);
    }
  }
  const account = person?.id;
  useEffect(() => {
    if (!account) return;
    let active = true;
    void desktopStatus(account)
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) setError("Couldn’t check the connection. Refresh to try again.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [account]);
  const linked = data?.state === "linked",
    pending = data?.state === "pending";
  return (
    <Dialog
      title="Wallpaper Engine"
      actions={
        <>
          <button className="btn ghost" onClick={confirm ? () => setConfirm(false) : close}>
            {confirm ? "Cancel" : "Close"}
          </button>
          {person &&
            (pending ? (
              <button className="btn primary" disabled={busy} onClick={() => update("allow")}>
                Link this PC
              </button>
            ) : linked ? (
              <button
                className={"btn " + (confirm ? "danger" : "outline")}
                disabled={busy}
                onClick={() => (confirm ? update("revoke") : setConfirm(true))}
              >
                {confirm ? "Confirm disconnect" : "Disconnect"}
              </button>
            ) : (
              <button className="btn primary" disabled={busy} onClick={() => update()}>
                Refresh
              </button>
            ))}
        </>
      }
    >
      <div className="notice-line">
        <Monitor size={23} />
        <strong>
          {!person
            ? "Sign in to connect a PC"
            : linked
              ? "Daymark Link is connected"
              : pending
                ? "Connection request from Daymark Link"
                : busy
                  ? "Checking connection…"
                  : "No linked PC"}
        </strong>
      </div>
      {confirm ? (
        <p>
          Disconnecting stops the desktop from reading and updating this planner. Your records
          stay here. The wallpaper clock and focus timer will still work.
        </p>
      ) : (
        <>
          {pending && (
            <p>
              Compare this code with the one in Daymark Link on your PC. Only link the computer if
              the codes match.
            </p>
          )}
          {data?.code && (
            <div className="how-to">
              <strong>PC code · {data.code}</strong>
              {linked && data.since && (
                <p>Connected on {new Date(data.since).toLocaleDateString()}</p>
              )}
            </div>
          )}
          {data?.state === "off" && (
            <p>
              On Windows, open Daymark Link from the notification area. Choose{" "}
              <strong>Connect this PC</strong>, then refresh here.
            </p>
          )}
          <p>
            The wallpaper shows an agenda, tasks and habits for the day you select. Click Reveal
            to show titles for 30 seconds. It can mark tasks and habit check-ins complete or
            reopen them.
          </p>
          {linked && (
            <p>
              Choose <strong>Keep updating with Daymark Link</strong> when you connect or manage a
              calendar to refresh it with the browser closed.
            </p>
          )}
          <p className="hint">
            Anyone at your unlocked desktop can use these controls. Notes, locations, meeting
            links and calendar feed addresses stay private.
          </p>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </Dialog>
  );
}
