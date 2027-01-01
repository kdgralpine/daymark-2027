import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCloud, checkTarget } from "../scripts/cloud-checks.mjs";

const project = "sample-daymark";
const prefix = "projects/" + project;
const location = "us-central1";
const expectedRules = "sample rules\n";
const ref = prefix + "/rulesets/abc-123";
const config = "identity/config";
const idps = "identity/defaultSupportedIdpConfigs";
const billing = "billing/billingInfo";
const analytics = "firebase/analyticsDetails";
const rules = "rules/releases/cloud.firestore";
const contents = "rules/rulesets/abc-123";
const database = "firestore/databases/(default)";
const valid = {
  [billing]: { projectId: project, billingEnabled: false },
  firebase: { projectId: project, state: "ACTIVE" },
  [analytics]: 404,
  [database]: {
    name: prefix + "/databases/(default)",
    type: "FIRESTORE_NATIVE",
    databaseEdition: "STANDARD",
    freeTier: true,
    deleteProtectionState: "DELETE_PROTECTION_ENABLED",
    locationId: location,
  },
  [rules]: { name: prefix + "/releases/cloud.firestore", rulesetName: ref },
  [contents]: { source: { files: [{ name: "firestore.rules", content: "sample rules\r\n" }] } },
  [config]: {
    subtype: "FIREBASE_AUTH",
    emailPrivacyConfig: { enableImprovedEmailPrivacy: true },
    signIn: { email: {}, anonymous: {}, phoneNumber: {} },
    authorizedDomains: [project + ".firebaseapp.com"],
  },
  [idps]: {
    defaultSupportedIdpConfigs: [
      { name: prefix + "/defaultSupportedIdpConfigs/google.com", enabled: true },
    ],
  },
};
async function check(overrides = {}) {
  const fixtures = { ...valid, ...overrides };
  const result = [];
  const issues = await checkCloud({
    project,
    location,
    expectedRules,
    async get(service, path, fields) {
      assert.ok(path === prefix || path.startsWith(prefix + "/"));
      const key = service + path.slice(prefix.length);
      assert.ok(Object.hasOwn(fixtures, key), "Only allowlisted settings endpoints can be read");
      assert.ok(fields);
      assert.doesNotMatch(fields, /secret|hash|credential|password|testPhoneNumbers|\*/i);
      if (typeof fixtures[key] === "number")
        throw Object.assign(Error("Provider error"), { status: fixtures[key] });
      return fixtures[key];
    },
    report: (label, ok) => result.push({ label, ok }),
  });
  assert.deepEqual(
    issues,
    result.filter((row) => !row.ok).map((row) => row.label),
  );
  return result.filter((row) => !row.ok);
}
test("Read-only review accepts a matching free project and tolerates CRLF line endings", async () => {
  assert.deepEqual(await check(), []);
  for (const project of [
    "demo-daymark",
    "path/to/id",
    "https://cloud.example",
    "x",
    "../",
    "example?secret",
  ])
    assert.equal(checkTarget(project, location), false);
  assert.equal(checkTarget(project, ""), false);
});
test("Configuration drift or an ambiguous response is reported", async () => {
  for (const [key, change] of [
    [billing, { billingEnabled: true }],
    [billing, { billingAccountName: "linked" }],
    ["firebase", { state: "DELETED" }],
    [analytics, {}],
    [database, { locationId: "europe-west1" }],
    [database, { freeTier: false }],
    [database, { deleteProtectionState: "DELETE_PROTECTION_DISABLED" }],
    [database, { deleteProtectionState: undefined }],
    [database, { databaseEdition: "ENTERPRISE" }],
    [contents, { source: { files: [{ content: "different" }] } }],
    [config, { signIn: { email: { enabled: true } } }],
    [config, { signIn: { anonymous: { enabled: true } } }],
    [config, { signIn: { phoneNumber: { enabled: true } } }],
    [config, { multiTenant: { allowTenants: true } }],
    [config, { subtype: "IDENTITY_PLATFORM" }],
    [config, { emailPrivacyConfig: { enableImprovedEmailPrivacy: false } }],
    [config, { emailPrivacyConfig: undefined }],
    [config, { authorizedDomains: ["localhost", project + ".firebaseapp.com"] }],
    [idps, { defaultSupportedIdpConfigs: [] }],
    [idps, { nextPageToken: "more" }],
    [
      idps,
      {
        defaultSupportedIdpConfigs: [
          ...valid[idps].defaultSupportedIdpConfigs,
          { name: "another", enabled: true },
        ],
      },
    ],
  ])
    assert.equal((await check({ [key]: { ...valid[key], ...change } })).length, 1, key);
});
test("Unknown project paths and inaccessible Analytics metadata cannot pass", async () => {
  const wrong = ref.replace(project, "another-project");
  await assert.rejects(
    check({ [rules]: { ...valid[rules], rulesetName: wrong } }),
    /Unexpected Firestore release/,
  );
  await assert.rejects(check({ [analytics]: 403 }), /Provider error/);
});
