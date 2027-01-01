import { signedInCli } from "./firebase-cli.mjs";
import { readFile } from "node:fs/promises";
import { checkTarget, checkCloud } from "./cloud-checks.mjs";

const [project, location] = process.argv.slice(2);
if (!checkTarget(project, location)) {
  console.error("Usage: npm run verify:cloud -- PROJECT_ID EXPECTED_FIRESTORE_LOCATION");
  process.exit(2);
}
const expectedRules = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
let stage = "Firebase CLI login";
try {
  const cli = await signedInCli(project);
  const issues = await checkCloud({
    project,
    location,
    expectedRules,
    async get(service, path, fields) {
      stage = service;
      return cli.get(service, path, fields);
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
