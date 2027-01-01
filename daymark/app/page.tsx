import { getChatGPTUser } from "./chatgpt-auth";
import Planner from "./Planner";
export const dynamic = "force-dynamic";
export default async function Home() {
  const user = await getChatGPTUser();
  return <Planner person={user ? { id: user.userId, name: user.fullName || "" } : null} />;
}
