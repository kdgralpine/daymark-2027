"use client";
import { usePlanner } from "./workspace";
import Calendar from "./Calendar";
import Shifts from "./Shifts";
import { Tasks, Habits, Notes, Inbox, Goals } from "./Collections";
import Focus from "./Focus";
import { Connections, Settings } from "./Connections";
export function Pages() {
  const { page } = usePlanner();
  switch (page) {
    case "Calendar":
      return <Calendar />;
    case "Work shifts":
      return <Shifts />;
    case "Tasks":
      return <Tasks />;
    case "Inbox":
      return <Inbox />;
    case "Notes":
      return <Notes />;
    case "Habits":
      return <Habits />;
    case "Goals":
      return <Goals />;
    case "Focus":
      return <Focus />;
    case "Settings":
      return <Settings />;
    case "Connections":
      return <Connections />;
    default:
      return null;
  }
}
