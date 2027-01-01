"use client";
import { useState, useMemo, useEffect, useCallback, useRef, useSyncExternalStore } from "react";
import {
  Bell,
  Search,
  Plus,
  PanelLeft,
  Menu,
  X,
  Check,
  ChevronDown,
  Ellipsis,
  RefreshCw,
  CircleAlert,
  Sun,
  Timer,
  CalendarDays,
} from "lucide-react";
import {
  makeHabit,
  makeItem,
  type Entry,
  type Item,
  type Operation,
  type Person,
  type Page,
  type Prefs,
  type List,
  type Habit,
  type Note,
  type Goal,
  type Session,
  type Update,
  put,
  uid,
  defaultPrefs,
  initialLists,
  addOrRemove,
  isItem,
} from "@/lib/model";
import { addDays, forYear, iso, minutes, hhmm, zoned, occurs, md } from "@/lib/dates";
import { PlannerStore } from "@/lib/sync";
import {
  Context,
  icons,
  mainNav,
  usePlanner,
  Brand,
  IconButton,
  palette,
  StatusIcon,
  type Layer,
  type Notice,
  type View,
  type Theme,
} from "./workspace";
import Today from "./Today";
import { Layers } from "./Layers";
import { Pages } from "./Pages";
import { useEngagement, formatCountdown } from "./engagement";
import { useFeeds } from "./useFeeds";
import { warmOffline } from "@/lib/device";
import { localApp, windowsApp, pagesApp, statusLabel } from "@/lib/platform";
import { InstallShortcut } from "./Install";
import { AccountShortcut, useAccount } from "./Account";

const pages = Object.keys(icons) as Page[];
const startPage = (p: string | null): Page =>
  p && pages.includes(p as Page) ? (p as Page) : "Today";
const dateRE = /^(19|20|21)\d\d-\d\d-\d\d$/;
const isDate = (s: string | null): s is string =>
  !!s && dateRE.test(s) && iso(new Date(s + "T12:00:00")) === s;

