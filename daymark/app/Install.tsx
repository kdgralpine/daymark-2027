"use client";

import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  FolderOpen,
  Monitor,
  Share,
  WifiOff,
} from "lucide-react";
import { useAccount } from "./Account";
import { pagesApp, releases, setupUrl, webHome, windowsApp } from "@/lib/platform";
import { Dialog, usePlanner } from "./workspace";

type InstallPrompt = Event & { prompt: () => Promise<{ outcome: string }> };
let promptEvent: InstallPrompt | null = null;
const eventName = "daymark:install-available";
if (pagesApp && typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event as InstallPrompt;
    window.dispatchEvent(new Event(eventName));
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    window.dispatchEvent(new Event(eventName));
  });
}
const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  !!(navigator as Navigator & { standalone?: boolean }).standalone;

export function InstallShortcut() {
  const { open } = usePlanner();
  const [visible, setVisible] = useState(!standalone());
  useEffect(() => {
    function hide() {
      setVisible(false);
    }
    window.addEventListener("appinstalled", hide);
    return () => window.removeEventListener("appinstalled", hide);
  }, []);
  return visible ? (
    <button
      className="install-shortcut"
      aria-label="Install Daymark"
      title="Install Daymark"
      onClick={() => open({ type: "install" })}
    >
      <Download size={18} />
      <span>Install</span>
    </button>
  ) : null;
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  return (
    <>
      <button
        className="text-link"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          } catch {
            setManual(true);
          }
        }}
      >
        {copied ? <Check size={16} /> : <Copy size={16} />}
        {copied ? "Copied" : label}
      </button>
      {manual && (
        <input aria-label={label} readOnly value={value} onFocus={(e) => e.target.select()} />
      )}
    </>
  );
}

export function InstallGuide() {
  const { close, go, open } = usePlanner();
  const account = useAccount();
  const destination = account?.home || webHome;
  const [available, setAvailable] = useState(!!promptEvent);
  const [installed, setInstalled] = useState(pagesApp && standalone());
  const [code, setCode] = useState("");
  const appleTouch =
    /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const mac = !appleTouch && /Mac/i.test(navigator.platform);
  const onWindows = !appleTouch && !mac && /Win/i.test(navigator.platform);
  useEffect(() => {
    const changed = () => setAvailable(!!promptEvent);
    const done = () => setInstalled(true);
    window.addEventListener(eventName, changed);
    window.addEventListener("appinstalled", done);
    void import("qrcode")
      .then((q) =>
        q.default.toDataURL(destination, { width: 310, margin: 2, color: { dark: "#104338" } }),
      )
      .then(setCode)
      .catch(() => {});
    return () => {
      window.removeEventListener(eventName, changed);
      window.removeEventListener("appinstalled", done);
    };
  }, [destination]);
  const install = async () => {
    const next = promptEvent;
    if (!next) return;
    promptEvent = null;
    setAvailable(false);
    try {
      if ((await next.prompt()).outcome === "accepted") setInstalled(true);
    } catch {
      /* Manual steps remain visible. */
    }
  };
  return (
    <Dialog
      title={windowsApp || installed ? "Daymark on another device" : "Install Daymark"}
      actions={
        <>
          <button className="text-link" onClick={() => open({ type: "export" })}>
            Apple Watch
          </button>
          <div className="grow" />
          <button className="btn primary" onClick={close}>
            Done
          </button>
        </>
      }
    >
      <div className="install-art" aria-hidden="true" />
      {!windowsApp && !installed && (
        <div className="how-to">
          <strong>
            {appleTouch
              ? "Add to your Home Screen"
              : mac
                ? "Keep Daymark in your Dock"
                : "Install the web app"}
          </strong>
          {appleTouch ? (
            <p>
              In Safari, tap <Share size={15} aria-label="Share" /> <b>Share</b>, then{" "}
              <b>Add to Home Screen</b>. Turn on <b>Open as Web App</b> if shown, then tap{" "}
              <b>Add</b>.
            </p>
          ) : mac ? (
            <p>
              In Safari on macOS Sonoma or later, choose <b>File → Add to Dock</b> and confirm
              with <b>Add</b>. In Chrome, use the install option in the browser menu.
            </p>
          ) : (
            <p>
              Use the install button in Chrome or Edge, or choose <b>Install Daymark</b> or{" "}
              <b>Add to Home screen</b> in the browser menu.
            </p>
          )}
          {available && (
            <button className="btn primary" onClick={install}>
              <Download size={17} />
              Install web app
            </button>
          )}
        </div>
      )}
      {installed && (
        <p className="notice-line">
          <Check size={20} />
          The Daymark web app is installed on this device.
        </p>
      )}
      {!windowsApp && onWindows && (
        <div className="how-to">
          <strong>Prefer the Windows app?</strong>
          <p>
            Use live calendar feeds and connect Wallpaper Engine with the local planner in the
            Windows x64 download.
          </p>
          <a className="text-link" href={setupUrl} target="_blank" rel="noreferrer">
            <Download size={16} />
            Download Windows installer
          </a>
        </div>
      )}
      <div className="qr-block">
        {code && (
          <img src={code} width={134} height={134} alt="Scan to open the Daymark web app" />
        )}
        <div>
          <h3>Open on another device</h3>
          <p className="hint">
            {account?.signed
              ? "Scan the code, then sign in with the same Gmail address. The code contains only the app link."
              : account
                ? "This code opens Daymark on your other device. Sign in there to sync an account. The code contains only the app link."
                : "Scan the code or share the app link. Your records stay on this device."}
          </p>
          <CopyButton label="Copy app link" value={destination} />
        </div>
      </div>
      <p className="hint">
        {account?.signed
          ? "Use your saved recovery key to unlock the planner. Never send your key in chat or email."
          : "Each local installation has a separate plan. Make a private backup before switching devices, changing browsers or clearing site data. Restore it in Settings on your new device."}
      </p>
      <button
        className="text-link"
        onClick={() => {
          close();
          go("Settings");
        }}
      >
        Open backup settings <ArrowUpRight size={16} />
      </button>
    </Dialog>
  );
}

