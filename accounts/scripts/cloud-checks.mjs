// Read-only configuration review. Never query a user, planner or sign-in record.
// Keep Google response fields narrow, including when using owner credentials.
const normalize = (s) => String(s).replaceAll("\r\n", "\n").trimEnd();
export function checkTarget(project, location) {
  return (
    typeof project === "string" &&
    /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) &&
    !project.startsWith("demo-") &&
    typeof location === "string" &&
    /^[a-z][a-z0-9-]{1,32}$/.test(location)
  );
}

export async function checkCloud({ project, location, expectedRules, get, report }) {
  if (!checkTarget(project, location) || !expectedRules?.trim())
    throw Error("Invalid target or rules");
  const problems = [];
  function verify(label, passed) {
    if (!passed) problems.push(label);
    report(label, !!passed);
  }
  const prefix = "projects/" + project;
  const authDomain = project + ".firebaseapp.com";
  const billing = await get(
    "billing",
    prefix + "/billingInfo",
    "projectId,billingEnabled,billingAccountName",
  );
  verify(
    "Billing is off and no billing account is linked",
    billing.projectId === project &&
      billing.billingEnabled !== true &&
      !billing.billingAccountName,
  );
  const app = await get("firebase", prefix, "projectId,state");
  verify(
    "The chosen Firebase project is active",
    app.projectId === project && app.state === "ACTIVE",
  );
  let noAnalytics = false;
  try {
    await get("firebase", prefix + "/analyticsDetails", "analyticsProperty(id)");
  } catch (error) {
    if (error.status !== 404) throw error;
    noAnalytics = true;
  }
  verify("Google Analytics is unlinked", noAnalytics);
  const db = await get(
    "firestore",
    prefix + "/databases/(default)",
    "name,locationId,type,databaseEdition,freeTier,deleteProtectionState",
  );
  verify(
    "Default database is Standard Native in the intended location and eligible for the free tier",
    db.name === prefix + "/databases/(default)" &&
      db.locationId === location &&
      db.type === "FIRESTORE_NATIVE" &&
      db.databaseEdition === "STANDARD" &&
      db.freeTier === true,
  );
  verify(
    "Firestore database deletion protection is enabled",
    db.deleteProtectionState === "DELETE_PROTECTION_ENABLED",
  );
  const release = await get("rules", prefix + "/releases/cloud.firestore", "name,rulesetName");
  const ruleset = release.rulesetName;
  const valid =
    release.name === prefix + "/releases/cloud.firestore" &&
    typeof ruleset === "string" &&
    ruleset.startsWith(prefix + "/rulesets/") &&
    /^[a-zA-Z0-9_-]+$/.test(ruleset.slice((prefix + "/rulesets/").length));
  if (!valid) throw Error("Unexpected Firestore release");
  const { source } = await get("rules", ruleset, "source(files(name,content))");
  verify(
    "Active default Firestore rules match the source tested here",
    source?.files?.length === 1 &&
      normalize(source.files[0].content) === normalize(expectedRules),
  );
  const config = await get(
    "identity",
    prefix + "/config",
    "name,authorizedDomains,signIn(email(enabled),anonymous(enabled),phoneNumber(enabled),allowDuplicateEmails),multiTenant(allowTenants),emailPrivacyConfig(enableImprovedEmailPrivacy),subtype",
  );
  verify(
    "Single-tenant Firebase Authentication with email, anonymous and phone login disabled",
    !!config.signIn &&
      config.subtype === "FIREBASE_AUTH" &&
      !config.signIn.email?.enabled &&
      !config.signIn.phoneNumber?.enabled &&
      !config.signIn.anonymous?.enabled &&
      !config.signIn.allowDuplicateEmails &&
      !config.multiTenant?.allowTenants,
  );
  verify(
    "Firebase improved email privacy is enabled",
    config.emailPrivacyConfig?.enableImprovedEmailPrivacy === true,
  );
  verify(
    "Only the dedicated Firebase sign-in domain is authorized",
    config.authorizedDomains?.length === 1 && config.authorizedDomains[0] === authDomain,
  );
  const providers = await get(
    "identity",
    prefix + "/defaultSupportedIdpConfigs",
    "defaultSupportedIdpConfigs(name,enabled),nextPageToken",
  );
  const enabled = providers.defaultSupportedIdpConfigs?.filter((p) => p.enabled === true);
  verify(
    "Google is the only enabled standard identity provider",
    !providers.nextPageToken &&
      enabled?.length === 1 &&
      enabled[0].name?.endsWith("/defaultSupportedIdpConfigs/google.com"),
  );
  return problems;
}
