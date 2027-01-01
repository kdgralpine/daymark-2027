"use client";
import { useState, useEffect } from "react";
import {
  Search,
  Plus,
  CalendarDays,
  Bell,
  CheckCircle2,
  Sun,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  NotebookPen,
  Target,
  CalendarCheck2,
} from "lucide-react";
import { makeItem, put, remove, addOrRemove } from "@/lib/model";
import {
  displayTime,
  occurs,
  addMonths,
  planDay,
  fullDate,
  monthName,
  gridMonth,
  md,
  weekday,
  duration,
} from "@/lib/dates";
import { continuing } from "@/lib/shifts";
import { splitOccurrence } from "@/lib/quick";
import {
  Dialog,
  IconButton,
  CheckButton,
  Empty,
  palette,
  usePlanner,
  icons,
  mainNav,
} from "./workspace";
import { Editor } from "./Editor";
import { Agenda, UpdateRow, TaskRow } from "./Today";
import { ConnectionDialog } from "./Connections";

function DatePicker() {
  const { date, now, prefs, select, visible } = usePlanner();
  const [month, setMonth] = useState(date);
  const days = gridMonth(month, prefs.monday, true);
  return (
    <Dialog title="Jump to date">
      <div className="inline spread date-picker-title">
        <IconButton label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeft />
        </IconButton>
        <h3>{monthName(month)}</h3>
        <IconButton label="Next month" onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronRight />
        </IconButton>
      </div>
      <div className="date-grid">
        {days.slice(0, 7).map((d) => (
          <span key={d}>{weekday(d)}</span>
        ))}
        {days.map((d) => (
          <button
            key={d}
            className={
              (month.slice(0, 7) === d.slice(0, 7) ? "" : "outside ") +
              (d === date ? "active " : "") +
              (now.date === d ? "now" : "")
            }
            onClick={() => select(d)}
            aria-label={fullDate(d)}
          >
            {+d.slice(8)}
            {visible.some((i) => occurs(i, d)) && <i />}
          </button>
        ))}
      </div>
      <div className="inline spread jump-date">
        <button className="btn subtle" onClick={() => select(now.date)}>
          Today
        </button>
        <input
          type="date"
          aria-label="Go to date"
          min="1900-01-01"
          max="2199-12-31"
          value={month}
          onChange={(e) => {
            const d = e.target.value;
            if (d) setMonth(d);
          }}
        />
        <button className="btn primary" onClick={() => select(month)}>
          Go
        </button>
      </div>
    </Dialog>
  );
}
function SearchDialog() {
  const { entries, create, date, edit, go, open } = usePlanner();
  const [q, setQ] = useState("");
  const normalized = q.trim().toLowerCase();
  const pages = [...mainNav, "Connections", "Settings"] as const;
  const hits = entries
    .filter(
      (e) =>
        "title" in e &&
        e.kind !== "session" &&
        [
          e.title,
          "body" in e ? e.body : "",
          "notes" in e ? e.notes : "",
          "location" in e ? e.location : "",
          "date" in e ? e.date : "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalized),
    )
    .slice(0, 30);
  const results: { label: string; sub: string; Icon: typeof Plus; fn: () => void }[] = [];
  const iconMap = {
    task: CheckCircle2,
    event: CalendarDays,
    habit: Sun,
    note: NotebookPen,
    goal: Target,
    list: CalendarCheck2,
    update: Bell,
  };
  if (!q)
    results.push(
      { label: "Add a task", sub: "New", Icon: Plus, fn: () => create("task") },
      { label: "Plan my day", sub: md(date), Icon: Sparkles, fn: () => open({ type: "plan" }) },
      {
        label: "Jump to a date",
        sub: "Calendar",
        Icon: CalendarDays,
        fn: () => open({ type: "date" }),
      },
    );
  for (const p of pages)
    if (p.toLowerCase().includes(normalized))
      results.push({ label: p, sub: "Go to", Icon: icons[p], fn: () => go(p) });
  if (normalized)
    for (const e of hits) {
      if (!("title" in e) || e.kind === "session") continue;
      results.push({
        label: e.title,
        sub: ("date" in e ? md(e.date) + " · " : "") + e.kind,
        Icon: iconMap[e.kind],
        fn: () => (e.kind === "update" ? go("Inbox") : edit(e)),
      });
    }
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    document.getElementById("result-" + selected)?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return (
    <Dialog title="Search Daymark">
      <div className="search-field">
        <Search size={20} />
        <input
          data-first
          aria-label="Search planner"
          placeholder="Find tasks, events, notes and more"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSelected(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              results[selected]?.fn();
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setSelected(
                (selected + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                  Math.max(1, results.length),
              );
            }
          }}
        />
      </div>
      <div className="search-results">
        {results.map(({ label, sub, Icon, fn }, i) => (
          <button
            key={i}
            id={"result-" + i}
            className={i === selected ? "active" : ""}
            onClick={fn}
          >
            <Icon size={19} />
            <span>{label}</span>
            <small>{sub}</small>
          </button>
        ))}
        {!results.length && (
          <Empty
            title="No matches"
            description="Try a shorter phrase or a different date."
            action="Add a task"
            click={() => edit(makeItem("task", date, { title: q.slice(0, 256) }))}
          />
        )}
      </div>
    </Dialog>
  );
}
function Plan() {
  const { date, items, visible, now, commit, prefs, close, create, go } = usePlanner();
  const candidates = visible.filter(
    (it) => it.kind === "task" && !it.time && occurs(it, date) && !it.done.includes(date),
  );
  const [picked, setPicked] = useState(candidates.map((i) => i.id));
  const [start, setStart] = useState(prefs.start),
    [end, setEnd] = useState(prefs.end);
  const slots = planDay(items, date, picked, { start, end, commute: prefs.commute }, now);
  const able = slots.filter((s) => s.time);
  const apply = () => {
    const ops = able.flatMap(({ item, time }) =>
      item.repeat === "none"
        ? [put({ ...item, time, reminder: prefs.reminder })]
        : splitOccurrence(item, date, { time, reminder: prefs.reminder }).map(put),
    );
    if (commit(ops, "Scheduled " + able.length + " task" + (able.length === 1 ? "" : "s")))
      go("Today", date);
  };
  return (
    <Dialog
      title="Plan my day"
      actions={
        <>
          <button className="btn ghost" onClick={close}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={apply}
            disabled={!able.length || !start || !end || date < now.date}
          >
            <Sparkles size={17} />
            Schedule {able.length || ""} task{able.length !== 1 ? "s" : ""}
          </button>
        </>
      }
    >
      <div className="form">
        <p className="hint">
          Choose a window for {md(date)}. High-priority tasks go first. All your calendars count as
          busy, including hidden ones.
          {prefs.commute
            ? " " + prefs.commute + " minutes on each side of work shifts stay free for travel."
            : ""}
        </p>
        <div className="fields">
          <label>
            Start
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            Finish by
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>
        {date < now.date ? (
          <p className="error">Choose today or a future day to schedule tasks.</p>
        ) : start >= end ? (
          <p className="error">The end must be after the start.</p>
        ) : null}
        <div>
          {candidates.map((t) => {
            const proposal = slots.find((s) => s.item.id === t.id);
            return (
              <div key={t.id} className="plan-row">
                <CheckButton
                  label={"Include " + t.title}
                  checked={!!proposal}
                  click={() => setPicked(addOrRemove(picked, t.id))}
                />
                <span className="grow">
                  <strong>{t.title}</strong>
                  <small>
                    {duration(t.minutes)}
                    {t.priority ? " · " + (t.priority === 2 ? "High" : "Medium") + " priority" : ""}
                  </small>
                </span>
                {proposal && (
                  <b className={proposal.time ? "" : "late"}>
                    {proposal.time ? displayTime(proposal.time, prefs.military) : "No room"}
                  </b>
                )}
              </div>
            );
          })}
        </div>
        {!candidates.length && (
          <Empty
            title="No unscheduled tasks"
            description="Add a task without a time to fit it into an opening."
            action="Add a task"
            click={() => create("task")}
          />
        )}
        {slots.length > able.length && (
          <p className="hint">
            Tasks without room will stay on your list. Try a longer window or schedule fewer tasks.
          </p>
        )}
      </div>
    </Dialog>
  );
}
function SampleDialog() {
  const { entries, close, commit } = usePlanner();
  const examples = entries.filter((e) => e.sample);
  const clear = () => {
    if (
      commit(
        examples.map((e) => remove(e.id)),
        "Sample plan cleared",
      )
    )
      close();
  };
  return (
    <Dialog
      title="Make it yours"
      actions={
        <>
          <button className="btn ghost" onClick={close}>
            Keep exploring
          </button>
          <button className="btn primary" onClick={clear}>
            Clear samples
          </button>
        </>
      }
    >
      <p>
        The sample plan lets you try a day in Daymark. Its assignments and meetings are examples.
      </p>
      <p className="hint">
        Clear the examples when you’re ready. Everything you add, import or save in the editor stays
        in your planner.
      </p>
    </Dialog>
  );
}
function Notifications() {
  const { go, updates, open, device, commit } = usePlanner();
  const unread = updates.filter((u) => !u.read);
  return (
    <Dialog
      title="Notifications"
      actions={
        <>
          <button className="text-link" onClick={() => open({ type: "alerts" })}>
            <Bell size={16} />
            Alert settings
          </button>
          <div className="grow" />
          <button className="btn primary" onClick={() => go("Inbox")}>
            Open inbox
          </button>
        </>
      }
    >
      {!!unread.length && (
        <button
          className="text-link"
          onClick={() =>
            commit(
              unread.map((u) => put({ ...u, read: true })),
              "Marked all read",
            )
          }
        >
          Mark all read
        </button>
      )}
      {unread.slice(0, 6).map((u) => (
        <UpdateRow u={u} key={u.id} />
      ))}
      {!unread.length && (
        <Empty
          icon={Bell}
          title="You’re caught up"
          description={
            device.enabled
              ? "New calendar updates appear here."
              : "Enable device alerts for upcoming events and check-ins."
          }
        />
      )}
    </Dialog>
  );
}
function Roll() {
  const { now, visible, close, commit } = usePlanner();
  const overdue = visible.filter(
    (it) =>
      it.kind === "task" &&
      it.date < now.date &&
      it.repeat === "none" &&
      !it.done.includes(it.date),
  );
  const [selected, setSelected] = useState(overdue.map((i) => i.id));
  const [to, setTo] = useState(now.date);
  const move = () => {
    const ops = overdue
      .filter((it) => selected.includes(it.id))
      .map((it) => put({ ...it, date: to, time: "", reminder: -1 }));
    if (commit(ops, "Rescheduled " + ops.length + " task" + (ops.length === 1 ? "" : "s"))) close();
  };
  return (
    <Dialog
      title="Reschedule overdue tasks"
      actions={
        <>
          <button className="btn ghost" onClick={close}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={move}
            disabled={!to || !selected.length || to < now.date}
          >
            Move {selected.length} selected
          </button>
        </>
      }
    >
      <label>
        Move to
        <input type="date" value={to} min={now.date} onChange={(e) => setTo(e.target.value)} />
      </label>
      <p className="hint">
        Moved tasks return to your untimed list. Use Plan my day to find new times. Original
        deadlines in Canvas stay unchanged.
      </p>
      <div>
        {overdue.map((t) => (
          <div className="plan-row" key={t.id}>
            <CheckButton
              label={t.title}
              checked={selected.includes(t.id)}
              click={() => setSelected(addOrRemove(selected, t.id))}
            />
            <span className="grow">{t.title}</span>
            <small>{md(t.date)}</small>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
export function Layers() {
  const { layer, edit, close, date, visible, go, lists, hidden, toggleList, create } = usePlanner();
  if (!layer) return null;
  switch (layer.type) {
    case "add":
      return <Editor entry={makeItem("task", date)} quick />;
    case "edit":
      if (
        layer.entry.kind !== "prefs" &&
        layer.entry.kind !== "session" &&
        layer.entry.kind !== "update"
      )
        return <Editor entry={layer.entry} at={layer.at} />;
      return null;
    case "date":
      return <DatePicker />;
    case "search":
      return <SearchDialog />;
    case "plan":
      return <Plan />;
    case "samples":
      return <SampleDialog />;
    case "notifications":
      return <Notifications />;
    case "roll":
      return <Roll />;
    case "day": {
      const d = layer.date;
      const items = visible.filter((it) => occurs(it, d) || continuing(it, d));
      return (
        <Dialog
          title={fullDate(d)}
          actions={
            <>
              <button className="text-link" onClick={() => go("Today", d)}>
                Open day
              </button>
              <div className="grow" />
              <button className="btn subtle" onClick={() => create("task", d)}>
                Add task
              </button>
              <button className="btn primary" onClick={() => create("event", d)}>
                Add event
              </button>
            </>
          }
        >
          <Agenda
            events={items.filter((t) => t.kind === "event" || (!!t.time && !t.done.includes(d)))}
            day={d}
            compact
          />
          {!!items.some((t) => t.kind === "task") && (
            <div>
              <h3>Tasks</h3>
              {items
                .filter((t) => t.kind === "task")
                .map((t) => (
                  <TaskRow key={t.id} task={t} at={d} />
                ))}
            </div>
          )}
        </Dialog>
      );
    }
    case "filters":
      return (
        <Dialog
          title="My calendars"
          actions={
            <>
              <button className="text-link" onClick={() => create("list")}>
                New calendar
              </button>
              <div className="grow" />
              <button className="btn primary" onClick={close}>
                Done
              </button>
            </>
          }
        >
          <div>
            {lists.map((l) => (
              <div key={l.id} className="inline filter-row" style={palette(l.color)}>
                <CheckButton
                  checked={!hidden.includes(l.id)}
                  label={l.title}
                  click={() => toggleList(l.id)}
                />
                <i className="dot" />
                <span className="grow">{l.title}</span>
                <button className="text-link" onClick={() => edit(l)}>
                  Edit
                </button>
              </div>
            ))}
          </div>
        </Dialog>
      );
    case "help":
      return (
        <Dialog title="Keyboard shortcuts">
          <div className="shortcut-list">
            {[
              ["Search", "Ctrl / ⌘ K"],
              ["Add new", "N"],
              ["Go to today", "T"],
              ["Previous or next day", "←   →"],
              ["Keyboard shortcuts", "?"],
              ["Close window", "Esc"],
            ].map(([name, k]) => (
              <div key={name} className="inline spread">
                <span>{name}</span>
                <kbd>{k}</kbd>
              </div>
            ))}
          </div>
        </Dialog>
      );
    default:
      return <ConnectionDialog layer={layer} />;
  }
}
