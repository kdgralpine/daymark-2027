# Release builds

For an already-built copy, use [GitHub Releases](https://github.com/kdgralpine/daymark-2027/releases/latest) or the [installable web app](https://daymark-planner-2027.firebaseapp.com/).

This folder packages the same React planner for GitHub Pages and Windows. Use Node 24 and npm. Start at the repository root.

```sh
cd daymark
npm ci
cd ../distribution
npm ci
npm test
npm run build
```

The two installation steps use separate lockfiles. The distribution build bundles the shared planner sources from `../daymark` and a fixed list of wallpaper assets from `../desktop`. The hosted site's settings and build products are excluded.

## Account-enabled builds

See the [separate Firebase setup and tests](../accounts/README.md). Ordinary builds have no account credentials or sign-in dependencies. Install the locked dependencies in `../accounts` and run `npm run test:accounts` here to check the isolated release targets with placeholder configuration.

For a configured build, first follow the [project setup and verification steps](../accounts/README.md#setting-up-an-independent-deployment). From this directory on Windows, use the commands below. With no `DAYMARK_DESKTOP_CLIENT_ID` set, both the Windows local planner and GitHub Pages open the dedicated account site in a browser. The hosted web app lives in `../accounts/public`. Keep that output separate from `work/pages`.

```sh
npm run release:accounts
npm run test:pages
npm run test:windows
npx --no-install electron-builder --config electron-builder.yml --win nsis zip --x64 --publish never
npm run checksums
```

Build into clean output directories. Running `npm run build` or `npm run windows` again replaces the configured desktop application with a local-only build. Only supply a public OAuth desktop client ID after checking the no-secret flow with the account operator.

## Web app

Run `npm run pages` to generate `work/pages/`. The manifest, service worker and assets use relative paths that work within the repository's GitHub Pages prefix. The service worker caches the public app shell and keeps its cache names separate from other projects. It does not cache calendar feeds or exports.

From this directory, run `node tests/pages.mjs --layouts` with Chrome installed. The test starts a temporary loopback server, verifies installability, local persistence, backup, offline use and device layouts, and stops the server. Use `node tests/pages.mjs --public` to check the published site using sample data in disposable browser profiles.

For a fork, change the URLs in [platform.ts](../daymark/lib/platform.ts) before publishing and review the test origin. Publish only the contents of `work/pages/`, including `.nojekyll`, to the root of your Pages branch. Keep the [Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) separate from the source tree.

## Windows x64

Run `npm start` after the build to try the desktop app. Run `npm run windows` on Windows to make the assisted per-user NSIS installer and the zipped Windows application. The build command never publishes files. Results go in the ignored `dist/` folder.

- `Daymark-2027-Setup-x64.exe` is the installer.
- `Daymark-2027-Windows-x64.zip` includes the executable and runtime in a folder users can extract.
- `npm run checksums` hashes those two artifacts into `SHA256SUMS.txt`. Publish all three files together. Keep the names stable for direct GitHub download links.
- `npm run test:windows` exercises the app in a fresh profile, including local storage, the real wallpaper page and disconnect behaviour. A local installation of Chrome is required.
- `node tests/packaged.mjs unpacked` checks the packaged executable in `dist/win-unpacked`. To test an installer copy and a ZIP copy, use clean QA directories at `work/qa/installed` and `work/qa/extracted`, then run `node tests/packaged.mjs installed extracted`. These tests use separate app profiles and stop only the processes they launch. To require the integrated login screen during packaging tests, set `DAYMARK_EXPECT_NATIVE` to `1` and `DAYMARK_EXPECTED_HOME` to the account site URL including the trailing slash. These tests never enter credentials or open a real account.

The Windows app has a sandboxed renderer and a local SQLite database. Only the bundled interface uses the app protocol. The shared sync and calendar routes run locally through adapters in [windows](windows/). Calendar providers receive requests only when a user configures a feed. A separate loopback connection for the optional wallpaper starts on explicit opt-in. Only the runtime copy receives its short-lived credentials.

Never upload the working profile, runtime wallpaper folder, local database, credential files, test output or developer tools to a release. Include the applicable third-party notices. Record the exact source commit and test both downloads before marking a release current.
