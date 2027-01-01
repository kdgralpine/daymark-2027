# Daymark 2027

A daily planner for school, work and everything in between. Put a study block around a shift, see when to leave, and check a habit off right on your desktop.

[Run locally](#run-locally) · [Planner guide](daymark/README.md) · [Wallpaper Engine setup](desktop/README.md) · [Phone preview](docs/phone.png) · [Calendar preview](docs/calendar.png)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/today-dark.png">
  <img src="docs/today.png" alt="Daymark on January 1, showing a sample schedule, tasks and daily habits beneath an illustrated mountain range">
</picture>

## Run locally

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

[Daymark Link](desktop/README.md) connects the planner to an interactive Wallpaper Engine landscape. Switch between your schedule, tasks and habits, start a focus timer, or click the lake to send a ripple across the water. Titles stay hidden until you select **Reveal**. The default reveal lasts 30 seconds.

![Daymark Alpine Lake at night, with the schedule hidden behind generic labels and a focus timer beside an aurora-lit lake](docs/alpine-night.png)

[See the daytime wallpaper](docs/alpine-day.png) · [How the artwork was made](desktop/Artwork.md)

## Inside the repository

- [daymark](daymark/) contains the TypeScript and React app, vinext and Cloudflare Worker setup, D1 migrations, calendar adapters, MCP routes and tests.
- [desktop](desktop/) contains the Wallpaper Engine project, Windows .NET companion, setup scripts and isolated wallpaper tests.
- [docs](docs/) contains screenshots made with sample data.

The source includes no linked calendars, deployed account, service credentials or personal records. Use synthetic data for demos. Keep calendar URLs, backups, Windows profiles and the running wallpaper folder private. A local preview simulates a test identity and must stay on your machine.

## Verification

From `daymark/` run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. The [planner guide](daymark/README.md#run-and-test-the-source) covers browser and layout tests. The [desktop guide](desktop/README.md#verify-the-desktop) covers the Windows build and wallpaper checks.

Font, icon and vendored code notices are kept alongside their assets in [daymark/public](daymark/public/), [desktop/wallpaper/assets](desktop/wallpaper/assets/), [daymark/vendor](daymark/vendor/) and [daymark/scripts/vite](daymark/scripts/vite/).