export function StorageCard() {
  const [ready, setReady] = useState(windowsApp);
  useEffect(() => {
    if (!pagesApp || !("serviceWorker" in navigator)) return;
    let active = true;
    void navigator.serviceWorker.ready.then(() => {
      if (active) setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="paper preferences">
      <h2>{windowsApp ? "Windows app" : "Web app"}</h2>
      <p className="hint inline">
        {ready ? <Check size={17} /> : <WifiOff size={17} />}
        {ready ? "Ready to open offline" : "Connect to the internet to finish offline setup."}
      </p>
      <p className="hint">
        {windowsApp
          ? "Your planner lives in your Windows profile. Calendar updates need a connection. Close the window to keep Daymark in the tray, or choose Quit Daymark from its menu."
          : "Your planner lives in this browser or installed app. Clearing site data can erase your plan. Save a backup regularly."}
      </p>
      <a className="text-link" href={releases} target="_blank" rel="noreferrer">
        See GitHub releases <ArrowUpRight size={16} />
      </a>
    </section>
  );
}

type Desk = { enabled: boolean; project?: string; startup: boolean };
async function command(action: string): Promise<Desk> {
  const r = await fetch("/api/wallpaper", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
    cache: "no-store",
  });
  if (!r.ok) throw Error("Unavailable");
  return r.json();
}
export function WallpaperSetup() {
  const { close, store } = usePlanner();
  const [state, setState] = useState<Desk>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (windowsApp)
      void command("status")
        .then(setState)
        .catch(() => setError("Close this panel and try again."));
  }, []);
  const run = async (action: string) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setState(await command(action));
    } catch {
      setError(
        "Couldn’t update this setting. Check that your Windows profile is writable and try again.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="Wallpaper Engine"
      actions={
        <>
          {!store.protected && windowsApp && state?.enabled && (
            <button
              className="text-link danger-text"
              disabled={busy}
              onClick={() => run("disable")}
            >
              Disconnect
            </button>
          )}
          <div className="grow" />
          <button className="btn primary" onClick={close}>
            Done
          </button>
        </>
      }
    >
      <div className="install-art lake-art" aria-hidden="true" />
      {store.protected ? (
        <p>
          This account stays off the desktop wallpaper. Open the local planner on your Windows PC
          to manage Wallpaper Engine.
        </p>
      ) : !windowsApp ? (
        <>
          <p>
            The interactive wallpaper is included with Daymark for Windows x64. It uses the plan
            saved in the Windows app and requires Wallpaper Engine, sold separately.
          </p>
          <p className="hint">
            To bring your web plan over, save a backup in Settings, then restore it in the Windows
            app.
          </p>
          <a className="text-link" href={releases} target="_blank" rel="noreferrer">
            <Download size={18} />
            Get the Windows app
          </a>
        </>
      ) : (
        <>
          <p className="notice-line">
            <Monitor size={23} />
            {state?.enabled ? "Connected to this PC" : "Bring your day to the desktop"}
          </p>
          <p>
            View your week, start a focus timer and check off tasks or habits. Wallpaper Engine is
            required. Your display settings stay as they are until you choose a wallpaper.
          </p>
          <p className="hint">
            Titles stay hidden until you click Reveal. Anyone at an unlocked PC can reveal titles
            and check off items. Keep the running project private.
          </p>
          {state?.enabled && state.project ? (
            <div className="how-to">
              <strong>Open the project in Wallpaper Engine</strong>
              <p>
                Select your display, choose <b>Open Wallpaper → Open from File</b>, then paste the
                path below and open <b>project.json</b>.
              </p>
              <input
                aria-label="Wallpaper project path"
                readOnly
                value={state.project}
                onFocus={(e) => e.target.select()}
              />
              <div className="install-tools">
                <CopyButton label="Copy path" value={state.project} />
                <button className="text-link" disabled={busy} onClick={() => run("folder")}>
                  <FolderOpen size={16} />
                  Open folder
                </button>
              </div>
            </div>
          ) : (
            <button
              className="btn primary"
              disabled={!state || busy}
              onClick={() => run("enable")}
            >
              <Monitor size={17} />
              {busy ? "Preparing…" : "Enable wallpaper"}
            </button>
          )}
          {state && (
            <label className="check-field">
              <input
                type="checkbox"
                disabled={busy}
                checked={state.startup}
                onChange={(e) => run(e.target.checked ? "startup-on" : "startup-off")}
              />
              Start Daymark in the tray when I sign in
            </label>
          )}
          <p className="hint">
            Leave Daymark running in the tray to keep the wallpaper connected. The clock, art and
            local focus timer also work offline.
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}
