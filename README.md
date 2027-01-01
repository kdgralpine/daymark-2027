# Daymark 2027

A daily planner for school, work and everything in between. Put a study block around a shift, see when to leave, and check a habit off right on your desktop.

**[Download for Windows](https://github.com/kdgralpine/daymark-2027/releases/latest/download/Daymark-2027-Setup-x64.exe)**  ·  **[Open the web app](https://kdgralpine.github.io/daymark-2027/)**  ·  [Latest release](https://github.com/kdgralpine/daymark-2027/releases/latest)

## Install Daymark

| Your device | Start here |
| --- | --- |
| Windows 10 or 11, x64 | [Download the installer](https://github.com/kdgralpine/daymark-2027/releases/latest/download/Daymark-2027-Setup-x64.exe) or [extract the Windows ZIP](https://github.com/kdgralpine/daymark-2027/releases/latest/download/Daymark-2027-Windows-x64.zip). Live calendar feeds and Wallpaper Engine support are built in. |
| iPhone or iPad | [Open in Safari](https://kdgralpine.github.io/daymark-2027/?setup=devices) and tap **Share → Add to Home Screen**. |
| Mac | [Open in Safari](https://kdgralpine.github.io/daymark-2027/) and choose **File → Add to Dock** on macOS Sonoma or later. |
| Android, Linux or another browser | [Open Daymark](https://kdgralpine.github.io/daymark-2027/) and use the **Install** button where supported. |

**No account or build tools required.** Each device keeps its own plan. Use **Settings → Backup & restore → Encrypt backup** to transfer entries. Save the backup key in a password manager. The web app works offline after setup and imports calendar files. The Windows build is unsigned and may display an unknown-publisher warning.

[Installation and checksums](docs/install.md) · [Planner guide](daymark/README.md) · [Set up the wallpaper](docs/install.md#wallpaper-engine) · [Phone preview](docs/phone.png) · [Calendar preview](docs/calendar.png)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/today-dark.png">
  <img src="docs/today.png" alt="Daymark on January 1, showing a sample schedule, tasks and daily habits beneath an illustrated mountain range">
</picture>

## Private accounts in development

The [account source and setup guide](accounts/README.md) include Gmail-only planner access, client-side encryption, cross-device sync and account deletion. The public downloads above use local storage while the account service is being set up. No planner data is automatically uploaded. [Report a security concern privately](SECURITY.md).

## Run locally

This section is for developers. For everyday use, choose one of the [downloads above](#install-daymark).

Use Node.js 22.13 or newer and npm. Node 24 was used for the Windows build.

```sh
git clone https://github.com/kdgralpine/daymark-2027.git
cd daymark-2027/daymark
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [Daymark on this computer](http://127.0.0.1:5173). The sample planner runs in your browser without a login or API key. Press **N**, type `Study tomorrow at 4pm for 45m #School !high`, and review the suggested time. Choose **Plan my day** to fit unscheduled tasks around your calendar.

**For local sync and desktop pairing**, run `npm run db:local` from the same directory, then [activate the development identity](http://127.0.0.1:5173/signin-with-chatgpt?return_to=/). The local database is separate from your browser-only plan. Keep the development server on loopback. See the [development notes](daymark/README.md#run-and-test-the-source) for hosted authentication and calendar requirements.

## What you can do

| Area | How it works |
| --- | --- |
| Planning | Day, week, month and year views, recurring events, single-date changes, drag to reschedule and conflict-aware time blocking. |
| Study and work | Import Canvas assignments, Teams meetings through Outlook and WhenToWork shifts through Google Calendar or VCAL. Include travel time and overnight shifts. |
| Daily routines | Track habits, milestones, notes, focus sessions and reminders. Search with **Ctrl / ⌘ + K** and export a backup before big changes. |
| Devices | Use the responsive web app on a phone, tablet or computer. A private authenticated deployment enables sync. Send check-ins and calendar alerts to Apple Watch through Apple Calendar. |
| Assistants | A compatible authenticated MCP client can read a plan, add an item or complete a task. For Meta Muse, review and copy a brief manually. |

## The Windows desktop

The [Windows download](docs/install.md#wallpaper-engine) includes an optional interactive Wallpaper Engine landscape. Choose **Connections → Wallpaper Engine → Enable wallpaper**, then select your display in Wallpaper Engine. Switch between your schedule, tasks and habits, start a focus timer, or click the lake to send a ripple across the water. Titles stay hidden until you select **Reveal**. The default reveal lasts 30 seconds.

![Daymark Alpine Lake at night, with the schedule hidden behind generic labels and a focus timer beside an aurora-lit lake](docs/alpine-night.png)

[See the daytime wallpaper](docs/alpine-day.png) · [How the artwork was made](desktop/Artwork.md)

## Inside the repository

- [daymark](daymark/) contains the TypeScript and React app, vinext and Cloudflare Worker setup, D1 migrations, calendar adapters, MCP routes and tests.
- [distribution](distribution/) packages the offline web app and the Windows installer. It includes the local SQLite adapter and the built-in wallpaper connection.
- [desktop](desktop/) contains the Wallpaper Engine project, the separate .NET companion for private deployments, setup scripts and isolated wallpaper tests.
- [docs](docs/) contains screenshots made with sample data.

The source includes no linked calendars, deployed account, service credentials or personal records. Use synthetic data for demos. Keep calendar URLs, backups, Windows profiles and the running wallpaper folder private. A local preview simulates a test identity and must stay on your machine.

## Verification

From `daymark/` run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. The [planner guide](daymark/README.md#run-and-test-the-source) covers browser and layout tests. The [release build guide](distribution/README.md) covers Windows packaging and GitHub Pages. The [desktop guide](desktop/README.md#verify-the-desktop) covers the standalone wallpaper checks.

Font, icon and vendored code notices are kept alongside their assets in [daymark/public](daymark/public/), [desktop/wallpaper/assets](desktop/wallpaper/assets/), [daymark/vendor](daymark/vendor/) and [daymark/scripts/vite](daymark/scripts/vite/).
