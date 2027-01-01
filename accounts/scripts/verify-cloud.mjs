import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { checkTarget, checkCloud } from "./cloud-checks.mjs";

const [project, location] = process.argv.slice(2);
if (!checkTarget(project, location)) {
  console.error("Usage: npm run verify:cloud -- PROJECT_ID EXPECTED_FIRESTORE_LOCATION");
  process.exit(2);
}
const expectedRules = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
const hosts = {
  billing: "cloudbilling.googleapis.com/v1",
  firebase: "firebase.googleapis.com/v1beta1",
  identity: "identitytoolkit.googleapis.com/admin/v2",
  firestore: "firestore.googleapis.com/v1",
  rules: "firebaserules.googleapis.com/v1",
};
let stage = "Firebase CLI login";
try {
  // Reuse the signed-in, pinned CLI. Do not read credentials in this script,
  // write response bodies to debug logs or print Google API error payloads.
  const require = createRequire(import.meta.url);
  const auth = require("../node_modules/firebase-tools/lib/auth.js");
  const { requireAuth } = require("../node_modules/firebase-tools/lib/requireAuth.js");
  const { Client } = require("../node_modules/firebase-tools/lib/apiv2.js");
  const options = { project, nonInteractive: true };
  auth.setActiveAccount(options, auth.selectAccount(undefined, process.cwd()));
  await requireAuth(options);
  const issues = await checkCloud({
    project,
    location,
    expectedRules,
    async get(service, path, fields) {
      if (!Object.hasOwn(hosts, service)) throw Error("Unknown service");
      stage = service;
      const client = new Client({ urlPrefix: "https://" + hosts[service] });
      const response = await client.get(path, {
        queryParams: { fields },
        timeout: 20000,
        skipLog: { body: true, resBody: true, queryParams: true },
      });
      if (response.status !== 200)
        throw Object.assign(Error("Check failed"), { status: response.status });
      return response.body;
    },
    report: (label, ok) => console.log(ok ? "PASS" : "REVIEW", label),
  });
  if (issues.length) process.exitCode = 1;
} catch (error) {
  const status = Number.isInteger(error.status) ? " (HTTP " + error.status + ")" : "";
  console.error(
    "Could not finish the " + stage + " check" + status + ". No configuration was changed.",
  );
  process.exitCode = 1;
}
