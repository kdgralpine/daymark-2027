import { signedInCli } from "./firebase-cli.mjs";
import { mkdir, writeFile } from "node:fs/promises";

// Read only the SDK identifiers belonging to the chosen web app. Executed by
// the maintainer after signing in to the Firebase CLI, never by an end user.
const project = process.argv[2];
const appId = process.argv[3];
if (
  !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) ||
  project.startsWith("demo-") ||
  !/^1:\d+:web:[0-9a-f]+$/.test(appId)
)
  throw Error("Use the Firebase project ID and public web app ID.");
let config;
try {
  const cli = await signedInCli(project);
  config = await cli.get(
    "firebase",
    "projects/" + project + "/webApps/" + appId + "/config",
    "appId,apiKey,authDomain,projectId",
  );
} catch {
  throw Error(
    "Could not read web configuration. Verify your Firebase CLI login, project and app ID.",
  );
}
if (
  config?.appId !== appId ||
  config.projectId !== project ||
  config.authDomain !== project + ".firebaseapp.com" ||
  !/^AIza[\w-]{35}$/.test(config.apiKey)
)
  throw Error("Firebase project or app mismatch.");
await mkdir(new URL("../work/", import.meta.url), { recursive: true });
await writeFile(
  new URL("../work/public-client.json", import.meta.url),
  JSON.stringify({
    projectId: project,
    appId,
    apiKey: config.apiKey,
    authDomain: config.authDomain,
  }) + "\n",
  { mode: 0o600 },
);
console.log("Saved the public SDK identifiers for", project);
