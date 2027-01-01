import { z } from "zod";
import { protectedRequest, saveChanges, changesSince, json, changeSchema } from "@/lib/server";

export const dynamic = "force-dynamic";
export function GET(req: Request) {
  return protectedRequest(req, async (owner) => {
    const from = z.coerce
      .number()
      .int()
      .nonnegative()
      .safe()
      .parse(new URL(req.url).searchParams.get("since") || 0);
    return json(await changesSince(owner, from));
  });
}
export function POST(req: Request) {
  return protectedRequest(req, async (owner) => {
    const changes = z
      .array(changeSchema)
      .min(1)
      .max(45)
      .parse(await req.json());
    return json({ results: await saveChanges(owner, changes) });
  });
}
