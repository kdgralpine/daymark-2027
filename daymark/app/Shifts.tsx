"use client";
import { Plus, RefreshCw, AlertTriangle, FileUp } from "lucide-react";
import { makeItem, put } from "@/lib/model";
import {
  addDays,
  weekStart,
  displayTime,
  timeRange,
  md,
  weekday,
  duration,
  hhmm,
  leaveBy,
} from "@/lib/dates";
import { conflictsOn, weekOfShifts } from "@/lib/shifts";
import { CalendarHeader } from "./Calendar";
import { usePlanner, FeedIcon, IconButton, PanelHead } from "./workspace";

export default function Shifts() {
  const { date, now, prefs, items, edit, open, go, feeds, select, commit } = usePlanner();
  const start = weekStart(date, prefs.monday);
  const realShifts = items.some((it) => !it.sample && (it.shift || it.source === "w2w"));
  const schedule = realShifts ? items.filter((it) => !it.sample) : items;
  const { days, total, count } = weekOfShifts(schedule, start);
  const calendar = feeds.infos.find((f) => f.provider === "w2w");
  const busy = feeds.busy.includes("w2w");
  const addShift = (day: string) =>
    edit(
      makeItem("event", day, {
        shift: true,
        list: "work",
        time: "09:00",
        minutes: 480,
        reminder: 60,
        title: "Work shift",
      }),
    );
  const longest = Math.max(8 * 60, ...days.map((d) => d.minutes));
  const worked = days.reduce(
    (n, d) =>
      n + d.slots.filter((s) => !s.carry && conflictsOn(schedule, s.item, s.day).length > 0).length,
    0,
  );
  return (
    <div className="stack shifts-page">
      <div className="section-top">
        <CalendarHeader
          label={md(start) + " – " + md(addDays(start, 6))}
          prev={() => select(addDays(date, -7))}
          next={() => select(addDays(date, 7))}
          toggle={() => open({ type: "date" })}
          today={() => select(now.date)}
        />
        <button className="btn primary" onClick={() => addShift(date)}>
          <Plus size={18} />
          Add shift
        </button>
      </div>
      <section className="paper service-group work-feed">
        <div className="service">
          <div className="service-logo">
            <FeedIcon source="w2w" size={35} />
          </div>
          <div className="service-info">
            <h3>WhenToWork</h3>
            <p>
              {calendar
                ? "Last read " +
                  new Date(calendar.lastSuccess).toLocaleString([], {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  }) +
                  " · via Google Calendar"
                : "Use the calendar exported by W2W, or import your schedule file."}
            </p>
            {feeds.error.w2w && <p className="error">{feeds.error.w2w}</p>}
          </div>
          <div className="inline">
            {calendar ? (
              <button className="btn subtle" disabled={busy} onClick={() => feeds.refresh("w2w")}>
                <RefreshCw size={16} className={busy ? "spinning" : ""} />
                Refresh
              </button>
            ) : (
              <button
                className="btn subtle"
                onClick={() => open({ type: "import", source: "w2w" })}
              >
                <FileUp size={17} />
                Import VCAL
              </button>
            )}
            <button className="btn outline" onClick={() => open({ type: "feed", provider: "w2w" })}>
              {calendar ? "Manage" : "Connect"}
            </button>
          </div>
        </div>
      </section>
      <div className="shift-grid">
        <section className="paper shift-agenda">
          <PanelHead title="Shift schedule" />
          {days.map(({ date: d, slots }) => (
            <div className={"shift-day" + (d === now.date ? " today" : "")} key={d}>
              <button className="shift-date" onClick={() => go("Today", d)}>
                <span>{weekday(d)}</span>
                <b>{+d.slice(8)}</b>
              </button>
              <div>
                {slots.length ? (
                  slots.map((s) => {
                    const clashes = conflictsOn(schedule, s.item, s.day);
                    return (
                      <button
                        className="shift-link"
                        key={s.day + s.item.id}
                        onClick={() => edit(s.item, s.day)}
                      >
                        <strong>
                          {s.item.title}
                          {s.item.sample && <span className="sample-shift"> · Sample</span>}
                        </strong>
                        <span>
                          {s.carry
                            ? "From " +
                              md(s.day) +
                              " · ends " +
                              displayTime(hhmm(s.end), prefs.military)
                            : timeRange(s.item, prefs.military)}
                          {s.item.location && " · " + s.item.location}
                        </span>
                        {!s.carry && !!prefs.commute && (
                          <span className="departure">{leaveBy(s.item, prefs)}</span>
                        )}
                        {clashes.length > 0 && (
                          <small>
                            <AlertTriangle size={15} />
                            Overlaps {clashes[0].title}
                            {clashes.length > 1 ? " and " + (clashes.length - 1) + " more" : ""}
                          </small>
                        )}
                      </button>
                    );
                  })
                ) : (
                  <span className="hint">No scheduled shifts</span>
                )}
              </div>
              <IconButton label={"Add shift on " + md(d)} onClick={() => addShift(d)}>
                <Plus size={18} />
              </IconButton>
            </div>
          ))}
        </section>
        <section className="paper shift-stats">
          <h2>Scheduled hours</h2>
          <strong>{duration(total)}</strong>
          <p className="hint">
            {count} shift{count === 1 ? "" : "s"} starting this week
          </p>
          <div className="shift-chart">
            {days.map((d) => (
              <div key={d.date}>
                <span>{weekday(d.date)}</span>
                <progress max={longest} value={d.minutes} />
                <span>{d.minutes ? duration(d.minutes) : "—"}</span>
              </div>
            ))}
          </div>
          {worked > 0 && (
            <p className="notice-line warning">
              <AlertTriangle size={17} />
              {worked} shift{worked === 1 ? " overlaps" : "s overlap"} another entry.
            </p>
          )}
          <p className="hint">
            Overnight hours count toward the day they fall on. Totals use scheduled clock hours,
            including breaks.
          </p>
          <div className="commute-settings">
            <label>
              One-way commute
              <select
                value={prefs.commute || 0}
                onChange={(e) =>
                  commit([put({ ...prefs, commute: Number(e.target.value) })], "Commute updated")
                }
              >
                {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180].map(
                  (m) => (
                    <option key={m} value={m}>
                      {m ? duration(m) : "Off"}
                    </option>
                  ),
                )}
              </select>
            </label>
            <p className="hint">
              Plan my day leaves this time free before and after work. Enabled shift reminders come
              no later than your departure time.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
