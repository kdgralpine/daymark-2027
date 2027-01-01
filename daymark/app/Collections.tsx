"use client";
import { useMemo, useState } from "react";
import {
  Plus,
  Bell,
  Check,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Search,
  Pin,
  NotebookPen,
  Target,
  Flame,
  CheckCheck,
  Ellipsis,
  Inbox as InboxIcon,
  Blocks,
  Trash2,
} from "lucide-react";
import { type Item, put, remove, type Habit } from "@/lib/model";
import {
  addDays,
  diffDays,
  addMonths,
  gridMonth,
  monthName,
  pretty,
  weekStart,
  span,
  weekday,
  ordered,
  byPriority,
  fullDate,
  md,
  occurs,
  habitDue,
  streak,
} from "@/lib/dates";
import { IconButton, usePlanner, palette, Empty, CheckButton, symbols } from "./workspace";
import { CalendarHeader } from "./Calendar";
import { TaskRow, UpdateRow } from "./Today";
export function Tasks() {
  const { date, now, visible, create, go, open, hidden, select, lists } = usePlanner();
  const [period, setPeriod] = useState<"Day" | "Upcoming" | "All" | "Completed">("Day");
  const [order, setOrder] = useState("priority");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const tasks = useMemo(
    () =>
      visible.filter(
        (i) =>
          i.kind === "task" &&
          (filter === "all" || i.list === filter) &&
          i.title.toLowerCase().includes(q.trim().toLowerCase()),
      ),
    [visible, filter, q],
  );
  const groups = useMemo(() => {
    const group = new Map<string, Item[]>();
    const add = (t: Item, d: string) => {
      const rows = group.get(d) || [];
      rows.push(t);
      group.set(d, rows);
    };
    for (const task of tasks) {
      if (period === "Day") {
        if (occurs(task, date)) add(task, date);
      } else if (period === "Upcoming") {
        for (const d of span(date, 14)) if (occurs(task, d) && !task.done.includes(d)) add(task, d);
      } else if (period === "Completed") {
        for (const d of task.done) if (occurs(task, d)) add(task, d);
      } else if (task.repeat === "none") {
        if (!task.done.includes(task.date)) add(task, task.date);
      } else {
        for (
          let d = task.date > now.date ? task.date : now.date, n = 0;
          n < 1470;
          n++, d = addDays(d, 1)
        ) {
          if (task.until && d > task.until) break;
          if (occurs(task, d) && !task.done.includes(d)) {
            add(task, d);
            break;
          }
        }
      }
    }
    for (const [d, arr] of group)
      arr.sort(
        (a, b) =>
          Number(a.done.includes(d)) - Number(b.done.includes(d)) ||
          (order === "priority"
            ? byPriority(a, b)
            : order === "time"
              ? ordered(a, b)
              : a.title.localeCompare(b.title)),
      );
    return [...group].sort(([a], [b]) => (period === "Completed" ? -1 : 1) * a.localeCompare(b));
  }, [tasks, period, date, now.date, order]);
  const total = groups.reduce((n, [, rows]) => n + rows.length, 0),
    done = groups.reduce((n, [d, rows]) => n + rows.filter((r) => r.done.includes(d)).length, 0);
  const late = tasks.some((i) => i.date < now.date && i.repeat === "none" && !i.done.includes(i.date));
  return (
    <div className="stack collection">
      <div className="section-top">
        <CalendarHeader
          label={
            period === "Day"
              ? pretty(date, { month: "long", day: "numeric" })
              : period === "Upcoming"
                ? "Next 14 days"
                : period === "Completed"
                  ? "Completed"
                  : "All open tasks"
          }
          prev={() => select(addDays(date, period === "Upcoming" ? -14 : -1))}
          next={() => select(addDays(date, period === "Upcoming" ? 14 : 1))}
          today={() => {
            setPeriod("Day");
            select(now.date);
          }}
          toggle={() => open({ type: "date" })}
        />
        <div className="segments">
          {(["Day", "Upcoming", "All", "Completed"] as const).map((p) => (
            <button key={p} aria-pressed={period === p} onClick={() => setPeriod(p)}>
              {p}
            </button>
          ))}
        </div>
      </div>
      <section className="paper list-page">
        <div className="collection-tools">
          <div className="search-field">
            <Search size={17} />
            <input
              type="search"
              aria-label="Filter tasks"
              placeholder="Find a task"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select value={filter} aria-label="Task calendar" onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All calendars</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
          <select aria-label="Sort tasks" value={order} onChange={(e) => setOrder(e.target.value)}>
            <option value="priority">Priority</option>
            <option value="time">Time</option>
            <option value="name">Name</option>
          </select>
          <button
            className="btn primary"
            onClick={() => create("task", date, undefined, filter === "all" ? undefined : filter)}
          >
            <Plus size={17} />
            Add task
          </button>
        </div>
        <div className="inline spread summary-row">
          <div className="inline">
            {period === "Day" ? (
              <>
                <progress aria-label="Tasks done" max={total || 1} value={done} />
                <span>
                  {done} of {total} complete
                </span>
              </>
            ) : (
              <span>
                {total} task{total === 1 ? "" : "s"}
                {period === "All"
                  ? " · Next occurrence of each series"
                  : period === "Upcoming"
                    ? " · " + md(date) + " – " + md(addDays(date, 13))
                    : ""}
              </span>
            )}
          </div>
          {period === "Day" && (
            <button className="plan-button" onClick={() => open({ type: "plan" })}>
              <Sparkles size={16} />
              Plan my day
            </button>
          )}
        </div>
        {(late || hidden.length > 0) && (
          <div className="inline spread task-info">
            {late && (
              <button className="text-link late" onClick={() => open({ type: "roll" })}>
                <CalendarClock size={18} />
                Review overdue
              </button>
            )}
            {hidden.length > 0 && (
              <button className="text-link" onClick={() => open({ type: "filters" })}>
                {hidden.length} hidden
              </button>
            )}
          </div>
        )}
        {groups.map(([d, rows]) => (
          <section key={d} className="task-group">
            {period !== "Day" && (
              <h3>
                <button onClick={() => go("Today", d)}>{fullDate(d)}</button>
              </h3>
            )}
            {rows.map((t) => (
              <TaskRow key={t.id} task={t} at={d} showList />
            ))}
          </section>
        ))}
        {!total && (
          <Empty
            icon={CheckCircle2}
            title={
              q
                ? "No matching tasks"
                : period === "Completed"
                  ? "Nothing completed yet"
                  : "You’re all caught up"
            }
            description={
              q
                ? "Try a different task title."
                : period === "Completed"
                  ? "Check off a task to see it here."
                  : "Make room for something new."
            }
            action="Add task"
            click={() => create("task")}
          />
        )}
      </section>
    </div>
  );
}
export function Inbox() {
  const { updates, commit, open, go } = usePlanner();
  const [source, setSource] = useState("All");
  const unread = updates.filter((u) => !u.read);
  const matching = updates.filter(
    (u) => source === "All" || (source === "Unread" && !u.read) || u.source === source,
  );
  return (
    <div className="stack collection">
      <div className="section-top">
        <h1>Updates</h1>
        <div className="inline">
          <button className="btn outline" onClick={() => go("Connections")}>
            <Blocks size={18} />
            Connections
          </button>
          <button className="btn primary" onClick={() => open({ type: "alerts" })}>
            <Bell size={17} />
            Alerts
          </button>
        </div>
      </div>
      <section className="paper list-page">
        <div className="inline spread inbox-tools">
          <div className="segments">
            {["All", "Unread", "canvas", "teams", "w2w"].map((s) => (
              <button key={s} aria-pressed={source === s} onClick={() => setSource(s)}>
                {s === "canvas" ? "Canvas" : s === "teams" ? "Teams" : s === "w2w" ? "W2W" : s}
              </button>
            ))}
          </div>
          {!!unread.length && (
            <button
              className="text-link"
              onClick={() =>
                commit(
                  unread.map((u) => put({ ...u, read: true })),
                  "All updates marked read",
                )
              }
            >
              <CheckCheck size={18} />
              Mark all read
            </button>
          )}
        </div>
        {matching.length ? (
          matching.map((u) => <UpdateRow u={u} key={u.id} />)
        ) : (
          <Empty
            icon={InboxIcon}
            title="No new updates"
            description="Changes to connected calendars will appear here."
            action="Manage connections"
            click={() => go("Connections")}
          />
        )}
        {updates.some((u) => u.read) && (
          <button
            className="text-link"
            onClick={() =>
              commit(
                updates.filter((u) => u.read).map((u) => remove(u.id)),
                "Read updates cleared",
              )
            }
          >
            <Trash2 size={16} />
            Clear read updates
          </button>
        )}
      </section>
    </div>
  );
}
export function Notes() {
  const { notes, edit, create, commit } = usePlanner();
  const [q, setQ] = useState("");
  const results = notes.filter((n) => (n.title + " " + n.body).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack">
      <div className="section-top">
        <h1>Notebook</h1>
        <button className="btn primary" onClick={() => create("note")}>
          <Plus size={18} />
          New note
        </button>
      </div>
      <div className="search-field note-search">
        <Search size={19} />
        <input
          type="search"
          placeholder="Search notes"
          aria-label="Search notes"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="notes-grid">
        {results.map((n) => (
          <article className="paper note-card" key={n.id}>
            <div className="inline spread">
              <span className="muted">
                {pretty(n.date, { month: "short", day: "numeric", year: "numeric" })}
              </span>
              <IconButton
                label={n.pinned ? "Unpin note" : "Pin note"}
                pressed={n.pinned}
                onClick={() =>
                  commit([put({ ...n, pinned: !n.pinned })], n.pinned ? "Note unpinned" : "Note pinned")
                }
              >
                <Pin size={17} />
              </IconButton>
            </div>
            <button onClick={() => edit(n)}>
              <h2>{n.title}</h2>
              <p>{n.body || "Open note"}</p>
            </button>
          </article>
        ))}
      </div>
      {!results.length && (
        <section className="paper">
          <Empty
            title={q ? "No matches" : "A blank page"}
            icon={NotebookPen}
            description="Capture a thought, a meeting note or a journal entry."
            action="Create a note"
            click={() => create("note")}
          />
        </section>
      )}
    </div>
  );
}
export function Habits() {
  const { habits, date, now, prefs, select, open, edit, create, toggleHabit } = usePlanner();
  const dates = span(weekStart(date, prefs.monday), 7);
  const active = habits.filter((h) => dates.some((d) => habitDue(h, d)));
  const total = active.reduce((n, h) => n + dates.filter((d) => habitDue(h, d)).length, 0);
  const done = active.reduce(
    (n, h) => n + dates.filter((d) => habitDue(h, d) && h.days.includes(d)).length,
    0,
  );
  const [picked, setPicked] = useState("");
  const selected = habits.find((h) => h.id === picked) ?? habits[0];
  const month = gridMonth(date, prefs.monday);
  const makeCheck = (h: Habit, d: string, mini = false) => {
    const checked = h.days.includes(d);
    const due = habitDue(h, d);
    const allowed = d <= now.date || (h.sample && d === "2027-01-01");
    return (
      <button
        key={d}
        role="checkbox"
        aria-checked={checked}
        aria-label={h.title + " on " + fullDate(d)}
        title={fullDate(d)}
        disabled={!due || !allowed}
        className={
          "habit-check" +
          (checked ? " checked" : "") +
          (due ? "" : " skipped") +
          (d === now.date ? " now" : "")
        }
        onClick={() => toggleHabit(h, d)}
      >
        {mini ? +d.slice(8) : checked ? <Check size={18} /> : due ? <span /> : "–"}
      </button>
    );
  };
  return (
    <div className="stack habits-page">
      <div className="section-top">
        <CalendarHeader
          label={md(dates[0]) + " – " + md(dates[6])}
          prev={() => select(addDays(date, -7))}
          next={() => select(addDays(date, 7))}
          toggle={() => open({ type: "date" })}
          today={() => select(now.date)}
        />
        <button className="btn primary" onClick={() => create("habit")}>
          <Plus size={18} />
          New habit
        </button>
      </div>
      <section className="paper habit-tracker">
        <div className="inline spread tracking-summary">
          <h2>Weekly check-ins</h2>
          <span>
            {done} / {total}
          </span>
        </div>
        <progress aria-label="Weekly check-ins" max={total || 1} value={done} />
        {habits.length > 0 && (
          <div className="tracker-line head">
            <span />{" "}
            {dates.map((d) => (
              <span key={d} className={now.date === d ? "today" : ""}>
                {weekday(d)}
                <b>{+d.slice(8)}</b>
              </span>
            ))}
            <span>Streak</span>
          </div>
        )}
        {habits.map((h) => {
          const Icon = symbols[h.symbol];
          return (
            <div className="tracker-line" key={h.id}>
              <button className={"habit-name habit-" + h.symbol} onClick={() => edit(h)}>
                <span className="habit-symbol">
                  <Icon size={21} />
                </span>
                {h.title}
              </button>
              {dates.map((d) => makeCheck(h, d))}
              <span className="streak">
                <Flame size={17} />
                {streak(h, now.date)}
              </span>
            </div>
          );
        })}
        {!habits.length && (
          <Empty
            title="Build your routine"
            description="Choose something small you want to do regularly."
            icon={Flame}
            action="Create a habit"
            click={() => create("habit")}
          />
        )}
      </section>
      {selected && (
        <div className="habit-lower">
          <section className="paper monthly-habits">
            <div className="inline spread">
              <h2>{monthName(date)}</h2>
              <div className="inline">
                <IconButton label="Previous month" onClick={() => select(addMonths(date, -1))}>
                  <ChevronLeft />
                </IconButton>
                <IconButton label="Next month" onClick={() => select(addMonths(date, 1))}>
                  <ChevronRight />
                </IconButton>
              </div>
            </div>
            <select
              aria-label="Habit for month"
              value={selected.id}
              onChange={(e) => setPicked(e.target.value)}
            >
              {habits.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.title}
                </option>
              ))}
            </select>
            <div className="habit-month">
              {month.slice(0, 7).map((d) => (
                <span key={d}>{weekday(d)}</span>
              ))}
              {month.map((d) =>
                d.slice(0, 7) === date.slice(0, 7) ? makeCheck(selected, d, true) : <span key={d} />,
              )}
            </div>
          </section>
          <section className="paper month-stats">
            <h2>Monthly consistency</h2>
            {habits.map((h) => {
              const due = month.filter(
                (d) => d.slice(0, 7) === date.slice(0, 7) && habitDue(h, d) && d <= now.date,
              );
              const count = due.filter((d) => h.days.includes(d)).length;
              return (
                <button key={h.id} onClick={() => setPicked(h.id)}>
                  <span>
                    {h.title}
                    <small>
                      {count} of {due.length}
                    </small>
                  </span>
                  <progress max={due.length || 1} value={count} />
                </button>
              );
            })}
          </section>
        </div>
      )}
    </div>
  );
}
export function Goals() {
  const { goals, commit, edit, create, list, now } = usePlanner();
  const total = goals.flatMap((g) => g.steps).length,
    achieved = goals.flatMap((g) => g.steps).filter((s) => s.done).length;
  const elapsed = Math.max(0, Math.min(365, diffDays(now.date, "2027-01-01") + 1));
  return (
    <div className="stack goals-page">
      <div className="section-top">
        <h1>2027 goals</h1>
        <button className="btn primary" onClick={() => create("goal")}>
          <Plus size={18} />
          New goal
        </button>
      </div>
      <section className="paper year-progress">
        <div>
          <h2>Your year</h2>
          <p className="muted">
            {elapsed} of 365 days · {achieved} of {total} milestones reached
          </p>
        </div>
        <div className="year-dots" role="img" aria-label={elapsed + " days of the year"}>
          {Array.from({ length: 365 }, (_, i) => (
            <i key={i} className={i < elapsed ? "elapsed" : ""} />
          ))}
        </div>
      </section>
      <div className="goal-grid">
        {goals.map((g) => {
          const group = list(g.list),
            completed = g.steps.filter((s) => s.done).length;
          const update = (i: number) =>
            commit(
              [put({ ...g, steps: g.steps.map((s, n) => (n === i ? { ...s, done: !s.done } : s)) })],
              g.steps[i].done
                ? "Milestone reopened"
                : completed + 1 === g.steps.length
                  ? "Goal reached!"
                  : "Milestone reached",
            );
          return (
            <section className="paper goal" key={g.id} style={palette(group.color)}>
              <div className="inline spread">
                <span className="inline muted">
                  <i className="dot" />
                  {group.title}
                </span>
                <IconButton label={"Edit goal " + g.title} onClick={() => edit(g)}>
                  <Ellipsis />
                </IconButton>
              </div>
              <button className="goal-title" onClick={() => edit(g)}>
                <h2>{g.title}</h2>
                <span className="muted">
                  By {pretty(g.date, { month: "long", day: "numeric", year: "numeric" })}
                </span>
              </button>
              {g.notes && <p>{g.notes}</p>}
              <div className="inline">
                <progress max={g.steps.length || 1} value={completed} />
                <small>
                  {completed}/{g.steps.length}
                </small>
              </div>
              {g.steps.map((s, i) => (
                <div key={i} className={"inline goal-check" + (s.done ? " done" : "")}>
                  <CheckButton checked={s.done} label={s.title} click={() => update(i)} />
                  <span>{s.title}</span>
                </div>
              ))}
              <button className="add-link" onClick={() => edit(g)}>
                <Plus size={17} />
                Add milestone
              </button>
            </section>
          );
        })}
      </div>
      {!goals.length && (
        <section className="paper">
          <Empty
            icon={Target}
            title="What would make 2027 a good year?"
            description="Give a goal a date and break it into milestones."
            action="Add a goal"
            click={() => create("goal")}
          />
        </section>
      )}
    </div>
  );
}
