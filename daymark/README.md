# Daymark · 2027

**[Get the Windows app](https://github.com/kdgralpine/daymark-2027/releases/latest) · [Open the web app](https://daymark-planner-2027.firebaseapp.com/) · [Installation guide](../docs/install.md)**

Choose **Sign in with Google** for [encrypted sync](../docs/install.md#sign-in-and-sync) with a verified Gmail address and your recovery key. For a local plan, choose **Use this device only** or return to your original [GitHub Pages planner](https://kdgralpine.github.io/daymark-2027/). Signing in opens a separate plan. To move local entries, [import an encrypted backup](../docs/install.md#move-a-local-planner-into-an-account).

The public account app syncs imported calendar entries. Live subscriptions and the interactive wallpaper use the local Windows planner. This guide also describes a separate self-hosted deployment with its own authentication and MCP tools.

A private planner for phone, tablet and desktop with a Calendar handoff for Apple Watch. For a browser-only preview, follow the [quick start](../README.md#run-locally). With a private hosted deployment, open your own site on each device with the same account. The planner uses a single home time zone across devices. Review it in **Settings** before importing anything.

## Start here

- In a local planner, try the sample day, then select **Sample plan** and **Clear samples**. Tasks, shifts and notes you add yourself stay. Saved edits convert an example into your own item.
- Tap **Add new** or press N. Try “Study tomorrow at 4pm for 45m #School !high” and select the interpretation below the title. You can change any field before saving.
- Choose **Plan my day** to fit untimed tasks around your existing schedule. Review the times before applying. The planner considers hidden calendars and overnight shifts. All-day items do not reserve time.
- Use **Calendar** for day, week, month or year. Drag an entry to move it on desktop, or open it and edit the date on any device. Select **Only this date** for exceptions to recurring items.
- Tap the sun or moon on the landscape to change themes. Settings also follows the device appearance.
- Press Ctrl+K or Command+K to search, T for today or ? for shortcuts. The left and right keys step through days.
- Choose **Settings → Backup & restore → Encrypt backup**. Save the backup key separately from the file. An unencrypted export contains readable personal notes and links.

## Connections

The hosted app keeps your records in per-account D1 rows. Open devices check for changes about every 20 seconds and when you return. **Connections → Add a device** provides the private web address and QR code. A local development preview is separate. For an iPhone or iPad, use [Safari’s Add to Home Screen](https://support.apple.com/en-gb/guide/iphone/iphea86e5236/27/ios/27). On Mac use Add to Dock in Safari. Windows users can install the site in Edge or Chrome.

### WhenToWork

1. On a computer, open WhenToWork and follow [Info → Connect or Remove Google Calendar](https://when2work.com/help/emp/eh-google/) to export your published shifts.
2. In Google Calendar on the web, select the dedicated W2W calendar under Settings. Open Integrate calendar and [copy its secret iCal address](https://support.google.com/calendar/answer/37648). Use only the calendar containing your own shifts. Every timed event on it counts as a shift.
3. In **Daymark → Work shifts → Connect**, enter that private calendar address. Keep the URL out of messages, screenshots and shared documents. You can see shift hours by day, conflicts and shifts that run past midnight. The total is wall-clock time including breaks.
4. Set **One-way commute** on the Work shifts screen to keep that time free on each side of a shift in Plan my day. The dashboard shows when to leave. A shift with an enabled reminder gets the earlier of its chosen alert time or its departure time. Choosing No reminder keeps it silent. Travel is excluded from scheduled hours.
5. For a one-time import, use [My Schedule → VCAL](https://when2work.com/help/emp/eh-vcal/), then **Work shifts → Import VCAL**. Weekly or monthly files can use .vcs or .ics. Reimport a changed file to refresh matching event IDs. Files do not have the live feed’s removal detection.

### Canvas and Teams

- In Canvas, open [Calendar → Calendar Feed](https://community.instructure.com/en/instructure/kb/articles/662804-unknown). Use **Connections → Canvas**. An instructure.com feed can refresh automatically. Use a downloaded ICS file for a school-specific domain. Assignments with recognizable identifiers become tasks.
- [Teams meetings appear in Outlook](https://support.microsoft.com/en-us/teams/meetings/schedule-a-meeting-in-microsoft-teams). If your organization permits it, use an existing [Outlook published calendar](https://support.microsoft.com/en-us/outlook/share-your-calendar-in-outlook-on-the-web) in **Connections → Microsoft Teams**. Publishing may reveal calendar details to anyone who has the URL. You can import a file instead.
- Daymark checks the three feeds roughly every 15 minutes while open. With a linked PC, **Keep updating with Daymark Link** also checks that calendar while the tray app runs, even with the browser closed. The option starts checked for new connections on a paired account. Enable it separately in **Manage** on an existing feed. Server-side checks share no URLs or event content with the tray app. Check the Inbox for individual changes. Open the full planner to retry a failed or unusually large update. **Refresh** runs a manual check. The source may publish changes later. Feed updates are read-only, cover December 2026 through January 2028, and appear in **Inbox**. This does not ingest Teams chats, Canvas messages, grades or undated announcements. Completing a task has no effect on a school submission or a work shift.
- The server accepts calendar downloads up to 5 MB and the app imports up to 2,000 2027-window occurrences per calendar. Calendar subscriptions use dedicated provider URL patterns. No school or work password is required. Only supply feeds you have permission to use.

### Reminders and watch

1. Under **Connections → Reminders**, enable and test alerts separately on each device. Set morning and evening check-ins, quiet hours and a sound. The browser must allow notifications. Some mobile browsers require installing the web app. The app can be suspended in the background.
2. For daily reminders even when the planner is closed, open **Connections → Apple Watch & Calendar → Check-ins**. Select one or both times. Download once and [import into a separate iCloud calendar on Mac](https://support.apple.com/guide/calendar/icl1023/mac). These two optional series end on December 31, 2027. They show as free and link back to the planner. Remove the old series before importing a replacement.
3. To receive changeable work, school and meeting times, [subscribe to their original feeds in Apple Calendar](https://support.apple.com/guide/iphone/use-multiple-calendars-iph3d1110d4/ios). If you already show your W2W Google calendar in Apple Calendar, avoid adding a second copy.
4. Turn on Calendar notifications on the iPhone and check [Watch → My Watch → Calendar](https://support.apple.com/guide/watch/apd1b51754cc/watchos). Watch support uses Calendar. Daymark does not include a native watchOS app.
5. **Schedule** exports a snapshot of events and optional tasks, including alarms, notes on those items and meeting links. Later changes need a new export. Untimed tasks are placed at 9 AM. Your phone’s Calendar and Focus settings govern actual delivery.

### Windows desktop

In **Connections → Wallpaper Engine**, check the PC code against Daymark Link in the Windows notification area. Approve the matching request or disconnect the PC here. The wallpaper shows titles only on request, for 30 seconds. Anyone using the unlocked computer can reveal titles and check off tasks or habits. A wallpaper check-in syncs to Daymark only.

See the [desktop guide](../desktop/README.md) for setup. A hosted companion uses Sites service access plus a per-installation key approved by the signed-in planner owner. Cloud credentials belong in the protected Windows profile, never in the wallpaper. Task and habit updates require the current revision. Local API testing needs all migrations below. Disconnecting a PC clears its calendar refresh opt-ins. Windows alerts from Daymark Link use generic messages. Right-click its tray icon to customize them.

### Assistants

A private Sites deployment can expose three authenticated MCP tools. **read_plan** reads up to 14 dates, including the end of overnight shifts and free time during your planning hours after allowing for travel. **add_to_plan** accepts an idempotency key. **set_task_done** checks the task revision before updating. The tools omit samples, notes, locations, feed URLs and meeting links. Titles and calendar names can contain private information. Review permissions before connecting.

Look for Daymark in personal plugins. Where available, enable it in [Dot’s Customize → Plugins](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot). Try “Use Daymark to find a free 45 minutes tomorrow afternoon. Ask before adding the block.” For [Meta Muse](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/), use **Connections → Meta Muse → Preview** and edit the brief before copying or sharing. This is a manual handoff.

## Run and test the source

Start with the [quick start](../README.md#run-locally). The browser-only plan works without a server account. The mock identity is for local development and uses a separate D1 database. It is available on loopback only in development builds.

1. Run `npm run db:local` in this directory. This applies pending migrations from [drizzle](drizzle/) to local D1. It is safe to repeat on a database initialized by this command.
2. Run `npm run dev -- --hostname 127.0.0.1`. Open [local sign-in](http://127.0.0.1:5173/signin-with-chatgpt?return_to=/) to try sync and pairing. [Local sign-out](http://127.0.0.1:5173/signout-with-chatgpt?return_to=/) returns to browser-only mode.
3. For signed-in calendar development, set `FEED_KEY` in an ignored `.dev.vars` file to a fresh base64-encoded 32-byte value. Restart the server. The key encrypts stored calendar addresses. Keep the key private and use synthetic calendars. The automated feed tests provide their own fixtures.
4. Run `npm test`, `npm run typecheck` and `npm run lint`. For a local MCP integration test, run `node tests/assistant.mjs` while the dev server is running. It adds synthetic records to the local test account.
5. For packaged browser testing, run `npm run build`, then `npm start -- --port 48193`. In a second terminal run `npm run test:browser`. For the layout audit, run `npm run test:layout` with the development server on port 5173 or set `TARGET` to `http://127.0.0.1:48193`. Both browser suites use a local Chrome installation. Screenshots and reports go into the ignored `outputs/` folder.

### Hosting boundary

The repository contains generic binding settings in [hosting.json](hosting.json) and local D1 settings in [local-d1.json](local-d1.json). The placeholder database ID is for the simulator. No production deployment or account comes with this checkout.

Hosted sync expects a private authenticated gateway that removes caller-supplied identity headers and injects the verified identity consumed by [chatgpt-auth.ts](app/chatgpt-auth.ts). It must enforce service authorization for desktop traffic. Keep the Worker origin private. Do not expose a raw Worker or a development server to the internet. Provision a separate D1 database, apply the migrations in order, configure the `DB` binding and supply a dedicated `FEED_KEY` through your host's secret manager. A static host alone cannot serve the API routes.

Device storage keeps a working copy and pending updates. Offline reopening is optional on trusted devices. Sync merges independent field changes and daily check-ins. A later edit to the same field can replace an earlier one. Make a private backup before large imports.

[Illustration notes](docs/illustration.md) · [Desktop setup](../desktop/README.md) · [Repository home](../README.md)
