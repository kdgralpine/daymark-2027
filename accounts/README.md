# Daymark accounts

[Open Daymark](https://daymark-planner-2027.firebaseapp.com/) · [Privacy](https://daymark-planner-2027.firebaseapp.com/privacy.html) · [Instructions for users](../docs/install.md#sign-in-and-sync)

This is the optional account service for the public Daymark planner. A build made with the normal `distribution` commands remains local-only. A test build is never a production login provider.

[Desktop preview](../docs/account-preview.png) · [Phone preview](../docs/account-phone.png)

## How it works

- A person signs in with Google and a verified personal `@gmail.com` address. Daymark requests identity information only. The Firebase identity and the private planner are separate. A new user saves a recovery key and confirms the last six characters before creating their planner.
- Google authentication can create a Firebase identity before the app learns the email domain. An ineligible Google identity cannot access a planner. The UI tries to remove a newly created ineligible identity. Administrative controls that prevent every non-Gmail **identity** from being minted would require additional infrastructure.
- Each browser session starts signed out. By default, the key exists only in memory. An explicit “Remember my key” choice stores a non-exportable Web Crypto key in IndexedDB. Signing out removes that key on the current installation. A restored login still requires the same Google account.
- A local guest plan and the account plan never merge automatically. To move entries, choose **Encrypt backup** in Settings and save the separate backup key, sign into the intended account, then use **Settings → Backup & restore → Restore a file**. Check the preview before importing. Files exported without encryption contain readable personal data. Remove any unwanted copies when finished.
- The optional Windows live feeds and Wallpaper Engine read the local Windows plan. Private accounts can import calendar files. Imported entries sync. Feed credentials stay out of the cloud document. Apple Watch uses Apple Calendar reminders or a schedule export.
- To replace an exposed key, first secure the Google account and let all trusted devices finish syncing. Open **Account → Replace recovery key**. Verify with Google and save the new key separately. Enter its last six characters and your current key before confirming. Keep both keys until you reopen the plan with the new one. The change applies to the synced planner. Unsynced edits on other devices do not transfer. Old exports, offline copies and previously viewed information cannot be recalled.
- Account deletion requires typing DELETE and verifying the same Google user again. When a browser blocks pop-ups, choose **Verify with Google in this tab**. After returning, check the Gmail address and type DELETE again. The redirect itself never deletes a planner. If you lose the key, you can still delete the inaccessible planner from the unlock screen. The app deletes the Firestore document before removing the Firebase identity. An interrupted second step can be retried. A deletion closes other connected account views when they receive the change. Offline devices, guest plans, downloads and independent exports require separate cleanup.

## Storage and limitations

The JavaScript SDK uses in-memory auth state, except for temporary session persistence during a same-tab redirect. For a deletion or key replacement challenge, the browser also keeps the type of action, expected account ID, planner generation and start time in session storage for the return trip. The app checks the operation, user, generation and time, then clears the request. Firestore uses its memory cache. The service worker caches only static application files. The client uses a 256-bit random recovery key and Web Crypto AES-GCM. Each compressed snapshot uses a fresh random 96-bit nonce. Additional authenticated data binds the format version, Firebase UID, vault ID, revision and purpose. Users must keep a recovery key. The server holds no recovery secret.

The Firestore database contains one `plans/{uid}` document per active planner. It holds a version, a random generation ID, revision, nonce, ciphertext and server timestamp. After a key change it also holds the time of the most recent change. A fresh authentication time is required for creation, key replacement or deletion. Rules check the authenticated UID, sign-in provider, verified Gmail claim, allowed fields, value sizes and revision progression. All queries, lists, subcollections and unspecified paths are denied. Firestore rules cannot tell whether arbitrary bytes supplied by a customized client were encrypted. The official client performs and checks the encryption. The project administrator and Google can see identity and synchronization metadata.

During replacement the official app verifies the current key, reads the latest generation in a transaction, authenticates its contents and encrypts them with a new random key and generation ID. The server requires a new generation ID and the server timestamp together. Other writes must preserve both. Sign-ins from before the replacement second lose database access. Firebase authentication times are only precise to the second. Connected clients close when the generation changes or access is refused. Other credentials and offline copies on a lost device can still exist. This feature does not revoke Google sessions. Secure the underlying Google account separately.

The document has a 900 KiB ciphertext limit and a 12 MiB decompressed size limit. The app reads and writes full snapshots. It merges simultaneous field and check-in edits, makes separate copies for conflicting text when possible, and refuses to silently recreate a deleted planner. Keep an independent backup of important plans. Large files and exhausted project quotas can interrupt sync.

Account reopening requires a connection. While an account is already open, the client can keep encrypted pending edits locally and replay them after explicit confirmation when the same user unlocks again. Wait for **Synced** before closing a window. If browser storage is unavailable, closing it early can lose unsynced edits.

Device compromise, malicious browser extensions, credential theft, a compromised future app update, or code running in the app origin can expose an unlocked plan. Account security depends on Google and on securing the Firebase project, GitHub account and release process. These controls cannot prevent every incident.

## Local testing

Use Node 24, npm, Chrome and a JRE supported by the pinned Firebase CLI. The emulator suite was tested with Java 25. From the repository root run the following.

```sh
cd daymark
npm ci
npm run typecheck
npm test
cd ../distribution
npm ci
npm test
cd ../accounts
npm ci
npm test
npm run test:emulators
cd ../distribution
npm run test:accounts
```

The emulator command uses the demo project `demo-daymark-sync` with loopback-only Auth and Firestore. Its rule tests reset the **emulated** database. The synthetic account helper works only on the test origin and is absent from release builds. The browser tests use disposable profiles. On Windows they also build a separate Electron client in `distribution/work/emulator-only` and check bidirectional account sync, separation from the guest planner and account deletion across the two clients. The test for a production-style build uses placeholder project IDs, intercepts all web requests and writes only to `distribution/work/account-check`. It exercises the native bridge when run on Windows. The emulator test restarts the desktop app with the same temporary profile, checks that the remembered key requires a new Google sign-in, then signs out and checks the key is gone after a second restart.

The public account site uses a dedicated Firebase Hosting origin. GitHub Pages opens that site without sending any entries or keys. Starting with version 1.1.1 the official Windows release uses Google in the system browser, then opens the encrypted planner inside the desktop app. Browser-only access remains available. The Windows app runs in the tray when the window closes. Sign out before sharing a computer.

The default Chrome run includes automated accessibility checks for the sign-in, key setup, unlock and deletion screens. For optional WebKit and Firefox runs, install those engines from `accounts/` with `node ../daymark/node_modules/playwright-core/cli.js install webkit firefox`. Set the `DAYMARK_BROWSER` environment variable to `webkit` or `firefox` and rerun `npm run test:emulators`, once for each engine. WebKit uses phone and tablet device profiles. These synthetic checks cannot validate real Google consent, installed iOS web apps, native Apple devices or production networking.

## Setting up an independent deployment

1. Create a dedicated [Firebase project](https://firebase.google.com/docs/projects/use-firebase-with-existing-cloud-project) you control. The account app needs Firebase Authentication, Firestore and Hosting. No billing account, Analytics, Cloud Functions or third-party analytics are needed. Review [Spark usage limits](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans). Install the locked dependencies and sign into the Firebase CLI in `accounts/`.
2. Register a web app and enable only the Google provider in Firebase Authentication. Choose a public support address you control. Disable unwanted sign-in methods, enable improved email privacy and remove unneeded authorized domains. Production does not need localhost, GitHub Pages or a wildcard. Use your isolated `PROJECT_ID.firebaseapp.com` site and Google's registered `/__/auth/handler` redirect. Review Google's [Google sign-in setup](https://firebase.google.com/docs/auth/web/google-signin) and [redirect guidance](https://firebase.google.com/docs/auth/web/redirect-best-practices).
3. Choose the permanent Firestore location with the operator. Use a Standard Native database named `(default)` with locked production rules and database deletion protection enabled. Never open it in test mode. Deploy the checked-in rules and index exclusions before enabling the public client.
4. Update the operator, support contacts, storage location and date in `privacy.html`, the GitHub URLs in `about.html` and the app name for your deployment. Review actual retention, processing locations, intended age group, applicable laws and [Google’s user data policy](https://developers.google.com/terms/api-services-user-data-policy). Publish a reachable privacy URL and link it from the Google OAuth branding settings. Review OAuth publication status and verification requirements before inviting users.
5. Run the following commands from `accounts/`, substituting your public project and web application IDs. The configuration command reads the signed-in CLI session and retains only the four public SDK fields. Never use a service account file or OAuth client secret with a client build.

```sh
npm run test:cloud-rules -- PROJECT_ID
npx firebase deploy --only firestore:rules,firestore:indexes --project PROJECT_ID
npm run verify:cloud -- PROJECT_ID EXPECTED_FIRESTORE_LOCATION
npm run config -- PROJECT_ID WEB_APP_ID
npm run build
npx firebase deploy --only hosting --project PROJECT_ID
```

The `test:cloud-rules` command runs the source rules in the hosted rules simulator with synthetic claims. It checks a valid owner, missing authentication, another UID, wrong provider, unverified email, unsupported domain, list requests, child documents and unrelated paths. It never reads real user documents.

The `verify:cloud` command is a read-only review of a dedicated project through the signed-in Firebase CLI. Replace `EXPECTED_FIRESTORE_LOCATION` with the location you chose in step 3. It checks the linked billing account, Analytics, default database, deletion protection, active Firestore rules, improved email privacy, built-in login methods, standard providers and allowed sign-in domains against the setup above. It reads configuration only. A review item or an incomplete API response returns a nonzero status. Resolve any differences and confirm settings directly in the console. The command does not review project administrator permissions, OAuth approval, API key restrictions or privacy obligations.

6. Verify production Google login, claims, database isolation using operator-controlled test accounts, fresh recovery on a second device, sign-out and deletion. Confirm redirects, CSP and service worker scope. Check the [API key restrictions](https://firebase.google.com/docs/projects/api-keys) and monitor the project's quotas and authorized administrators. [App Check](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider) is an optional further control that needs its own onboarding, privacy review and testing. This repository does not enable it by default.
7. From `distribution/`, `npm run release:accounts` builds all three targets. Without a native desktop client ID, Windows opens the isolated account app in the system browser. For integrated Windows sign-in, register a separate Google OAuth Desktop client under the same project, allow its audience in Firebase if required, and set `DAYMARK_DESKTOP_CLIENT_ID` to that public ID before building. Verify the complete flow on the packaged app before distributing. The desktop flow uses the system browser, a temporary loopback authorization-code callback and PKCE. It does not bundle a client secret or add localhost to Firebase's production authorized domains. If the provider requires a secret, use the browser path and keep secrets out of the installer.
8. Publish only the static GitHub Pages target to Pages. Use the packaging commands in [the build guide](../distribution/README.md) for Windows. Account-enabled builds must use the output of `release:accounts` and then run electron-builder directly. The ordinary `npm run windows` command intentionally produces the local edition.

The [Firebase privacy documentation](https://firebase.google.com/support/privacy) covers provider processing and retention. Maintain a reachable private reporting channel, limit project access, monitor quota and abuse reports, and review incident-response and privacy obligations with qualified professionals before broad deployment.
