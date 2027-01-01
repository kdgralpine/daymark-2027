import Planner from "../daymark/app/Planner";
import { AccountAccess } from "../daymark/app/Account";
import { type Person } from "../daymark/lib/model";

declare const __DAYMARK_HOME__: string;

export default function LocalApp({ identity }: { identity: Person }) {
  const home = __DAYMARK_HOME__;
  if (!home) return <Planner person={identity} />;
  // A repository under github.io shares its origin with other repositories.
  // Only open the isolated account site. Never forward data or accept messages.
  const open = () => {
    window.open(home, "_blank", "noopener,noreferrer");
  };
  return (
    <AccountAccess.Provider value={{ signed: false, open, home, external: true }}>
      <Planner person={identity} />
    </AccountAccess.Provider>
  );
}
