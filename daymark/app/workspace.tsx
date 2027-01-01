"use client";
import {
  createContext,
  useContext,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
} from "react";
import {
  BriefcaseBusiness,
  X,
  Check,
  BookOpen,
  Footprints,
  Music,
  Heart,
  Sun,
  Salad,
  Palette,
  Droplets,
  Dumbbell,
  Moon,
  GraduationCap,
  Flower2,
  Plus,
  CalendarDays,
  Inbox,
  NotebookPen,
  Target,
  Timer,
  CalendarCheck2,
  ChartNoAxesColumn,
  Settings2,
  Blocks,
  ListChecks,
  CloudCheck,
  RefreshCw,
  CloudOff,
  HardDrive,
  ChevronDown,
} from "lucide-react";
import type {
  Entry,
  Item,
  Prefs,
  Page,
  Person,
  List,
  Note,
  Habit,
  Update,
  Goal,
  Session,
  Operation,
} from "@/lib/model";
import { asset, windowsApp } from "@/lib/platform";
import type { PlannerStore, Status } from "@/lib/sync";
import type { FeedInfo, Provider } from "@/lib/feeds";

export type Layer =
  | { type: "edit"; entry: Entry; at?: string }
  | {
      type:
        | "search"
        | "add"
        | "plan"
        | "samples"
        | "date"
        | "notifications"
        | "share"
        | "alerts"
        | "help"
        | "export"
        | "install"
        | "desktop"
        | "roll"
        | "filters";
    }
  | { type: "feed"; provider: Provider }
  | { type: "import"; source: Provider | "file" }
  | { type: "day"; date: string };
export const icons = {
  Today: Sun,
  Calendar: CalendarDays,
  Tasks: CalendarCheck2,
  Inbox,
  Habits: ChartNoAxesColumn,
  Goals: Target,
  Notes: NotebookPen,
  Focus: Timer,
  "Work shifts": BriefcaseBusiness,
  Connections: Blocks,
  Settings: Settings2,
};
export const symbols = {
  read: BookOpen,
  water: Droplets,
  move: Dumbbell,
  mind: Flower2,
  sleep: Moon,
  run: Footprints,
  music: Music,
  study: GraduationCap,
  heart: Heart,
  sun: Sun,
  food: Salad,
  art: Palette,
};
export const mainNav: Page[] = [
  "Today",
  "Calendar",
  "Tasks",
  "Inbox",
  "Work shifts",
  "Habits",
  "Goals",
  "Notes",
  "Focus",
];
export const palette = (color: List["color"]) =>
  ({
    "--accent": "var(--" + color + ")",
    "--wash": "var(--" + color + "-bg)",
    "--ink": "var(--" + color + "-ink)",
  }) as CSSProperties;