function Sidebar({ drawer, hide }: { drawer: boolean; hide: () => void }) {
  const account = useAccount();
  const {
    page,
    go,
    now,
    date,
    lists,
    toggleList,
    hidden,
    prefs,
    updates,
    items,
    create,
    edit,
    status,
    timer,
    seconds,
  } = usePlanner();
  const count = items.filter(
    (i) => i.kind === "task" && occurs(i, date) && !i.done.includes(date),
  ).length;
  const unread = updates.filter((u) => !u.read).length;
  const name = prefs.name.trim();
  const initials = name
    .split(/\s+/)
    .map((x) => x[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const navButton = (p: Page) => {
    const Icon = icons[p];
    const n = p === "Tasks" ? count : p === "Inbox" ? unread : 0;
    return (
      <button
        key={p}
        title={p}
        className={"navbtn" + (page === p ? " selected" : "")}
        aria-current={page === p ? "page" : undefined}
        onClick={() => {
          go(p, p === "Today" ? forYear(now.date) : date);
          hide();
        }}
      >
        <Icon size={20} strokeWidth={1.8} />
        <span>{p}</span>
        {n > 0 && <b className={p === "Inbox" ? "inbox-count" : ""}>{n > 99 ? "99+" : n}</b>}
        {p === "Focus" && timer && <b className="timer-badge">{formatCountdown(seconds)}</b>}
      </button>
    );
  };
  return (
    <>
      {drawer && (
        <button className="drawer-backdrop" onClick={hide} aria-label="Close navigation" />
      )}
      <aside className={"sidebar" + (drawer ? " showing" : "")} aria-label="Planner navigation">
        <div className="brand-row">
          <button
            aria-label="Daymark home"
            onClick={() => {
              go("Today", forYear(now.date));
              hide();
            }}
          >
            <Brand />
          </button>
          <IconButton className="drawer-close" label="Close menu" onClick={hide}>
            <X />
          </IconButton>
        </div>
        <div className="nav-scroll">
          <nav>{mainNav.map(navButton)}</nav>
          <div className="side-group">
            <div className="side-label">
              <span>My calendars</span>
              <IconButton label="New calendar" onClick={() => create("list")}>
                <Plus size={17} />
              </IconButton>
            </div>
            {lists.map((l) => (
              <div key={l.id} className="side-list" style={palette(l.color)}>
                <button
                  className="filter-list"
                  role="checkbox"
                  aria-checked={!hidden.includes(l.id)}
                  onClick={() => toggleList(l.id)}
                >
                  <span className="list-box">
                    {!hidden.includes(l.id) && <Check size={12} strokeWidth={3} />}
                  </span>
                  <span>{l.title}</span>
                </button>
                <IconButton label={"Edit " + l.title + " calendar"} onClick={() => edit(l)}>
                  <Ellipsis size={17} />
                </IconButton>
              </div>
            ))}
          </div>
        </div>
        <div className="nav-foot">
          <nav>
            {navButton("Connections")}
            {navButton("Settings")}
          </nav>
          <button
            className="account"
            onClick={() => {
              if (account) account.open();
              else go("Settings");
              hide();
            }}
          >
            <span className="avatar">{initials || <Sun size={20} />}</span>
            <span>
              <strong>{name || (account?.signed ? "Private planner" : "My planner")}</strong>
              <small className={"s-" + status.split(" ")[0]}>
                <StatusIcon status={status} />
                {account?.signed ? status : statusLabel(status)}
              </small>
            </span>
            <ChevronDown size={16} />
          </button>
        </div>
      </aside>
    </>
  );
}
function TopBar({
  collapse,
  showMenu,
  mini,
}: {
  collapse: () => void;
  showMenu: () => void;
  mini: boolean;
}) {
  const { page, updates, open, entries, date, now, go, timer, seconds, select } = usePlanner();
  const samples = entries.some((e) => e.sample);
  const unread = updates.filter((u) => !u.read).length;
  const [mac] = useState(
    () => typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform),
  );
  return (
    <header className="toolbar">
      <div className="tools-left">
        <IconButton
          label={mini ? "Expand sidebar" : "Collapse sidebar"}
          className="sidebar-toggle"
          onClick={collapse}
        >
          <PanelLeft size={20} />
        </IconButton>
        <IconButton label="Open menu" onClick={showMenu} className="menu-opener">
          <Menu />
        </IconButton>
        <span className="vertical-rule" />
        {page === "Today" && date !== forYear(now.date) ? (
          <button className="return-today" onClick={() => select(forYear(now.date))}>
            <CalendarDays size={17} />
            Today
          </button>
        ) : (
          <span className="page-title">{page}</span>
        )}
        {samples && (
          <button
            className="sample-mark"
            title="Clear the example entries"
            onClick={() => open({ type: "samples" })}
          >
            Sample plan <X size={13} />
          </button>
        )}
      </div>
      <div className="tools-right">
        <AccountShortcut />
        {pagesApp && <InstallShortcut />}
        {timer && page !== "Focus" && (
          <button onClick={() => go("Focus")} className="timer-link">
            <Timer size={18} />
            {formatCountdown(seconds)}
          </button>
        )}
        <button
          className="search-trigger"
          aria-keyshortcuts="Control+k Meta+k"
          title="Search"
          onClick={() => open({ type: "search" })}
        >
          <Search size={19} />
          <span>Search </span>
          <kbd>{mac ? "⌘" : "Ctrl"} K</kbd>
        </button>
        <IconButton
          label={"Notifications" + (unread ? ", " + unread + " unread" : "")}
          className="bell-button"
          onClick={() => open({ type: "notifications" })}
        >
          <Bell size={21} />
          {!!unread && <i />}
        </IconButton>
        <button
          className="btn primary add-new"
          aria-label="Add new"
          onClick={() => open({ type: "add" })}
        >
          <Plus size={20} strokeWidth={2.1} />
          <span>Add new</span>
        </button>
      </div>
    </header>
  );
}
function BottomNav({ show }: { show: () => void }) {
  const { page, go, now, updates } = usePlanner();
  return (
    <nav className="bottom-nav" aria-label="Mobile">
      {(["Today", "Calendar", "Tasks", "Inbox"] as const).map((p) => {
        const Icon = icons[p];
        return (
          <button
            key={p}
            className={page === p ? "active" : ""}
            aria-current={page === p ? "page" : undefined}
            onClick={() => go(p, p === "Today" ? forYear(now.date) : undefined)}
          >
            <Icon />
            {p}
            {p === "Inbox" && updates.some((u) => !u.read) && <i />}
          </button>
        );
      })}
      <button
        onClick={show}
        className={["Today", "Calendar", "Tasks", "Inbox"].includes(page) ? "" : "active"}
      >
        <Menu />
        More
      </button>
    </nav>
  );
}
export default function Planner({
  person,
  accountStore,
}: {
  person: Person;
  accountStore?: PlannerStore;
}) {
  const [store] = useState(() => accountStore ?? new PlannerStore(person));
  const { entries, status, ready, message } = useSyncExternalStore(
    store.subscribe,
    store.get,
    store.get,
  );
  const [page, setPage] = useState<Page>("Today");
  const [date, setDate] = useState("");
  const [layer, open] = useState<Layer | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setMode] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem("daymark.color");
      if (saved === "dark" || saved === "system") return saved;
    } catch {}
    return "light";
  });
  const [systemDark, setSystemDark] = useState(
    () => typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const dark = theme === "dark" || (theme === "system" && systemDark);
  const setTheme = (value: Theme) => {
    setMode(value);
    try {
      localStorage.setItem("daymark.color", value);
    } catch {}
  };
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const listener = () => setSystemDark(media.matches);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", dark ? "#0d2025" : "#f6f8f6");
  }, [dark]);
  const [drawer, setDrawer] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [clock, setClock] = useState(() => new Date());
  const lastToday = useRef("");
  const notify = useCallback(
    (n: string | Notice) => setNotice(typeof n === "string" ? { message: n } : n),
    [],
  );
  const prefs = useMemo(
    () => (entries.find((e) => e.kind === "prefs") as Prefs) || defaultPrefs(person?.name),
    [entries, person],
  );
  const now = useMemo(() => zoned(clock, prefs.zone), [clock, prefs.zone]);
  const lists = useMemo(
    () => [
      ...initialLists.map(
        (l) => (entries.find((e) => e.id === l.id && e.kind === "list") as List) || l,
      ),
      ...entries
        .filter((e): e is List => e.kind === "list" && !initialLists.some((l) => e.id === l.id))
        .sort((a, b) => a.title.localeCompare(b.title)),
    ],
    [entries],
  );
  const list = useCallback((id: string) => lists.find((l) => l.id === id) || lists[0], [lists]);
  const items = useMemo(() => entries.filter(isItem), [entries]);
  const visible = useMemo(() => items.filter((i) => !hidden.includes(i.list)), [items, hidden]);
  const habits = useMemo(() => entries.filter((e): e is Habit => e.kind === "habit"), [entries]);
  const updates = useMemo(
    () =>
      entries
        .filter((e): e is Update => e.kind === "update")
        .sort((a, b) => b.created - a.created),
    [entries],
  );
  const notes = useMemo(
    () =>
      entries
        .filter((e): e is Note => e.kind === "note")
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated),
    [entries],
  );
  const sessions = useMemo(
    () =>
      entries
        .filter((e): e is Session => e.kind === "session")
        .sort((a, b) => b.created - a.created),
    [entries],
  );
  const goals = useMemo(
    () =>
      entries
        .filter((e): e is Goal => e.kind === "goal")
        .sort((a, b) => a.date.localeCompare(b.date)),
    [entries],
  );
  const close = useCallback(() => open(null), []);
  const go = useCallback(
    (p: Page, d?: string) => {
      close();
      setDrawer(false);
      setPage(p);
      if (d) setDate(d);
      window.scrollTo({ top: 0, behavior: "instant" });
    },
    [close],
  );
  const select = useCallback(
    (d: string) => {
      setDate(d);
      close();
    },
    [close],
  );
  const edit = useCallback((entry: Entry, at?: string) => open({ type: "edit", entry, at }), []);
  const toggleList = (id: string) => setHidden((prev) => addOrRemove(prev, id));
  const commit = useCallback(
    (ops: Operation[], msg?: string, undo = true) => {
      if (!ops.length) return true;
      const previous = ops.map(({ id }) => ({ id, value: store.current(id) }));
      try {
        store.apply(ops);
        const written = ops.map(({ id }) => JSON.stringify(store.current(id)));
        if (msg)
          notify(
            !undo
              ? msg
              : {
                  message: msg,
                  action: "Undo",
                  fn: () => {
                    const restore = previous.filter(
                      ({ id }, i) => JSON.stringify(store.current(id)) === written[i],
                    );
                    if (restore.length === previous.length) {
                      store.apply(restore);
                      notify("Change undone");
                    } else notify("Some items have changed since this action.");
                  },
                },
          );
        return true;
      } catch {
        notify("Couldn’t save. Check the title, date and field lengths.");
        return false;
      }
    },
    [store, notify],
  );
  const toggleTask = (task: Item, d: string) => {
    const done = !task.done.includes(d);
    const remaining = visible.filter(
      (t) => t.kind === "task" && t.id !== task.id && occurs(t, d) && !t.done.includes(d),
    );
    commit(
      [put({ ...task, done: addOrRemove(task.done, d) })],
      done
        ? !remaining.length
          ? "All tasks done for " + md(d) + "!"
          : "Task completed"
        : "Task reopened",
    );
  };
  const toggleHabit = (h: Habit, d: string) => {
    commit(
      [put({ ...h, days: addOrRemove(h.days, d) })],
      h.days.includes(d) ? "Check-in removed" : h.title + " checked in",
    );
  };
  const create: View["create"] = useCallback(
    (kind, d = date || forYear(now.date), time, listId = "personal") => {
      let entry: Entry;
      if (kind === "task" || kind === "event") {
        let when = time ?? "";
        if (kind === "event" && time === undefined)
          when =
            d === now.date && minutes(now.time) < 1380
              ? hhmm(Math.max(minutes(prefs.start), Math.ceil((minutes(now.time) + 1) / 30) * 30))
              : "09:00";
        entry = makeItem(kind, d, {
          list: listId,
          time: when,
          reminder: when ? prefs.reminder : -1,
        });
      } else if (kind === "habit") entry = makeHabit("", "water", d);
      else if (kind === "list") entry = { kind, id: uid(), title: "", color: "rose" };
      else if (kind === "goal")
        entry = {
          kind,
          id: uid(),
          title: "",
          notes: "",
          date: d.slice(0, 4) + "-12-31",
          steps: [],
          list: listId,
        };
      else
        entry = {
          kind: "note",
          id: uid(),
          date: d,
          title: "",
          pinned: false,
          body: "",
          updated: Date.now(),
        };
      edit(entry);
    },
    [date, edit, now.date, now.time, prefs],
  );
  const engage = useEngagement({ store, notify, entries, now, prefs, commit, go, date });
  const feeds = useFeeds(store, notify, prefs, ready);
  useEffect(() => store.start(), [store]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), notice.expire || 5500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    const interval = setInterval(() => setClock(new Date()), 15000);
    const wake = () => setClock(new Date());
    window.addEventListener("focus", wake);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", wake);
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    // Consume launch parameters once after the store and the active render
    // have settled. A replaced mount must never clear another render's URL.
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (!date) {
        const params = new URLSearchParams(location.search);
        const d = params.get("date");
        const shown = isDate(d) ? d : forYear(now.date);
        setDate(shown);
        const setup = params.get("setup");
        if (setup === "w2w" || setup === "canvas" || setup === "teams") {
          setPage(setup === "w2w" ? "Work shifts" : "Connections");
          open(
            pagesApp || store.protected
              ? { type: "import", source: setup }
              : { type: "feed", provider: setup },
          );
        } else if (setup === "import-w2w") {
          setPage("Work shifts");
          open({ type: "import", source: "w2w" });
        } else if (setup === "desktop") {
          setPage("Connections");
          open({ type: "desktop" });
        } else if (setup === "watch" || setup === "devices" || setup === "alerts") {
          setPage("Connections");
          open({
            type: setup === "watch" ? "export" : setup === "devices" ? "install" : "alerts",
          });
        } else setPage(startPage(params.get("view")));
        if (params.get("add") === "task") create("task", shown);
        if (params.get("item")) {
          const found = store.current(params.get("item")!);
          if (found) edit(found, shown);
        }
        if (location.search)
          window.history.replaceState(null, "", pagesApp ? location.pathname : "/");
        try {
          setCollapsed(localStorage.getItem("daymark.mini") === "yes");
        } catch {}
      } else if (
        lastToday.current &&
        lastToday.current !== now.date &&
        date === lastToday.current &&
        page === "Today" &&
        !layer
      )
        setDate(forYear(now.date));
      lastToday.current = now.date;
    });
    return () => {
      active = false;
    };
  }, [ready, date, now.date, create, page, layer, edit, store]);
  useEffect(() => {
    if (windowsApp || !("serviceWorker" in navigator) || process.env.NODE_ENV !== "production")
      return;
    try {
      if (!localApp && navigator.onLine)
        void warmOffline(localStorage.getItem(store.storageKey + ".offline") === "yes");
    } catch {
      // Keep the authenticated online experience even without local storage.
    }
    const jump = (e: MessageEvent) => {
      if (e.data?.type !== "navigate") return;
      const params = new URLSearchParams(e.data.query);
      const at = params.get("date");
      go(startPage(params.get("view")), isDate(at) ? at : undefined);
      const found = store.current(params.get("item") || "");
      if (found) edit(found, at || undefined);
    };
    navigator.serviceWorker.addEventListener("message", jump);
    return () => navigator.serviceWorker.removeEventListener("message", jump);
  }, [store, go, edit]);
  useEffect(() => {
    if (!windowsApp) return;
    const addFromDesktop = (event: Event) => {
      const at = (event as CustomEvent).detail;
      if (layer) {
        notify("Finish the current dialog before adding a task.");
        return;
      }
      if (isDate(at)) create("task", at);
    };
    window.addEventListener("daymark:task", addFromDesktop);
    return () => window.removeEventListener("daymark:task", addFromDesktop);
  }, [create, layer, notify]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || layer || document.querySelector("dialog[open]"))
        return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open({ type: "search" });
        return;
      }
      if (
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        ["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)
      )
        return;
      if (e.key === "Escape") {
        setDrawer(false);
        setNotice(null);
      }
      if (e.key === "/") {
        e.preventDefault();
        open({ type: "search" });
      }
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        open({ type: "add" });
      }
      if (e.key === "t") go("Today", forYear(now.date));
      if (e.key === "?") open({ type: "help" });
      if (page === "Today" && (e.key === "ArrowRight" || e.key === "ArrowLeft") && !drawer) {
        e.preventDefault();
        select(addDays(date, e.key === "ArrowRight" ? 1 : -1));
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [layer, go, now.date, drawer, page, select, date]);
  if (!ready || !date)
    return (
      <main className="opening">
        <Brand />
        {message ? (
          <>
            <p>{message}</p>
            <button className="btn primary" onClick={store.sync}>
              Try again
            </button>
            {status === "Sign in again" && (
              <a href="/signin-with-chatgpt?return_to=/" target="_top">
                Sign in
              </a>
            )}
          </>
        ) : (
          <span className="loading-line" />
        )}
      </main>
    );
  const value: View = {
    theme,
    setTheme,
    dark,
    person,
    store,
    status,
    message,
    entries,
    prefs,
    lists,
    items,
    visible,
    habits,
    updates,
    notes,
    sessions,
    goals,
    list,
    now,
    date,
    page,
    go,
    select,
    layer,
    open,
    close,
    edit,
    create,
    commit,
    notify,
    hidden,
    toggleList,
    toggleTask,
    toggleHabit,
    ...engage,
    feeds,
  };
  return (
    <Context.Provider value={value}>
      <div className={"shell" + (collapsed ? " mini" : "")}>
        <Sidebar drawer={drawer} hide={() => setDrawer(false)} />
        <div className="frame">
          <TopBar
            mini={collapsed}
            collapse={() => {
              try {
                localStorage.setItem("daymark.mini", collapsed ? "no" : "yes");
              } catch {}
              setCollapsed(!collapsed);
            }}
            showMenu={() => setDrawer(true)}
          />
          <main className="content" aria-label={page}>
            {message && (
              <button
                onClick={
                  status === "Sign in again"
                    ? () =>
                        location.assign(
                          new URL("/signin-with-chatgpt?return_to=/", location.origin).href,
                        )
                    : store.sync
                }
                className="sync-warning"
              >
                <CircleAlert size={17} />
                {message}
                <RefreshCw size={16} />
              </button>
            )}
            {page === "Today" ? <Today /> : <Pages key={page} />}
          </main>
        </div>
        <BottomNav show={() => setDrawer(true)} />
      </div>
      {layer && <Layers key={layer.type + (layer.type === "edit" ? layer.entry.id : "")} />}
      {notice && (
        <div className="toast" role="status">
          <span>{notice.message}</span>
          {notice.fn && (
            <button
              className="toast-action"
              onClick={() => {
                setNotice(null);
                notice.fn?.();
              }}
            >
              {notice.action}
            </button>
          )}
          <IconButton label="Dismiss" onClick={() => setNotice(null)}>
            <X size={17} />
          </IconButton>
        </div>
      )}
    </Context.Provider>
  );
}
