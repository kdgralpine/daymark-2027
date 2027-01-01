import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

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
const cli = fileURLToPath(
  new URL("../node_modules/firebase-tools/lib/bin/firebase.js", import.meta.url),
);
const call = spawnSync(
  process.execPath,
  [cli, "apps:sdkconfig", "WEB", appId, "--project", project, "--json", "--non-interactive"],
  {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    encoding: "utf8",
    windowsHide: true,
    timeout: 45000,
    env: { ...process.env, FIREBASE_CLI_DISABLE_USAGE: "true", CI: "true" },
  },
);
if (call.status !== 0) throw Error("Firebase could not load the public client configuration.");
let config;
try {
  config = JSON.parse(call.stdout).result.sdkConfig;
} catch {
  throw Error("Firebase returned an unexpected response.");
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
