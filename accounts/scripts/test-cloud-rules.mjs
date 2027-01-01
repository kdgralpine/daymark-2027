import { readFile } from "node:fs/promises";
import { signedInCli } from "./firebase-cli.mjs";

// This invokes the hosted Rules simulator with invented request contexts.
// No Firebase users or documents are read, created or modified.
const project = process.argv[2];
if (!project) throw Error("Supply the Firebase project ID");
const source = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
const synthetic = (
  uid = "sample-a",
  email_verified = true,
  sign_in_provider = "google.com",
  email = "sample-daymark-integration-test@gmail.com",
) => ({
  uid,
  token: {
    email,
    email_verified,
    auth_time: Math.floor(Date.now() / 1000),
    firebase: { sign_in_provider },
  },
});
function simulated(expectation, auth, method = "get", doc = "plans/sample-a") {
  return {
    expectation,
    request: { path: "/databases/(default)/documents/" + doc, method, ...(auth ? { auth } : {}) },
    resource: { data: { version: 1 } },
  };
}
const testCases = [
  simulated("ALLOW", synthetic()),
  simulated("DENY", null),
  simulated("DENY", synthetic("sample-b")),
  simulated("DENY", synthetic("sample-a", false)),
  simulated("DENY", synthetic("sample-a", true, "password")),
  simulated("DENY", synthetic("sample-a", true, "google.com", "school@example.invalid")),
  simulated("DENY", synthetic(), "list", "plans"),
  simulated("DENY", synthetic(), "get", "plans/sample-a/privateNotes/child"),
  simulated("DENY", synthetic(), "get", "unrelated/sample-a"),
];
try {
  const cli = await signedInCli(project);
  const result = await cli.testRules(source, testCases);
  if (
    result.issues?.length ||
    result.testResults?.length !== testCases.length ||
    result.testResults.some((r) => r.state !== "SUCCESS")
  )
    throw Error("Review");
  console.log(
    "PASS",
    testCases.length,
    "hosted simulations of owner access, provider checks and isolation",
  );
} catch {
  console.error(
    "Could not verify every hosted rules test. Check configuration and test locally before deploying.",
  );
  process.exitCode = 1;
}
