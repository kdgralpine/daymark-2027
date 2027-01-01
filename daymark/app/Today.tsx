"use client";
import { daySlots, conflictsOn, continuing, busyMinutes } from "@/lib/shifts";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Flag,
  ListChecks,
  MapPin,
  Plus,
  Repeat2,
  Sparkles,
  Timer,
  Video,
  CalendarClock,
  CheckCircle2,
  Leaf,
  AlertTriangle,
  Moon,
  SunMedium,
} from "lucide-react";
import { type Item, type Habit, type Update, displayName, sourceName } from "@/lib/model";
import {
  pretty,
  fullDate,
  addDays,
  weekStart,
  span,
  weekday,
  md,
  displayTime,
  timeRange,
  occurs,
  byPriority,
  ordered,
  habitDue,
  duration,
  minutes,
  titleWhen,
  leaveBy,
} from "@/lib/dates";
import {
  usePlanner,
  IconButton,
  PanelHead,
  CheckButton,
  Empty,
  palette,
  symbols,
  FeedIcon,
} from "./workspace";

function Welcome({ tasks, events }: { tasks: Item[]; events: Item[] }) {
  const { prefs, date, now, open, go, dark, setTheme } = usePlanner();
  const first = displayName(prefs.name);
  const hr = Number(now.time.slice(0, 2));
  const when = hr < 5 || hr >= 18 ? "evening" : hr < 12 ? "morning" : "afternoon";
  const greeting =
    date === "2027-01-01"
      ? "Hello, 2027"
      : now.date === date
        ? "Good " + when + (first ? ", " + first : "")
        : date === addDays(now.date, 1)
          ? "Tomorrow’s plan"
          : weekday(date, false) + "’s plan";
  const remaining = tasks.filter((t) => !t.done.includes(date)).length;
  const count = events.filter((it) => it.kind === "event").length;
  const busy = busyMinutes(daySlots(events, date));
  return (
    <div className="landscape">
      <div className="hero-copy">
        <button className="hero-date" onClick={() => open({ type: "date" })}>
          <CalendarDays size={17} />
          {fullDate(date)}
          <ChevronDown size={15} />
        </button>
        <h1 className={greeting.length > 23 ? "lengthy" : greeting.length > 19 ? "long" : ""}>
          {greeting}
        </h1>
        <div className="hero-summary">
          <button onClick={() => go("Calendar", date)}>
            <CalendarClock />
            {count} event{count === 1 ? "" : "s"}
          </button>
          <span aria-hidden="true">·</span>
          <button onClick={() => go("Tasks", date)}>
            <CheckCircle2 />
            {remaining} task{remaining === 1 ? "" : "s"} left
          </button>
          {!!busy && (
            <>
              <span aria-hidden="true" className="wide-stat">
                ·
              </span>
              <span className="wide-stat">
                <Clock3 />
                {duration(busy)} booked
              </span>
            </>
          )}
        </div>
      </div>
      <IconButton
        label={dark ? "Switch to light theme" : "Switch to dark theme"}
        className="hero-theme"
        onClick={() => setTheme(dark ? "light" : "dark")}
      >
        {dark ? <SunMedium size={18} /> : <Moon size={17} />}
      </IconButton>
    </div>
  );
}
export function WeekStrip() {
  const { date, now, prefs, select, visible, list } = usePlanner();
  const days = span(weekStart(date, prefs.monday), 7);
  return (
    <div className="week-strip">
      <IconButton label="Previous week" onClick={() => select(addDays(date, -7))}>
        <ChevronLeft />
      </IconButton>
      <div className="seven-days">
        {days.map((d) => {
          const colors = [
            ...new Set(
              visible
                .filter((i) => occurs(i, d) && !i.done.includes(d))
                .sort(ordered)
                .map((i) => list(i.list).color),
            ),
          ].slice(0, 4);
          return (
            <button
              key={d}
              className={
                "week-day" + (date === d ? " chosen" : "") + (now.date === d ? " current" : "")
              }
              title={fullDate(d)}
              aria-pressed={date === d}
              aria-current={now.date === d ? "date" : undefined}
              onClick={() => select(d)}
            >
              <span className="weekday-label">{weekday(d)}</span>
              <b>{+d.slice(8)}</b>
              <span className="visually-hidden">
                {pretty(d, { month: "long", year: "numeric" })}
              </span>
              <span className="day-dots">
                {colors.map((c) => (
                  <i key={c} style={palette(c)} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <IconButton label="Next week" onClick={() => select(addDays(date, 7))}>
        <ChevronRight />
      </IconButton>
    </div>
  );
}
export function TaskRow({
  task,
  at,
  showDate = false,
  showList = false,
}: {
  task: Item;
  at: string;
  showDate?: boolean;
  showList?: boolean;
}) {
  const { toggleTask, edit, list, focus, now, prefs } = usePlanner();
  const done = task.done.includes(at),
    group = list(task.list);
  const time = task.time && displayTime(task.time, prefs.military);
  const overdue = !done && at < now.date;
  const sub = task.steps.length
    ? task.steps.filter((s) => s.done).length + "/" + task.steps.length
    : "";
  return (
    <div
      className={"task-row" + (done ? " complete" : "")}
      style={palette(group.color)}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-daymark", task.id + "|" + at);
      }}
    >
      <CheckButton
        checked={done}
        label={(done ? "Reopen " : "Complete ") + task.title}
        click={() => toggleTask(task, at)}
      />
      <button className="task-link" onClick={() => edit(task, at)}>
        <span className="task-text">
          <span className="task-title">{task.title}</span>
          {task.priority > 0 && !done && (
            <Flag
              size={15}
              className={"priority p" + task.priority}
              fill="currentColor"
              aria-label={task.priority === 2 ? "High priority" : "Medium priority"}
            />
          )}
        </span>
        {(showDate || time || task.source || sub || task.repeat !== "none") && (
          <span className="task-meta">
            {task.source && <FeedIcon source={task.source} size={16} />}
            {showDate && <span className={overdue ? "late" : ""}>{titleWhen(at, now.date)}</span>}
            {time && <span>{time}</span>}
            {sub && (
              <span>
                <ListChecks size={15} />
                {sub}
              </span>
            )}
            {task.repeat !== "none" && <Repeat2 size={14} />}
          </span>
        )}
      </button>
      {!done && (
        <IconButton
          label={"Focus on " + task.title}
          className="row-focus"
          onClick={() => focus(task, at)}
        >
          <Timer size={17} />
        </IconButton>
      )}
      <button
        className="task-tag"
        title={group.title}
        onClick={() => edit(task, at)}
        aria-label={"Edit " + task.title + " in " + group.title}
      >
        <i className="dot" />
        {showList && <span>{group.title}</span>}
      </button>
    </div>
  );
}
function Progress({ done, all }: { done: number; all: number }) {
  return (
    <span className="task-progress" aria-label={done + " of " + all + " tasks completed"}>
      <svg viewBox="0 0 22 22" width="21" height="21" aria-hidden="true">
        <circle cx="11" cy="11" r="8.5" fill="none" stroke="var(--line)" strokeWidth="3.3" />
        <circle
          cx="11"
          cy="11"
          r="8.5"
          fill="none"
          stroke="var(--primary)"
          strokeWidth="3.3"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={(all ? (100 * done) / all : 0) + " 100"}
          transform="rotate(-90 11 11)"
        />
      </svg>
      {done}/{all}
    </span>
  );
}
function TasksPanel({ tasks }: { tasks: Item[] }) {
  const { date, create, go } = usePlanner();
  const done = tasks.filter((t) => t.done.includes(date)).length;
  const order = [...tasks].sort(
    (a, b) => Number(a.done.includes(date)) - Number(b.done.includes(date)) || byPriority(a, b),
  );
  return (
    <section className="paper task-panel">
      <PanelHead
        title="My tasks"
        add={() => create("task")}
        extra={<Progress done={done} all={tasks.length} />}
      />
      <div className="task-stack">
        {order.slice(0, 5).map((task) => (
          <TaskRow key={task.id} task={task} at={date} showList />
        ))}
        {!tasks.length && (
          <Empty
            title="Your list is clear"
            description="Add a task and pick a time, or plan it later."
            action="Add a task"
            click={() => create("task")}
          />
        )}
      </div>
      {!!tasks.length && (
        <div className="task-bottom">
          <button className="add-link" onClick={() => create("task")}>
            <Plus size={17} />
            Add task
          </button>
          <button className="text-link" onClick={() => go("Tasks")}>
            {tasks.length > 5 ? "View all " + tasks.length : "View all"}
          </button>
        </div>
      )}
    </section>
  );
}
export function Agenda({
  events,
  day,
  compact = false,
}: {
  events: Item[];
  day: string;
  compact?: boolean;
}) {
  const { prefs, list, edit, now, create } = usePlanner();

  if (!events.length)
    return (
      <Empty
        title="A little breathing room"
        description="Your schedule is open. Add an event or make time for a task."
        icon={CalendarDays}
        action="Add an event"
        click={() => create("event", day)}
      />
    );
  const isNow = now.date === day;
  const current = minutes(now.time);
  const sorted = [
    ...events.filter((it) => occurs(it, day)).map((item) => ({ item, carry: false })),
    ...events.filter((it) => continuing(it, day)).map((item) => ({ item, carry: true })),
  ].sort((a, b) => Number(b.carry) - Number(a.carry) || ordered(a.item, b.item));

  return (
    <div className={"agenda" + (compact ? " compact" : "")}>
      {sorted.map(({ item, carry }) => {
        const origin = carry ? addDays(day, -1) : day;
        const from = carry ? 0 : minutes(item.time),
          to = minutes(item.time) + item.minutes - (carry ? 1440 : 0);
        const group = list(item.list);
        const active = !!(isNow && item.time && from <= current && to > current);
        const past = day < now.date || (isNow && !!item.time && to <= current);
        const conflict = item.time && conflictsOn(events, item, origin).length > 0;
        const teams = item.source === "teams" || item.location.toLowerCase().includes("teams");
        const canvas = item.source === "canvas";
        const label = carry
          ? displayTime("00:00", prefs.military)
          : item.time
            ? displayTime(item.time, prefs.military)
            : "All day";
        const location = item.location;
        return (
          <div
            className={"slot" + (active ? " happening" : "") + (past ? " past" : "")}
            style={palette(group.color)}
            key={item.id + origin}
          >
            <time className="slot-time">{label}</time>
            <div className="slot-rail">
              <span />
            </div>
            <button
              className="event-block"
              onClick={() => edit(item, origin)}
              draggable
              onDragStart={(e) =>
                e.dataTransfer.setData("application/x-daymark", item.id + "|" + origin)
              }
            >
              <span className="event-info">
                <strong>
                  {item.kind === "task" && <CheckCircle2 size={16} />}
                  {item.title}
                  {conflict && <AlertTriangle size={16} aria-label="Overlap" />}
                </strong>
                <span className="event-details">
                  {item.time && (
                    <span>
                      {carry
                        ? "Until " +
                          displayTime(
                            String(Math.floor(to / 60)).padStart(2, "0") +
                              ":" +
                              String(to % 60).padStart(2, "0"),
                            prefs.military,
                          )
                        : timeRange(item, prefs.military)}
                    </span>
                  )}
                  {!carry && leaveBy(item, prefs) && (
                    <span className="departure">{leaveBy(item, prefs)}</span>
                  )}
                  {location && (
                    <span className="location">
                      {teams ? <Video size={14} /> : <MapPin size={14} />}
                      {location}
                    </span>
                  )}
                  {!item.time && !location && <span>{group.title}</span>}
                </span>
              </span>
              {active ? (
                <span className="live">Now</span>
              ) : teams || canvas || item.source === "w2w" ? (
                <FeedIcon source={teams ? "teams" : canvas ? "canvas" : "w2w"} size={24} />
              ) : item.repeat !== "none" ? (
                <Repeat2 size={17} />
              ) : null}
            </button>
          </div>
        );
      })}
    </div>
  );
}
export function HabitTile({ h, date }: { h: Habit; date: string }) {
  const { toggleHabit, now } = usePlanner();
  const checked = h.days.includes(date);
  const Icon = symbols[h.symbol];
  return (
    <button
      className={"habit-tile habit-" + h.symbol + (checked ? " checked" : "")}
      role="checkbox"
      aria-checked={checked}
      aria-label={h.title}
      disabled={date > now.date && !(h.sample && date === "2027-01-01")}
      onClick={() => toggleHabit(h, date)}
    >
      <span className="habit-symbol">
        <Icon size={23} />
        {checked && (
          <i>
            <Check size={12} strokeWidth={3.5} />
          </i>
        )}
      </span>
      <span>{h.title}</span>
    </button>
  );
}
function HabitPanel() {
  const { date, habits, create, go, now } = usePlanner();
  const active = habits.filter((h) => habitDue(h, date));
  return (
    <section className="paper habits-panel">
      <PanelHead title="Daily habits">
        <button className="text-link" onClick={() => go("Habits")}>
          View all
        </button>
      </PanelHead>
      {!active.length ? (
        <Empty
          title="Start a routine"
          icon={Leaf}
          action="Add habit"
          click={() => create("habit")}
        />
      ) : (
        <>
          <div className="habit-tiles">
            {active.slice(0, 4).map((h) => (
              <HabitTile h={h} date={date} key={h.id} />
            ))}
          </div>
          {date > now.date && !active.some((h) => h.sample && date === "2027-01-01") && (
            <p className="hint">Check in on {md(date)}.</p>
          )}
        </>
      )}
    </section>
  );
}
export function UpdateRow({ u }: { u: Update }) {
  const { items, edit, commit } = usePlanner();
  const item = items.find((i) => i.id === u.linked);
  const mark = () => commit([{ id: u.id, value: { ...u, read: !u.read } }]);
  return (
    <div className={"update-row" + (u.read ? " read" : "")}>
      <FeedIcon source={u.source} size={30} />
      <button
        className="update-text"
        onClick={() => {
          if (!u.read || !item) mark();
          if (item) edit(item);
        }}
      >
        <strong>{u.title}</strong>
        <span>{u.detail}</span>
        <small>
          {sourceName[u.source]} ·{" "}
          {u.sample
            ? "Sample"
            : new Date(u.created).toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
        </small>
      </button>
      <IconButton onClick={mark} label={u.read ? "Mark unread" : "Mark read"}>
        {u.read ? <Check size={17} /> : <i className="unread-dot" />}
      </IconButton>
    </div>
  );
}
export default function Today() {
  const { date, visible, create, open, updates, go, now, hidden } = usePlanner();
  const entries = visible.filter((it) => occurs(it, date) || continuing(it, date));
  const tasks = entries.filter((it) => it.kind === "task");
  const events = entries.filter(
    (it) => it.kind === "event" || (it.time && !it.done.includes(date)),
  );
  const late = visible.filter(
    (it) =>
      it.kind === "task" &&
      it.date < now.date &&
      it.repeat === "none" &&
      !it.done.includes(it.date),
  );
  return (
    <div className="daily">
      <section className="week-panel">
        <Welcome tasks={tasks} events={events} />
        <WeekStrip />
      </section>
      {((date === now.date && late.length > 0) || !!hidden.length) && (
        <div className="reminders-inline">
          {date === now.date && late.length > 0 && (
            <button onClick={() => open({ type: "roll" })}>
              <CalendarClock size={18} />
              {late.length} overdue · Review and reschedule
            </button>
          )}
          {!!hidden.length && (
            <button onClick={() => open({ type: "filters" })}>
              {hidden.length} calendar{hidden.length > 1 ? "s" : ""} hidden
            </button>
          )}
        </div>
      )}
      <div className="day-grid">
        <div className="stack">
          <section className="paper schedule-panel">
            <PanelHead title="Schedule" add={() => create("event")}>
              <button className="plan-button" onClick={() => open({ type: "plan" })}>
                <Sparkles size={16} />
                Plan my day
              </button>
            </PanelHead>
            <Agenda events={events} day={date} />
            <div className="schedule-bottom">
              <button className="add-link" onClick={() => create("event")}>
                <Plus size={17} />
                Add event
              </button>
              <button className="text-link" onClick={() => go("Calendar")}>
                Open calendar
              </button>
            </div>
          </section>
        </div>
        <div className="stack">
          <TasksPanel tasks={tasks} />
          <HabitPanel />
          {updates.some((u) => !u.read) && (
            <section className="paper updates-panel">
              <PanelHead title="Updates">
                <button className="text-link" onClick={() => go("Inbox")}>
                  Open inbox
                </button>
              </PanelHead>
              {updates
                .filter((u) => !u.read)
                .slice(0, 2)
                .map((u) => (
                  <UpdateRow u={u} key={u.id} />
                ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