export type Notice = {
  message: string;
  action?: string;
  fn?: () => void;
  expire?: number;
};
export type TimerState = {
  label: string;
  task?: string;
  at: string;
  total: number;
  remaining: number;
  until: number;
  rest: boolean;
};
export type DeviceOptions = {
  enabled: boolean;
  brief: string;
  wrap: string;
  quietStart: string;
  quietEnd: string;
  sound: boolean;
};
export type FeedState = {
  infos: FeedInfo[];
  busy: string;
  error: Partial<Record<Provider, string>>;
  loaded: boolean;
  available: boolean;
  linked: boolean;
  setDesktopRefresh: (provider: Provider, desktop: boolean) => Promise<boolean>;
  refresh: (
    provider: Provider,
    link?: string,
    quiet?: boolean,
    desktop?: boolean,
  ) => Promise<boolean>;
  disconnect: (provider: Provider, clear: boolean) => Promise<boolean>;
};
export type Theme = "light" | "dark" | "system";
export type View = {
  theme: Theme;
  dark: boolean;
  setTheme: (value: Theme) => void;
  person: Person;
  store: PlannerStore;
  status: Status;
  message: string;
  page: Page;
  date: string;
  now: { date: string; time: string };
  prefs: Prefs;
  go: (p: Page, d?: string) => void;
  select: (d: string) => void;
  layer: Layer | null;
  open: (l: Layer | null) => void;
  close: () => void;
  edit: (entry: Entry, at?: string) => void;
  create: (
    kind: "task" | "event" | "habit" | "goal" | "note" | "list",
    d?: string,
    time?: string,
    list?: string,
  ) => void;
  commit: (ops: Operation[], message?: string, undo?: boolean) => boolean;
  notify: (n: Notice | string) => void;
  entries: Entry[];
  items: Item[];
  visible: Item[];
  lists: List[];
  habits: Habit[];
  updates: Update[];
  notes: Note[];
  goals: Goal[];
  sessions: Session[];
  list: (id: string) => List;
  hidden: string[];
  toggleList: (id: string) => void;
  toggleTask: (it: Item, at: string) => void;
  toggleHabit: (h: Habit, d: string) => void;
  timer: TimerState | null;
  setTimer: (v: TimerState | null) => void;
  focus: (task?: Item, at?: string) => void;
  seconds: number;
  finish: () => void;
  device: DeviceOptions;
  setDevice: (v: DeviceOptions) => void;
  feeds: FeedState;
};
export const Context = createContext<View | null>(null);
export const usePlanner = () => useContext(Context)!;
export function IconButton({
  label,
  children,
  onClick,
  className = "",
  disabled = false,
  pressed,
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  className?: string;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      className={"icon-button " + className}
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function Dialog({
  title,
  children,
  wide = false,
  actions,
  className = "",
  onClose,
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
  actions?: ReactNode;
  className?: string;
  onClose?: () => void;
}) {
  const { close } = usePlanner();
  const ref = useRef<HTMLDialogElement>(null);
  const exit = onClose || close;
  const pressed = useRef(false);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    const target = dialog.querySelector<HTMLElement>("[data-first]");
    if (target) target.focus();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = before;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"dialog " + (wide ? "wide " : "") + className}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
      onPointerDown={(e) => {
        pressed.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressed.current && e.target === e.currentTarget) exit();
      }}
    >
      <div className="dialog-inside">
        <div className="dialog-head">
          <h2 id="modal-title">{title}</h2>
          <IconButton label="Close" onClick={exit}>
            <X />
          </IconButton>
        </div>
        <div className="dialog-body">{children}</div>
        {actions && <div className="dialog-foot">{actions}</div>}
      </div>
    </dialog>
  );
}
export function CheckButton({
  checked,
  label,
  click,
  className = "",
}: {
  checked: boolean;
  label: string;
  click: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={click}
      className={"round-check " + (checked ? "checked " : "") + className}
    >
      <span>{checked && <Check size={13} strokeWidth={3} />}</span>
    </button>
  );
}
export function PanelHead({
  title,
  children,
  icon: Icon,
  add,
  extra,
}: {
  title: string;
  children?: ReactNode;
  icon?: typeof Plus;
  add?: () => void;
  extra?: ReactNode;
}) {
  return (
    <div className="panel-head">
      <h2>
        {Icon && <Icon />}
        {title}
        {extra}
      </h2>
      <div className="inline">
        {children}
        {add && (
          <IconButton
            label={
              "Add " +
              ({
                Schedule: "event",
                "My tasks": "task",
                "Daily habits": "habit",
              }[title] ?? title.toLowerCase())
            }
            onClick={add}
          >
            <Plus />
          </IconButton>
        )}
      </div>
    </div>
  );
}
export function Empty({
  title,
  description,
  action,
  click,
  icon: Icon = ListChecks,
}: {
  title: string;
  description?: string;
  action?: string;
  click?: () => void;
  icon?: typeof Plus;
}) {
  return (
    <div className="empty">
      <Icon size={30} />
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action && (
        <button className="btn subtle" onClick={click}>
          {action}
        </button>
      )}
    </div>
  );
}
export function StatusIcon({ status }: { status: Status }) {
  const Icon =
    status === "Synced"
      ? windowsApp
        ? HardDrive
        : CloudCheck
      : status === "Syncing" || status === "Opening"
        ? RefreshCw
        : status === "On this device"
          ? HardDrive
          : CloudOff;
  return <Icon size={16} className={status === "Syncing" ? "spinning" : ""} />;
}
export function ListSelect({ id, set }: { id: string; set: (id: string) => void }) {
  const { list, lists } = usePlanner();
  return (
    <span className="select-dotted">
      <i className="dot" style={palette(list(id).color)} />
      <select value={id} onChange={(e) => set(e.target.value)}>
        {lists.map((l) => (
          <option key={l.id} value={l.id}>
            {l.title}
          </option>
        ))}
      </select>
    </span>
  );
}
export function DropHint() {
  return <ChevronDown size={15} />;
}
export function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className={"brand" + (small ? " small" : "")}>
      <img src={asset("favicon.svg")} alt="" width={40} height={38} />
      Daymark
    </span>
  );
}
export function FeedIcon({ source, size = 24 }: { source: Update["source"]; size?: number }) {
  if (source === "canvas")
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="16" fill="#D94238" />
        {Array.from({ length: 8 }, (_, i) => (
          <g transform={"rotate(" + i * 45 + " 16 16)"} key={i} fill="white">
            <circle cx="16" cy="6" r="2.05" />
            <circle cx="16" cy="10" r="1" />
          </g>
        ))}
      </svg>
    );
  if (source === "w2w")
    return (
      <span
        className="w2w-icon"
        style={{ width: size, height: size, fontSize: size * 0.43 }}
        aria-hidden="true"
      >
        W
      </span>
    );
  if (source === "teams")
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="26" cy="9" r="3.9" fill="#665CC8" />
        <path d="M21 15h10v6a5 5 0 0 1-10 0z" fill="#685BC7" />
        <circle cx="17" cy="7" r="5.1" fill="#9186E5" />
        <path d="M9 14h16v8a8 8 0 0 1-16 0z" fill="#8479DB" />
        <rect x="1" y="9" width="16" height="16" rx="2.5" fill="#5046AB" />
        <path d="M5 13h8m-4 0v8" stroke="white" strokeWidth="2.3" />
      </svg>
    );
  return source === "planner" ? (
    <img src={asset("favicon.svg")} width={size} height={size} alt="" />
  ) : (
    <CalendarDays size={size} />
  );
}
