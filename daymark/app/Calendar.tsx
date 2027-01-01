"use client";
import { useMemo, useState, type DragEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  CheckCircle2,
  SlidersHorizontal,
  Download,
} from "lucide-react";
import { put, type Item } from "@/lib/model";
import {
  addDays,
  addMonths,
  gridMonth,
  monthName,
  pretty,
  weekStart,
  span,
  weekday,
  ordered,
  displayTime,
  fullDate,
  md,
  occurs,
  minutes,
  hhmm,
  timeRange,
} from "@/lib/dates";
import { continuing, overnight } from "@/lib/shifts";
import { splitOccurrence } from "@/lib/quick";
import { IconButton, usePlanner, palette, PanelHead } from "./workspace";
import { Agenda, TaskRow } from "./Today";

type Period = "Day" | "Week" | "Month" | "Year";
export function useDates(days: string[], items: Item[]) {
  return useMemo(() => {
    const dates = new Map(days.map((d) => [d, [] as Item[]]));
    for (const it of items) {
      if (it.repeat === "none" && !it.endDate) {
        if (!it.skip.includes(it.date)) {
          dates.get(it.date)?.push(it);
          if (overnight(it)) dates.get(addDays(it.date, 1))?.push(it);
        }
      } else for (const d of days) if (occurs(it, d) || continuing(it, d)) dates.get(d)!.push(it);
    }
    return new Map([...dates].map(([d, rows]) => [d, rows.sort(ordered)]));
  }, [days, items]);
}
export function CalendarHeader({
  label,
  prev,
  next,
  today,
  toggle,
}: {
  label: string;
  prev: () => void;
  next: () => void;
  today?: () => void;
  toggle?: () => void;
}) {
  return (
    <div className="calendar-jump">
      {toggle ? (
        <button className="month-title" onClick={toggle}>
          {label}
        </button>
      ) : (
        <span className="month-title">{label}</span>
      )}
      <div className="inline">
        <IconButton onClick={prev} label="Previous">
          <ChevronLeft />
        </IconButton>
        <IconButton onClick={next} label="Next">
          <ChevronRight />
        </IconButton>
        {today && (
          <button className="btn outline compact" onClick={today}>
            Today
          </button>
        )}
      </div>
    </div>
  );
}
function CalendarChip({ item, day }: { item: Item; day: string }) {
  const { list, edit, prefs } = usePlanner();
  const color = list(item.list).color;
  const carry = continuing(item, day) && !occurs(item, day);
  const at = carry ? addDays(day, -1) : day;
  const time = carry
    ? "Until " + displayTime(hhmm(minutes(item.time) + item.minutes), prefs.military, true)
    : item.time
      ? displayTime(item.time, prefs.military, true)
      : "";
  const complete = item.done.includes(day);
  return (
    <button
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-daymark", item.id + "|" + at);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={"calendar-chip " + (complete ? "checked" : "")}
      style={palette(color)}
      onClick={() => edit(item, at)}
      title={item.title + (item.time ? " · " + timeRange(item, prefs.military) : "")}
    >
      {item.kind === "task" && <CheckCircle2 size={13} />}
      <span>
        {time && <small>{time} </small>}
        {item.title}
      </span>
    </button>
  );
}
function YearGrid({ showMonth }: { showMonth: (d: string) => void }) {
  const { date, visible, now, list, prefs, open } = usePlanner();
  const months = useMemo(
    () =>
      Array.from(
        { length: 12 },
        (_, m) => date.slice(0, 4) + "-" + String(m + 1).padStart(2, "0") + "-01",
      ),
    [date],
  );
  const all = useMemo(
    () =>
      months.flatMap((m) => gridMonth(m, prefs.monday).filter((d) => d.slice(0, 7) === m.slice(0, 7))),
    [months, prefs.monday],
  );
  const daysMap = useDates(all, visible);
  return (
    <div className="year-grid">
      {months.map((m) => {
        const days = gridMonth(m, prefs.monday);
        return (
          <section key={m} className="paper year-month">
            <button className="mini-month-title" onClick={() => showMonth(m)}>
              {pretty(m, { month: "long" })}
              <ChevronRight size={18} />
            </button>
            <div className="mini-calendar">
              {days.slice(0, 7).map((d) => (
                <span key={d}>{weekday(d)[0]}</span>
              ))}
              {days.map((d) => {
                if (d.slice(0, 7) !== m.slice(0, 7)) return <span key={d} />;
                const items = daysMap.get(d) || [];
                return (
                  <button
                    key={d}
                    className={(date === d ? "active " : "") + (d === now.date ? "today " : "")}
                    onClick={() => open({ type: "day", date: d })}
                    aria-label={fullDate(d) + ", " + items.length + " entries"}
                  >
                    {+d.slice(8)}
                    <span className="day-dots">
                      {items.slice(0, 3).map((i) => (
                        <i key={i.id} style={palette(list(i.list).color)} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
function CompactDay({ d, entries }: { d: string; entries: Item[] }) {
  const { create, go } = usePlanner();
  const tasks = entries.filter((i) => i.kind === "task");
  const events = entries.filter((i) => i.kind === "event" || (i.time && !i.done.includes(d)));
  return (
    <section className="paper calendar-details">
      <PanelHead
        title={pretty(d, { weekday: "long", month: "short", day: "numeric" })}
        add={() => create("event", d)}
      >
        <button className="text-link" onClick={() => go("Today", d)}>
          Open day
        </button>
      </PanelHead>
      <Agenda events={events} day={d} />
      {!!tasks.length && (
        <div className="calendar-tasks">
          <h3>Tasks</h3>
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} at={d} />
          ))}
        </div>
      )}
    </section>
  );
}
export default function Calendar() {
  const { date, now, visible, items, prefs, select, open, create, list, commit, hidden } = usePlanner();
  const [period, setPeriod] = useState<Period>("Month");
  const [drag, setDrag] = useState("");
  const days = useMemo(
    () =>
      period === "Week"
        ? span(weekStart(date, prefs.monday), 7)
        : period === "Day"
          ? [date]
          : gridMonth(date, prefs.monday),
    [period, date, prefs.monday],
  );
  const dates = useDates(days, visible);
  const label =
    period === "Year"
      ? date.slice(0, 4)
      : period === "Week"
        ? md(days[0]) + " – " + md(days[6]) + ", " + days[6].slice(0, 4)
        : period === "Day"
          ? pretty(date, { month: "long", day: "numeric", year: "numeric" })
          : monthName(date);
  const move = (n: number) =>
    select(
      period === "Year" || period === "Month"
        ? addMonths(date, period === "Year" ? n * 12 : n)
        : addDays(date, period === "Week" ? n * 7 : n),
    );
  const onDrop = (e: DragEvent, d: string) => {
    e.preventDefault();
    setDrag("");
    const [id, at] = e.dataTransfer.getData("application/x-daymark").split("|");
    const it = items.find((i) => i.id === id);
    if (!it || !at || at === d || !occurs(it, at)) return;
    const done = it.done.includes(at) ? [d] : [];
    const ops =
      it.repeat === "none"
        ? [put({ ...it, date: d, done, endDate: undefined })]
        : splitOccurrence(it, at, { date: d, done }).map(put);
    commit(ops, "Moved to " + md(d));
  };
  const month = period === "Month";
  const dItems = dates.get(date) || [];
  const choose = (d: string) => {
    select(d);
    if (matchMedia("(min-width: 700px)").matches) open({ type: "day", date: d });
  };
  return (
    <div className="stack calendar-page">
      <div className="calendar-tools">
        <CalendarHeader
          label={label}
          prev={() => move(-1)}
          next={() => move(1)}
          toggle={() => open({ type: "date" })}
          today={() => select(now.date)}
        />
        <div className="inline">
          <div className="segments">
            {(["Day", "Week", "Month", "Year"] as const).map((p) => (
              <button key={p} aria-pressed={period === p} onClick={() => setPeriod(p)}>
                {p}
              </button>
            ))}
          </div>
          <IconButton
            label="Filter calendars"
            pressed={!!hidden.length}
            onClick={() => open({ type: "filters" })}
          >
            <SlidersHorizontal />
          </IconButton>
          <IconButton label="Export calendar" onClick={() => open({ type: "export" })}>
            <Download />
          </IconButton>
        </div>
      </div>
      {period === "Year" ? (
        <YearGrid
          showMonth={(d) => {
            setPeriod("Month");
            select(d);
          }}
        />
      ) : period === "Day" ? (
        <CompactDay d={date} entries={dItems} />
      ) : (
        <>
          <section className={"calendar-paper paper " + (month ? "month" : "week")}>
            <div className="calendar-weekdays">
              {days.slice(0, 7).map((d) => (
                <span key={d}>{weekday(d)}</span>
              ))}
            </div>
            <div className="month-grid">
              {days.map((d) => {
                const entries = dates.get(d) || [];
                const active = d === date,
                  other = d.slice(0, 7) !== date.slice(0, 7);
                const limit = month ? 3 : 100;
                return (
                  <div
                    className={
                      "date-cell" +
                      (other && month ? " other" : "") +
                      (active ? " selected" : "") +
                      (d === now.date ? " today" : "") +
                      (drag === d ? " over" : "")
                    }
                    key={d}
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes("application/x-daymark")) {
                        e.preventDefault();
                        setDrag(d);
                      }
                    }}
                    onDragLeave={() => setDrag("")}
                    onDrop={(e) => onDrop(e, d)}
                  >
                    <button
                      className="day-target"
                      onClick={() => choose(d)}
                      aria-label={fullDate(d) + ", " + entries.length + " entries"}
                      aria-pressed={active}
                    >
                      <b>{+d.slice(8)}</b>
                      <span className="day-dots">
                        {[...new Set(entries.map((i) => list(i.list).color))].slice(0, 4).map((c) => (
                          <i key={c} style={palette(c)} />
                        ))}
                      </span>
                    </button>
                    <IconButton
                      onClick={() => create("event", d)}
                      label={"Add event on " + md(d)}
                      className="cell-add"
                    >
                      <Plus size={16} />
                    </IconButton>
                    {entries.slice(0, limit).map((i) => (
                      <CalendarChip key={i.id} item={i} day={d} />
                    ))}
                    {entries.length > limit && (
                      <button className="more-count" onClick={() => open({ type: "day", date: d })}>
                        +{entries.length - limit} more
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
          <div className="small-agenda">
            <CompactDay d={date} entries={dItems} />
          </div>
          <div className="calendar-legend">
            <span>Drag an item to move it, or select a date to open its agenda.</span>
            <button className="text-link" onClick={() => create("event")}>
              <Plus size={17} />
              New event
            </button>
          </div>
        </>
      )}
    </div>
  );
}
