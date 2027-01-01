import { createRequire } from "node:module";

// Use the CLI's own authentication and transport without spawning a second
// CLI process or copying operator credentials into the app or build output.
const hosts = {
  billing: "cloudbilling.googleapis.com/v1",
  firebase: "firebase.googleapis.com/v1beta1",
  identity: "identitytoolkit.googleapis.com/admin/v2",
  firestore: "firestore.googleapis.com/v1",
  rules: "firebaserules.googleapis.com/v1",
};
const require = createRequire(import.meta.url);

export async function signedInCli(project) {
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) || project.startsWith("demo-"))
    throw Error("Choose the Firebase project ID.");
  const auth = require("../node_modules/firebase-tools/lib/auth.js");
  const { requireAuth } = require("../node_modules/firebase-tools/lib/requireAuth.js");
  const { Client } = require("../node_modules/firebase-tools/lib/apiv2.js");
  const options = { project, nonInteractive: true };
  auth.setActiveAccount(options, auth.selectAccount(undefined, process.cwd()));
  await requireAuth(options);
  function client(service) {
    if (!Object.hasOwn(hosts, service)) throw Error("Unknown service");
    return new Client({ urlPrefix: "https://" + hosts[service] });
  }
  const settings = { timeout: 20000, skipLog: { body: true, resBody: true, queryParams: true } };
  return {
    async get(service, path, fields) {
      if (path !== "projects/" + project && !path.startsWith("projects/" + project + "/"))
        throw Error("Unexpected project");
      const response = await client(service).get(path, { ...settings, queryParams: { fields } });
      if (response.status !== 200)
        throw Object.assign(Error("Check failed"), { status: response.status });
      return response.body;
    },
    async testRules(source, testCases) {
      const response = await client("rules").post(
        "projects/" + project + ":test",
        {
          source: { files: [{ name: "firestore.rules", content: source }] },
          testSuite: { testCases },
        },
        { ...settings },
      );
      if (response.status !== 200) throw Error("Rules check failed");
      return response.body;
    },
  };
}
