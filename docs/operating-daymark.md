# Operating public Daymark accounts

This guide is for the person responsible for a public deployment. If you need help with your own plan, see [sign-in and recovery](install.md#sign-in-and-sync) or [report an issue privately](../SECURITY.md).

## Before inviting people

- Protect the Google project owner, the GitHub account and the release computer. Use two-step verification, store account recovery materials separately and review who can publish app code, upload releases or administer Firebase. A compromised app update could expose an unlocked plan. See the [Firebase security checklist](https://firebase.google.com/support/guides/security-checklist) and [GitHub account security guide](https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/about-two-factor-authentication).
- Check the OAuth audience and support address. Use the [public product page](https://daymark-planner-2027.firebaseapp.com/about.html) and [privacy notice](https://daymark-planner-2027.firebaseapp.com/privacy.html) for the official deployment. A fork must provide its own links, operator identity and support route. Google can keep changes in draft until branding is verified and published. Check the actual consent screen from a separate, operator-controlled account. See [Google’s user data policy](https://developers.google.com/terms/api-services-user-data-policy) and [brand verification guide](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification).
- Check Google requests only identity information. Daymark doesn't need inbox, contacts, Drive or Calendar permissions for login. Check that a second browser with the same Gmail and recovery key receives a test task, an unrelated account sees an empty plan, sign-out forgets the key and deleting the test account closes its other connected device.
- Have an independent reviewer check the implementation and obtain qualified privacy advice for the intended audience, countries and use of school information. This repository and its tests cannot establish legal compliance. Reassess the notice before introducing new data uses or providers.

## Verify a release

Use the locked dependencies and run the [local tests](../accounts/README.md#local-testing) first. From `accounts/`, run the two commands below with the signed-in Firebase CLI. The official deployment uses `us-central1` in Iowa. For a fork, substitute your own project and location.

```sh
npm run test:cloud-rules -- daymark-planner-2027
npm run verify:cloud -- daymark-planner-2027 us-central1
```

The first command asks Google to simulate requests against the local rule source. The second compares that source with the active rules and checks the expected project settings. Neither command reads planner documents. Review any differences before publishing. Keep Firestore access locked down during troubleshooting. The [build guide](../distribution/README.md#account-enabled-builds) separates browser, desktop and account bundles. Check the Windows artifacts against the release hashes and retain a known good build.

## Watch usage and reliability

Check Authentication, Firestore and Hosting usage in the Firebase console. The free Firestore database has a shared daily allowance of 50,000 document reads and 20,000 writes, plus storage and transfer limits. Daymark reads a full encrypted snapshot and sends changes to connected listeners. A busy account with several open devices can use more resources than its task count suggests. Review [Firestore quotas](https://firebase.google.com/docs/firestore/quotas) and the [Spark plan](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) before growing the service.

If users see a limit or connectivity warning, ask them to keep unsynced windows open. They can export a private encrypted backup in Settings. Clearing site data can erase local entries, drafts and remembered keys. Check service health and quotas before changing anything. Billing, App Check and any new data processor need a separate deployment decision. API keys in the web SDK identify a project. The account boundary depends on authentication and server-enforced rules. [Firebase explains API key restrictions](https://firebase.google.com/docs/projects/api-keys).

## Handle a report

1. Use [private vulnerability reporting](https://github.com/kdgralpine/daymark-2027/security/advisories/new). Ask for the version, device, approximate time and steps using invented entries. Never request a recovery key, backup file, calendar URL, Google code or unredacted screenshot.
2. Determine whether the issue affects the local device, hosted code, Google identity, Firestore rules or release files. Record the time, observed impact, affected version and actions taken. Keep evidence private and minimize personal information.
3. If a release or service is exposing data, contain access to the affected component. Preserve evidence and restore reviewed code and restrictive rules. Revoke any compromised administrator access. Avoid deleting user documents as a troubleshooting step. Seek incident-response and legal help promptly to determine whom to notify and when.
4. Reproduce the fix with synthetic data, rerun the checks and verify the live release. Communicate the impact and actions users can take. Document the cause and a regression test.

For a lost key, direct the user to the [recovery instructions](install.md#sign-in-and-sync). For a compromised Gmail account, secure Google first. A user who still has their current key can replace it from **Account**. Changing a key cannot recall previous downloads or terminate Google sessions. Account removal deletes the active synced plan and requests removal of the Firebase login. Third-party retention follows [Firebase’s published schedules](https://firebase.google.com/support/privacy).
