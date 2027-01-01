"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { type DeviceOptions, type TimerState, type View } from "./workspace";
import { type Item, isItem, put, uid } from "@/lib/model";
import {
  minutes,
  occurs,
  pad,
  addDays,
  displayTime,
  effectiveReminder,
  leaveBy,
  md,
} from "@/lib/dates";

export const formatCountdown = (sec: number) => pad(Math.floor(sec / 60)) + ":" + pad(sec % 60);
const initialDevice: DeviceOptions = {
  enabled: false,
  brief: "08:00",
  wrap: "20:00",
  quietStart: "22:00",
  quietEnd: "07:00",
  sound: true,
};
const temporary = new Map<string, unknown>();
function read<T>(key: string, fallback: T): T {
  if (key.startsWith("daymark.locked.")) return (temporary.get(key) as T) ?? fallback;
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  if (key.startsWith("daymark.locked.")) {
    temporary.set(key, v);
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* In-memory controls still work. */
  }
}
import { asset } from "@/lib/platform";
export async function desktopAlert(title: string, body: string, tag: string, link = "/") {
  if (!("Notification" in window) || Notification.permission !== "granted") return false;
  const opts = {
    body,
    tag,
    icon: asset("icon-192.png"),
    badge: asset("icon-192.png"),
    data: { link },
  };
  try {
    const sw =
      "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (sw?.active) await sw.showNotification(title, opts);
    else {
      const n = new Notification(title, opts);
      n.onclick = () => {
        window.focus();
        n.close();
      };
    }
    return true;
  } catch {
    return false;
  }
}
let audio: AudioContext | undefined;
export function prepareSound() {
  if (typeof AudioContext === "undefined") return;
  try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => {});
  } catch {}
}
function ping() {
  if (!audio || audio.state !== "running") return;
  const osc = audio.createOscillator(),
    gain = audio.createGain(),
    time = audio.currentTime;
  osc.frequency.value = 740;
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(0.09, time + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.75);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(time + 0.8);
}
export const isQuiet = (time: string, d: DeviceOptions) =>
  d.quietStart === d.quietEnd
    ? false
    : d.quietStart < d.quietEnd
      ? time >= d.quietStart && time < d.quietEnd
      : time >= d.quietStart || time < d.quietEnd;
type Input = Pick<
  View,
  "store" | "notify" | "entries" | "now" | "prefs" | "commit" | "go" | "date"
