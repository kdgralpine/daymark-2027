"use client";
import { useState } from "react";
import { Play, Pause, RotateCcw, Check, Timer, Coffee, Clock3, CheckCircle2 } from "lucide-react";
import { usePlanner, IconButton, Empty, PanelHead } from "./workspace";
import { occurs, md, weekday, duration, span, addDays } from "@/lib/dates";
import { formatCountdown, prepareSound } from "./engagement";
export default function Focus() {
  const { timer, setTimer, seconds, finish, prefs, now, date, sessions, items, toggleTask } =
    usePlanner();
  const [task, setTask] = useState(timer?.task || "");
  const [length, setLength] = useState(timer ? timer.total / 60 : prefs.focus);
  const [rest, setRest] = useState(timer?.rest || false);
  const [custom, setCustom] = useState(false);
  const options = items.filter(
    (it) =>
      it.kind === "task" &&
      ((occurs(it, date) && !it.done.includes(date)) || it.id === timer?.task),
  );
  const n = timer ? seconds : length * 60;
  const ratio = timer ? 1 - n / timer.total : 0;
  const running = !!timer?.until;
  const sel = options.find((it) => it.id === (timer ? timer.task : task));
  const isBreak = timer ? timer.rest : rest;
  const toggle = (started: number) => {
    prepareSound();
    if (!timer)
      setTimer({
        until: started + n * 1000,
        remaining: n,
        total: n,
        rest,
        label: rest ? "Take a break" : sel?.title || "Focus session",
        task: rest ? undefined : sel?.id,
        at: date,
      });
    else setTimer({ ...timer, remaining: n, until: running ? 0 : started + n * 1000 });
  };
  const reset = () => {
    setTimer(null);
    setTask(timer?.task || task);
    setRest(isBreak);
    setLength(timer ? timer.total / 60 : length);
  };
  const all = span(addDays(now.date, -6), 7);
  const stats = all.map((d) => ({
    d,
    value: sessions.filter((s) => s.date === d).reduce((sum, s) => sum + s.minutes, 0),
  }));
  const count = stats.reduce((sum, x) => sum + x.value, 0);
  const max = Math.max(...stats.map((x) => x.value), 30);
  return (
    <div className="focus-grid">
      <section className="focus-card paper">
        <div className="segments">
          {[false, true].map((b) => (
            <button
              key={String(b)}
              aria-pressed={isBreak === b}
              disabled={!!timer}
              onClick={() => {
                setRest(b);
                setLength(b ? prefs.rest : prefs.focus);
                setCustom(false);
              }}
            >
              {b ? "Break" : "Focus"}
            </button>
          ))}
        </div>
        <div className="dial">
          <svg viewBox="0 0 260 260" aria-hidden="true">
            <circle cx="130" cy="130" r="121" fill="none" stroke="#dceae2" strokeWidth="6" />
            {Array.from({ length: 60 }, (_, i) => (
              <path
                key={i}
                d={i % 5 ? "M130,19v3" : "M130,19v8"}
                stroke="#8fae9f"
                strokeWidth={i % 5 ? 1 : 2}
                transform={"rotate(" + i * 6 + " 130 130)"}
              />
            ))}
            <circle
              cx="130"
              cy="130"
              r="121"
              fill="none"
              stroke="var(--primary)"
              strokeWidth="6"
              strokeDasharray={ratio * 100 + " 100"}
              strokeLinecap="round"
              transform="rotate(-90 130 130)"
              pathLength="100"
            />
          </svg>
          <div>
            {isBreak ? <Coffee /> : <Timer />}
            <strong>{formatCountdown(n)}</strong>
            <span>{running ? (isBreak ? "Resting" : "Focusing") : timer ? "Paused" : "Ready"}</span>
          </div>
        </div>
        {timer ? (
          <h2>{timer.label}</h2>
        ) : (
          <>
            {!isBreak && (
              <select
                aria-label="Choose a focus task"
                value={sel?.id || ""}
                onChange={(e) => setTask(e.target.value)}
              >
                <option value="">Open focus session</option>
                {options.map((it) => (
                  <option value={it.id} key={it.id}>
                    {it.title}
                  </option>
                ))}
              </select>
            )}
            <div className="inline focus-length">
              {(isBreak ? [5, 10, 15] : [15, 25, 50]).map((v) => (
                <button
                  key={v}
                  className={!custom && v === length ? "selected" : ""}
                  onClick={() => {
                    setLength(v);
                    setCustom(false);
                  }}
                >
                  {v} min
                </button>
              ))}
              {custom || !(isBreak ? [5, 10, 15] : [15, 25, 50]).includes(length) ? (
                <input
                  type="number"
                  min={1}
                  max={180}
                  aria-label="Minutes"
                  value={length || ""}
                  onChange={(e) =>
                    setLength(Math.max(0, Math.min(180, Math.floor(+e.target.value))))
                  }
                />
              ) : (
                <button onClick={() => setCustom(true)}>Custom</button>
              )}
            </div>
          </>
        )}
        <div className="inline timer-controls">
          {timer && (
            <IconButton label="Reset timer" onClick={reset}>
              <RotateCcw />
            </IconButton>
          )}
          <button className="btn primary" disabled={!n} onClick={() => toggle(Date.now())}>
            {running ? <Pause size={19} /> : <Play size={18} />}
            {running ? "Pause" : timer ? "Resume" : isBreak ? "Start break" : "Start focus"}
          </button>
          {timer && (
            <IconButton label="Finish session" onClick={finish}>
              <Check />
            </IconButton>
          )}
        </div>
        {sel && (
          <button className="text-link" onClick={() => toggleTask(sel, timer?.at || date)}>
            <CheckCircle2 size={17} />
            {sel.done.includes(timer?.at || date) ? "Reopen task" : "Mark task complete"}
          </button>
        )}
        <p className="hint">
          {timer
            ? "The timer follows you around Daymark on this device."
            : "Choose a task, or take a little time for yourself."}
        </p>
      </section>
      <div className="stack">
        <section className="paper focus-stats">
          <h2>Last 7 days</h2>
          <strong>{duration(count)}</strong>
          <div className="focus-chart">
            {stats.map(({ d, value }) => (
              <div key={d}>
                <span>{value || ""}</span>
                <div>
                  <i style={{ height: (value / max) * 100 + "%" }} />
                </div>
                <span>{weekday(d)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="paper recent-focus">
          <PanelHead title="Recent sessions" />
          {!sessions.length ? (
            <Empty
              icon={Clock3}
              title="No sessions yet"
              description="Your first full minute of focus will count toward the week."
            />
          ) : (
            sessions.slice(0, 7).map((s) => (
              <div className="session-row" key={s.id}>
                <Clock3 size={18} />
                <div>
                  <strong>{s.title}</strong>
                  <small>{md(s.date)}</small>
                </div>
                <span>{duration(s.minutes)}</span>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
