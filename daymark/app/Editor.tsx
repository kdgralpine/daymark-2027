"use client";
import { useMemo, useState, type FormEvent } from "react";
import {
  Plus,
  Check,
  Trash2,
  Timer,
  Copy,
  CalendarPlus,
  Link2,
  ChevronDown,
  ChevronUp,
  X,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import {
  makeItem,
  makeHabit,
  colors,
  repeats,
  reminders,
  habitIcons,
  entrySchema,
  initialLists,
  put,
  remove,
  sourceName,
  safeUrl,
  uid,
  addOrRemove,
  type Entry,
  type Item,
  type Goal,
  type Habit,
  type List,
  type Note,
  type Operation,
} from "@/lib/model";
import {
  span,
  weekStart,
  weekday,
  displayTime,
  minutes,
  md,
  duration,
  hhmm,
  asDate,
  leaveBy,
} from "@/lib/dates";
import {
  usePlanner,
  Dialog,
  IconButton,
  ListSelect,
  CheckButton,
  palette,
  symbols,
  FeedIcon,
} from "./workspace";
import { parseQuick, splitOccurrence } from "@/lib/quick";
import { conflictsOn } from "@/lib/shifts";
import { downloadCalendar } from "@/lib/export";

const labels = {
  task: "task",
  event: "event",
  habit: "habit",
  goal: "goal",
  list: "calendar",
  note: "note",
};
type Editable = Item | Habit | Goal | List | Note;

export function Editor({
  entry,
  at,
  quick = false,
}: {
  entry: Editable;
  at?: string;
  quick?: boolean;
}) {
  const {
    entries,
    close,
    store,
    commit,
    prefs,
    lists,
    list,
    date,
    now,
    edit,
    focus,
    items,
    hidden,
    toggleList,
  } = usePlanner();
  const existing = !!store.current(entry.id);
  const [draft, setDraft] = useState<Editable>(entry);
  const [error, setError] = useState("");
  const [scope, setScope] = useState<"single" | "series">(
    at && "repeat" in entry && entry.repeat !== "none" ? "single" : "series",
  );
  const [more, setMore] = useState(
    ("notes" in draft && !!draft.notes) || ("url" in draft && !!draft.url),
  );
  const [deleting, setDeleting] = useState(false);
  const [pendingStep, setPendingStep] = useState("");
  const [raw, setRaw] = useState("");

  const patch = (changes: Partial<Editable>) => {
    setDraft((d) => ({ ...d, ...changes }) as Editable);
    setError("");
  };
  const item = draft.kind === "event" || draft.kind === "task" ? draft : null;
  const single = item && scope === "single" && at && "repeat" in entry && entry.repeat !== "none";
  const day =
    single && item.date === (entry as Item).date ? at! : "date" in draft ? draft.date : date;
  const isRepeat = "repeat" in entry && entry.repeat !== "none";
  const [oneDate, setOneDate] = useState(at || date);
  const shown = single ? oneDate : day;
  const allSteps = "steps" in draft ? draft.steps : [];
  const steps = allSteps.map((s, i) => ({ ...s, i }));
  const updateStep = (i: number, change: Partial<Item["steps"][number]>) =>
    patch({ steps: allSteps.map((s, n) => (n === i ? { ...s, ...change } : s)) });
  const addStep = () => {
    if (pendingStep.trim()) {
      patch({ steps: [...allSteps, { title: pendingStep.trim(), done: false }] });
      setPendingStep("");
    }
  };
  const useQuick = !existing && !!item;
  const proposed = useMemo(
    () => parseQuick(raw, now.date < "2027-01-01" ? "2027-01-01" : now.date, lists),
    [raw, now.date, lists],
  );
  const recognized = !!raw && proposed.title !== raw.trim() && Object.keys(proposed).length > 1;
  const applyQuick = () => {
    patch({ ...proposed, ...(proposed.time ? { reminder: prefs.reminder } : {}) });
    setRaw("");
  };
  function switchKind(kind: "task" | "event" | "note" | "habit") {
    if (kind === draft.kind) return;
    const title = draft.title;
    const newEntry =
      kind === "note"
        ? ({
            kind,
            id: entry.id,
            title,
            date: shown,
            pinned: false,
            body: item?.notes || "",
            updated: 0, // Final timestamp is assigned when the draft is saved.
          } as Note)
        : kind === "habit"
          ? { ...makeHabit(title, "water", shown), id: entry.id }
          : makeItem(kind, shown, {
              ...item,
              id: entry.id,
              title,
              kind,
              notes: draft.kind === "note" ? draft.body : item?.notes || "",
              time: kind === "event" ? item?.time || "09:00" : "",
              minutes: kind === "event" ? 60 : 30,
              reminder: kind === "event" ? prefs.reminder : -1,
            });
    setDraft(newEntry);
    setError("");
    setRaw("");
  }
  function save(e?: FormEvent) {
    e?.preventDefault();
    const next = { ...draft, title: draft.title.trim(), sample: false } as Editable;
    if (!next.title) {
      setError("Give this " + labels[draft.kind] + " a title.");
      return;
    }
    if (next.kind === "note") next.updated = Date.now();
    if (
      next.kind === "list" &&
      lists.some(
        (l) => l.id !== draft.id && l.title.toLowerCase() === draft.title.trim().toLowerCase(),
      )
    ) {
      setError("That calendar name is taken.");
      return;
    }
    if ("steps" in next) {
      next.steps = next.steps.filter((s) => s.title.trim());
      if (pendingStep.trim()) next.steps.push({ title: pendingStep.trim(), done: false });
    }
    if ("repeat" in next) {
      if (next.until && next.until < next.date && !single) {
        setError("Choose an end date after the start.");
        return;
      }
      if (next.url && !safeUrl(next.url)) {
        setError("Use a full link starting with https:// or http://.");
        setMore(true);
        return;
      }
      if (!single && "date" in entry && entry.date !== next.date && next.repeat === "none") {
        if (next.done.includes(entry.date)) next.done = [next.date];
        delete next.endDate;
      }
    }
    const result = entrySchema.safeParse(next);
    if (!result.success) {
      setError(
        "Check " + result.error.issues[0].path.join(" ") + ". " + result.error.issues[0].message,
      );
      return;
    }
    let ops: Operation[] = [put(next)];
    if (single && "repeat" in next && "repeat" in entry) {
      ops = splitOccurrence(entry, at!, {
        ...next,
        date: oneDate,
        done: next.done.includes(at!) ? [oneDate] : [],
      }).map(put);
    }
    if (commit(ops, (existing ? "Saved " : "Added ") + labels[draft.kind])) {
      if ("list" in next && hidden.includes(next.list)) toggleList(next.list);
      close();
    }
  }
  const del = () => {
    const ops: Operation[] =
      single && "repeat" in entry
        ? [put({ ...entry, skip: [...new Set([...entry.skip, at!])] })]
        : [remove(entry.id)];
    if (entry.kind === "list") {
      ops.push(
        ...entries
          .filter((e) => "list" in e && e.list === entry.id)
          .map((e) => put({ ...e, list: "personal" } as Entry)),
      );
      if (hidden.includes(entry.id)) toggleList(entry.id);
    }
    if (commit(ops, "Removed " + labels[entry.kind])) close();
  };
  const conflicts = item && item.time ? conflictsOn(items, item, shown) : [];
  const showSubtasks = draft.kind === "goal" || draft.kind === "task";
  const canDelete =
    existing && (draft.kind !== "list" || !initialLists.some((l) => l.id === draft.id));
  const endTime = item?.time ? hhmm(minutes(item.time) + item.minutes) : "";
  const durationChoices = [10, 15, 20, 25, 30, 40, 45, 60, 75, 90, 120, 150, 180, 240, 360, 480];
  const sample = existing && entry.sample;
  if (deleting)
    return (
      <Dialog
        title={"Delete " + labels[draft.kind] + "?"}
        onClose={() => setDeleting(false)}
        actions={
          <>
            <button className="btn ghost" onClick={() => setDeleting(false)}>
              Cancel
            </button>
            <button className="btn danger" onClick={del}>
              Delete
            </button>
          </>
        }
      >
        <p>{draft.title}</p>
        <p className="hint">
          {draft.kind === "list"
            ? "Its events, goals and tasks will move to " + list("personal").title + "."
            : single
              ? "Only this occurrence will be removed."
              : isRepeat
                ? "Every occurrence in the series will be removed."
                : item?.source
                  ? "The source calendar will stay unchanged. Refreshing a connected feed can restore this item."
                  : "This removes the " + labels[draft.kind] + " from your planner."}
        </p>
      </Dialog>
    );
  return (
    <Dialog
      className="editor"
      title={
        existing ? "Edit " + labels[draft.kind] : quick ? "Add new" : "New " + labels[draft.kind]
      }
      actions={
        <>
          {canDelete && (
            <IconButton
              label={"Delete " + labels[draft.kind]}
              className="delete-action"
              onClick={() => setDeleting(true)}
            >
              <Trash2 size={19} />
            </IconButton>
          )}
          {existing && item && (
            <IconButton
              label="Duplicate"
              onClick={() => {
                const other = { ...item };
                delete other.source;
                delete other.imported;
                edit({
                  ...other,
                  id: uid(),
                  title: item.title.slice(0, 248) + " (copy)",
                  date: shown,
                  done: [],
                  skip: [],
                  sample: false,
                });
              }}
            >
              <Copy size={18} />
            </IconButton>
          )}
          {existing && item && (
            <IconButton
              label="Download for Calendar"
              onClick={() => {
                const count = downloadCalendar([item], shown, shown, prefs, true);
                if (!count) setError("Save this item first or reopen it if it’s complete.");
              }}
            >
              <CalendarPlus size={19} />
            </IconButton>
          )}
          <div className="grow" />
          <button className="btn ghost" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" form="edit-form" type="submit">
            {existing ? "Save changes" : "Add " + labels[draft.kind]}
          </button>
        </>
      }
    >
      <form id="edit-form" className="form" onSubmit={save}>
        {quick && (
          <div className="segments equal">
            {(["task", "event", "note", "habit"] as const).map((k) => (
              <button
                type="button"
                key={k}
                onClick={() => switchKind(k)}
                aria-pressed={draft.kind === k}
              >
                {k[0].toUpperCase() + k.slice(1)}
              </button>
            ))}
          </div>
        )}
        {sample && <p className="hint">Saving this example adds it to your personal plan.</p>}
        {item?.source && (
          <div className="notice-line">
            <FeedIcon source={item.source} size={22} />
            <span>
              {sourceName[item.source]} · Edits stay here. A changed feed can replace source
              details.
            </span>
          </div>
        )}
        {isRepeat && at && (
          <div className="segments equal">
            <button
              type="button"
              aria-pressed={scope === "single"}
              onClick={() => setScope("single")}
            >
              Only {md(at)}
            </button>
            <button
              type="button"
              aria-pressed={scope === "series"}
              onClick={() => setScope("series")}
            >
              Entire series
            </button>
          </div>
        )}
        <input
          className="title-input"
          data-first
          aria-label="Title"
          placeholder={
            {
              task: "What needs doing?",
              event: "Event title",
              note: "Note title",
              habit: "Name your habit",
              list: "Calendar name",
              goal: "What do you want to achieve?",
            }[draft.kind]
          }
          value={draft.title}
          required
          maxLength={draft.kind === "list" ? 32 : draft.kind === "habit" ? 55 : 256}
          onChange={(e) => {
            patch({ title: e.target.value });
            if (useQuick) setRaw(e.target.value);
          }}
        />
        {useQuick &&
          (recognized ? (
            <button type="button" className="parse-tip" onClick={applyQuick}>
              <Check size={16} />
              Apply{" "}
              {[
                proposed.date && md(proposed.date),
                proposed.time && displayTime(proposed.time, prefs.military),
                proposed.minutes && duration(proposed.minutes),
                proposed.priority === 2
                  ? "High priority"
                  : proposed.priority === 1
                    ? "Medium priority"
                    : "",
                proposed.repeat && repeats[proposed.repeat],
                proposed.list && list(proposed.list).title,
              ]
                .filter(Boolean)
                .join(" · ")}
            </button>
          ) : (
            !draft.title && (
              <p className="hint close-hint">Try “Study tomorrow at 4pm for 45m #School”</p>
            )
          ))}
        {item && (
          <>
            <div className="fields triple">
              <label>
                Date
                <input
                  type="date"
                  required
                  min="1900-01-01"
                  max="2199-12-31"
                  value={shown}
                  onChange={(e) =>
                    single ? setOneDate(e.target.value) : patch({ date: e.target.value })
                  }
                />
              </label>
              <label>
                {item.kind === "task" ? "Time" : "Start"}
                <input
                  type="time"
                  value={item.time}
                  disabled={item.kind === "event" && !item.time}
                  onChange={(e) => patch({ time: e.target.value })}
                />
              </label>
              {item.kind === "event" && item.time ? (
                <label>
                  End{minutes(item.time) + item.minutes >= 1440 ? " (+1d)" : ""}
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => {
                      if (e.target.value)
                        patch({
                          minutes:
                            (minutes(e.target.value) - minutes(item.time) + 1440) % 1440 || 1440,
                        });
                    }}
                  />
                </label>
              ) : (
                <label>
                  Duration
                  <select
                    disabled={item.kind === "event"}
                    value={item.minutes}
                    onChange={(e) => patch({ minutes: +e.target.value })}
                  >
                    {[...new Set([...durationChoices, item.minutes])]
                      .sort((a, b) => a - b)
                      .map((m) => (
                        <option value={m} key={m}>
                          {duration(m)}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </div>
            {item.kind === "event" && (
              <div className="inline spread">
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={!item.time}
                    onChange={(e) => patch({ time: e.target.checked ? "" : "09:00", shift: false })}
                  />
                  All day
                </label>
                {item.time && (
                  <label className="check-field">
                    <input
                      type="checkbox"
                      disabled={item.source === "w2w"}
                      checked={!!item.shift}
                      onChange={(e) =>
                        patch({
                          shift: e.target.checked,
                          list: e.target.checked ? "work" : item.list,
                        })
                      }
                    />
                    Work shift
                  </label>
                )}
              </div>
            )}
            {leaveBy(item, prefs) && (
              <p className="hint">
                {leaveBy(item, prefs)} · {duration(prefs.commute || 0)} each way.{" "}
                {item.reminder >= 0 &&
                  item.reminder < (prefs.commute || 0) &&
                  "Your reminder will move up to departure."}
              </p>
            )}
            {!!conflicts.length && (
              <p className="notice-line warning">
                <AlertTriangle size={17} />
                Overlaps {conflicts[0].title}
                {conflicts.length > 1 ? " and " + (conflicts.length - 1) + " more" : ""}.
              </p>
            )}
            <div className="fields">
              <label>
                Calendar
                <ListSelect id={item.list} set={(id) => patch({ list: id })} />
              </label>
              {item.kind === "task" ? (
                <label>
                  Priority
                  <select
                    value={item.priority}
                    onChange={(e) => patch({ priority: +e.target.value as 0 | 1 | 2 })}
                  >
                    <option value={0}>Normal</option>
                    <option value={1}>Medium</option>
                    <option value={2}>High</option>
                  </select>
                </label>
              ) : (
                <label>
                  Location
                  <input
                    value={item.location}
                    maxLength={300}
                    placeholder="Add a place"
                    onChange={(e) => patch({ location: e.target.value })}
                  />
                </label>
              )}
            </div>
            <div className="fields">
              {!single && (
                <label>
                  Repeat
                  <select
                    value={item.repeat}
                    onChange={(e) =>
                      patch({
                        repeat: e.target.value as Item["repeat"],
                        until: e.target.value === "none" ? "" : item.until,
                      })
                    }
                  >
                    {Object.entries(repeats).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Reminder{!item.time ? " (from 9 AM)" : ""}
                <select
                  value={item.reminder}
                  onChange={(e) => patch({ reminder: +e.target.value })}
                >
                  {reminders.map(([k, v]) => (
                    <option key={k} value={k}>
                      {k === 0 && !item.time ? "At 9 AM" : v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {!single && item.repeat !== "none" && (
              <label>
                Repeat through (optional)
                <input
                  type="date"
                  value={item.until}
                  min={item.date}
                  max="2199-12-31"
                  onChange={(e) => patch({ until: e.target.value })}
                />
              </label>
            )}
            {item.kind === "task" && existing && (
              <div className="inline spread">
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={item.done.includes(at || item.date)}
                    onChange={() => patch({ done: addOrRemove(item.done, at || item.date) })}
                  />
                  Completed
                </label>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => focus(entry as Item, at || item.date)}
                >
                  <Timer size={18} />
                  Focus on task
                </button>
              </div>
            )}
          </>
        )}
        {draft.kind === "note" && (
          <>
            <textarea
              className="note-editor"
              placeholder="Write a note…"
              aria-label="Note body"
              rows={10}
              maxLength={20000}
              value={draft.body}
              onChange={(e) => patch({ body: e.target.value })}
            />
            <div className="fields">
              <label>
                Day
                <input
                  type="date"
                  value={draft.date}
                  required
                  onChange={(e) => patch({ date: e.target.value })}
                />
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={draft.pinned}
                  onChange={() => patch({ pinned: !draft.pinned })}
                />
                Pin to top
              </label>
            </div>
          </>
        )}
        {draft.kind === "goal" && (
          <div className="fields">
            <label>
              Target date
              <input
                type="date"
                value={draft.date}
                required
                onChange={(e) => patch({ date: e.target.value })}
              />
            </label>
            <label>
              Calendar
              <ListSelect id={draft.list} set={(id) => patch({ list: id })} />
            </label>
          </div>
        )}
        {draft.kind === "habit" && (
          <>
            <label>
              Start date
              <input
                type="date"
                required
                value={draft.since}
                onChange={(e) => patch({ since: e.target.value })}
              />
            </label>
            <div>
              <span className="field-label">Repeat on</span>
              <div className="weekday-pick">
                {span(weekStart("2027-01-01", prefs.monday), 7).map((d) => {
                  const n = asDate(d).getDay(),
                    checked = draft.weekdays.includes(n);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={checked}
                      onClick={() => {
                        if (checked && draft.weekdays.length === 1) return;
                        patch({
                          weekdays: checked
                            ? draft.weekdays.filter((x) => x !== n)
                            : [...draft.weekdays, n],
                        });
                      }}
                    >
                      {weekday(d).slice(0, 2)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <span className="field-label">Icon</span>
              <div className="symbol-pick">
                {habitIcons.map((k) => {
                  const Icon = symbols[k];
                  return (
                    <IconButton
                      key={k}
                      label={k}
                      pressed={draft.symbol === k}
                      onClick={() => patch({ symbol: k })}
                    >
                      <Icon />
                    </IconButton>
                  );
                })}
              </div>
            </div>
          </>
        )}
        {draft.kind === "list" && (
          <div>
            <span className="field-label">Color</span>
            <div className="colors">
              {colors.map((c) => (
                <button
                  type="button"
                  key={c}
                  style={palette(c)}
                  aria-label={c}
                  aria-pressed={draft.color === c}
                  onClick={() => patch({ color: c })}
                >
                  {draft.color === c && <Check />}
                </button>
              ))}
            </div>
          </div>
        )}
        {showSubtasks && (
          <div className="step-editor">
            <span className="field-label">{draft.kind === "goal" ? "Milestones" : "Subtasks"}</span>
            {steps.map(({ title, done, i }) => (
              <div className="inline step" key={i}>
                <CheckButton
                  checked={done}
                  label={"Check " + title}
                  click={() => updateStep(i, { done: !done })}
                />
                <input
                  aria-label={"Step " + (i + 1)}
                  value={title}
                  onChange={(e) => updateStep(i, { title: e.target.value })}
                  maxLength={256}
                />
                <IconButton
                  label={"Remove " + title}
                  onClick={() => patch({ steps: allSteps.filter((_, n) => i !== n) })}
                >
                  <X size={16} />
                </IconButton>
              </div>
            ))}
            {steps.length < 75 && (
              <div className="inline step-add">
                <input
                  maxLength={256}
                  value={pendingStep}
                  placeholder={draft.kind === "goal" ? "Add milestone" : "Add subtask"}
                  aria-label="New step"
                  onChange={(e) => setPendingStep(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addStep();
                    }
                  }}
                />
                <IconButton label="Add step" onClick={addStep}>
                  <Plus />
                </IconButton>
              </div>
            )}
          </div>
        )}
        {item && (
          <>
            <button type="button" className="text-link" onClick={() => setMore(!more)}>
              <Link2 size={17} />
              Notes & link{more ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {more && (
              <label>
                Link
                <div className="inline">
                  <input
                    type="url"
                    maxLength={2048}
                    value={item.url}
                    placeholder="https://"
                    onChange={(e) => patch({ url: e.target.value })}
                  />
                  {item.url && safeUrl(item.url) && (
                    <a
                      href={item.url}
                      rel="noopener noreferrer"
                      target="_blank"
                      className="btn subtle"
                    >
                      Open <ExternalLink size={15} />
                    </a>
                  )}
                </div>
              </label>
            )}
          </>
        )}
        {"notes" in draft && (more || draft.kind === "goal") && (
          <label>
            Notes
            <textarea
              value={draft.notes}
              maxLength={12000}
              rows={3}
              onChange={(e) => patch({ notes: e.target.value })}
            />
          </label>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