>;
export function useEngagement({ store, notify, entries, now, prefs, commit, go, date }: Input) {
  const key = store.storageKey + ".device";
  useEffect(
    () => () => {
      if (!store.protected) return;
      for (const name of [key, key + ".timer", key + ".recent"]) temporary.delete(name);
    },
    [key, store],
  );
  const [device, setOptions] = useState(() => read(key, initialDevice));
  const [timer, setClock] = useState<TimerState | null>(() => read(key + ".timer", null));
  const [seconds, setSeconds] = useState(() =>
    timer
      ? timer.until
        ? Math.max(0, Math.ceil((timer.until - Date.now()) / 1000))
        : timer.remaining
      : 0,
  );
  const finishing = useRef(false);
  const setDevice = useCallback(
    (next: DeviceOptions) => {
      setOptions(next);
      save(key, next);
    },
    [key],
  );
  const setTimer = useCallback(
    (next: TimerState | null) => {
      setClock(next);
      save(key + ".timer", next);
      setSeconds(
        next
          ? next.until
            ? Math.max(0, Math.ceil((next.until - Date.now()) / 1000))
            : next.remaining
          : 0,
      );
      if (next && next.until > 0) prepareSound();
    },
    [key],
  );
  useEffect(() => {
    const listen = (e: StorageEvent) => {
      if (e.key === key) setOptions(read(key, initialDevice));
      if (e.key === key + ".timer") {
        const saved = read<TimerState | null>(key + ".timer", null);
        setClock(saved);
        setSeconds(
          saved
            ? saved.until
              ? Math.max(0, Math.ceil((saved.until - Date.now()) / 1000))
              : saved.remaining
            : 0,
        );
      }
    };
    window.addEventListener("storage", listen);
    return () => window.removeEventListener("storage", listen);
  }, [key]);
  const focus = (task?: Item, at?: string) => {
    if (timer && timer.task !== task?.id) {
      go("Focus");
      notify("Finish or reset your current timer to switch tasks.");
      return;
    }
    if (!timer) {
      const total = prefs.focus * 60;
      setTimer({
        label: task?.title || "Focus session",
        task: task?.id,
        at: at || now.date,
        total,
        remaining: total,
        until: 0,
        rest: false,
      });
    }
    go("Focus");
  };
  const finish = useCallback(() => {
    if (!timer || finishing.current) return;
    finishing.current = true;
    const rest = timer.rest;
    const elapsed =
      timer.total -
      (timer.until ? Math.max(0, Math.ceil((timer.until - Date.now()) / 1000)) : timer.remaining);
    const worked = Math.min(timer.total / 60, Math.floor(elapsed / 60));
    if (!rest && worked > 0) {
      commit([
        put({
          kind: "session",
          id: uid(),
          title: timer.label,
          date: now.date,
          minutes: worked,
          task: timer.task,
          created: Date.now(),
        }),
      ]);
    }
    setTimer(null);
    const title = rest
      ? "Break complete"
      : worked
        ? worked + " focused minute" + (worked !== 1 ? "s" : "") + " saved"
        : "Timer stopped";
    const startBreak = () => {
      const total = prefs.rest * 60;
      setTimer({
        label: "Take a break",
        at: now.date,
        total,
        remaining: total,
        rest: true,
        until: Date.now() + total * 1000,
      });
      go("Focus");
    };
    notify(
      rest || !worked
        ? title
        : { message: title, action: "Take a break", fn: startBreak, expire: 15000 },
    );
    if (elapsed >= timer.total && !isQuiet(now.time, device)) {
      if (device.sound) ping();
      if (device.enabled)
        void desktopAlert(
          title,
          store.protected ? "Open Daymark to continue." : timer.label,
          "focus",
          "/?view=Focus",
        );
    }
    queueMicrotask(() => {
      finishing.current = false;
    });
  }, [timer, device, commit, notify, now, prefs, setTimer, go, store.protected]);
  useEffect(() => {
    if (!timer?.until || !date) return;
    const update = () => {
      const n = Math.max(0, Math.ceil((timer.until - Date.now()) / 1000));
      setSeconds(n);
      if (n === 0) {
        const current = read<TimerState | null>(key + ".timer", timer);
        if (current?.until === timer.until) finish();
      }
    };
    update();
    const interval = setInterval(update, 500);
    return () => clearInterval(interval);
  }, [timer, finish, key, date]);
  useEffect(() => {
    document.title = (timer ? formatCountdown(seconds) + " · " : "") + "Daymark · 2027 Planner";
  }, [seconds, timer]);
  useEffect(() => {
    if (!date || isQuiet(now.time, device)) return;
    const checked = read<Record<string, number>>(key + ".recent", {});
    const ts = Date.now();
    const fire = (id: string, title: string, body: string, link: string, snooze = false) => {
      if (checked[id] && Math.abs(checked[id]) > ts) return;
      const again = () => {
        const seen = read<Record<string, number>>(key + ".recent", {});
        seen[id] = -(Date.now() + 10 * 60000);
        save(key + ".recent", seen);
      };
      checked[id] = ts + 48 * 3600000;
      save(
        key + ".recent",
        Object.fromEntries(
          Object.entries(checked).filter(([, t]) => Math.abs(t) > ts - 12 * 3600000),
        ),
      );
      notify({
        message: title + " · " + body,
        action: snooze ? "Snooze 10 min" : "Open",
        fn: snooze ? again : () => go("Today", now.date),
        expire: 20000,
      });
      if (device.enabled) {
        if (store.protected)
          void desktopAlert(
            "Daymark reminder",
            "Open your private planner for details.",
            "daymark-private",
          );
        else void desktopAlert(title, body, id, link);
      }
      if (device.enabled && device.sound) ping();
    };
    const items = entries.filter(isItem).filter((x) => !x.sample);
    const today = items.filter((t) => occurs(t, now.date));
    if (device.enabled && (now.time === device.brief || now.time === device.wrap)) {
      const tasks = today.filter((i) => i.kind === "task");
      const left = tasks.filter((i) => !i.done.includes(now.date)).length;
      const n = today.length - tasks.length;
      const start = now.time === device.brief;
      fire(
        now.date + now.time,
        start ? "A look at your day" : "Time to wind down",
        start
          ? n +
              " event" +
              (n === 1 ? "" : "s") +
              " and " +
              left +
              " open task" +
              (left === 1 ? "" : "s") +
              "."
          : tasks.length - left + " of " + tasks.length + " tasks complete. Plan tomorrow?",
        "/",
      );
    }
    for (const it of items) {
      const reminder = effectiveReminder(it, prefs);
      if (reminder < 0) continue;
      const days = Math.ceil(reminder / 1440);
      for (let i = -1; i <= days; i++) {
        const d = addDays(now.date, i);
        if (!occurs(it, d) || it.done.includes(d)) continue;
        const at = minutes(it.time || "09:00") + i * 1440 - reminder;
        const id = it.id + d + it.time + reminder;
        const snoozed = checked[id] < 0 && -checked[id] <= ts && ts + checked[id] < 120000;
        if (at !== minutes(now.time) && !snoozed) continue;
        fire(
          id,
          it.title,
          (i === 1 ? "Tomorrow · " : i ? md(d) + " · " : "") +
            displayTime(it.time, prefs.military) +
            (leaveBy(it, prefs) ? " · " + leaveBy(it, prefs) : ""),
          "/?item=" + it.id + "&date=" + d,
          true,
        );
      }
    }
  }, [device, now, entries, notify, date, key, go, prefs, store.protected]);
  return { device, setDevice, timer, setTimer, seconds, focus, finish };
}
