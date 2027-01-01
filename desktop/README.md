# Daymark for Wallpaper Engine

**Using the Windows download?** Follow [the bundled wallpaper setup](../docs/install.md#wallpaper-engine). Daymark for Windows includes the connection. This page covers the separate developer companion for the hosted planner.

An interactive Windows wallpaper with two lake scenes, a weekly strip, a focus timer and controls for tasks and habits. The clock and artwork work on their own. To view a plan or check things off, pair Daymark Link with your own planner.

![Daymark in daylight, with the clock and calendar beside an alpine lake](../docs/alpine-day.png)

## Try the scene

Open `wallpaper/index.html` from your checkout in a browser, or open the [project](wallpaper/project.json) from disk in Wallpaper Engine. Select the display you want. You can try the light switch, timer, cabin and lake offline.

## Pair a local planner

Use Windows, Wallpaper Engine, PowerShell 7.2 or newer and the .NET 9 SDK. The framework-dependent build uses the .NET 9 Windows Desktop and ASP.NET Core runtimes. Keep the development server and wallpaper on the same computer.

1. In the [planner folder](../daymark/), run `npm ci`, then `npm run db:local` and `npm run dev -- --hostname 127.0.0.1`. Leave that terminal running.
2. In your default browser, [sign in with the local test identity](http://127.0.0.1:5173/signin-with-chatgpt?return_to=/). This uses development data on this computer.
3. In a second PowerShell window, from the repository's `desktop` folder, run the following commands.

```powershell
dotnet publish companion/DaymarkLink.csproj -c Release --self-contained false -o work/publish
./tools/PrepareProfile.ps1
./tools/InstallWallpaper.ps1
./work/publish/DaymarkLink.exe
```

4. Right-click the Daymark mountain in the notification area and choose **Connect this PC**. In **Connections → Wallpaper Engine**, compare the code with the tray menu and approve only a match. A pending request lasts 15 minutes.
5. Select the desired display in Wallpaper Engine and open the **runtime** project from disk. Paste `%LOCALAPPDATA%\Daymark\Source\Desktop\Wallpaper\project.json` into the file picker. The tray app writes a temporary connection file beside this project. The copy under source control stays blank.

The installer leaves Windows startup and display settings alone. If you choose to start Link with Windows, the local planner must also be running for sync. Choose **Quit Daymark Link** in the tray menu to end the current session.

### Hosted planner

An owner-operated private ChatGPT Site needs its own deployment, D1 migrations, authenticated gateway and a service credential issued for that site. If you have such a deployment, use `./tools/PrepareProfile.ps1 -Site (Read-Host 'Your private Site origin')` in step 3 in place of the default command. Enter your own HTTPS origin ending in `.chatgpt.site`. Enter the site credential only at the concealed prompt. Never enter a password, browser cookie, calendar URL or general API key.

The profile binds one per-PC key to one planner address. To switch addresses, disconnect in the original planner, quit Link and move `identity.dpapi` out of the runtime folder into a private backup before preparing a fresh profile. The local option needs no hosted credential. Only one PC can be linked to a planner database at a time.

## Use the desktop

| Click | What happens |
| --- | --- |
| **Reveal** | Shows event, task, and habit titles for 30 seconds by default. Click **Hide** to clear them sooner. Selecting a different day, hiding the planner, or pausing the wallpaper also clears them. |
| **Schedule**, **Tasks**, or **Habits** | Switch the list. Use the small arrows at the bottom to see more than three entries. While revealed, click the circle beside a task or habit to check it off or undo it. Future habit check-ins stay disabled. |
| A weekday or a week arrow | Browse up to 31 days in either direction. **Today** takes you back. The large clock and date always show the current time in your planner’s time zone. |
| **New task ↗** | Opens the selected date in the full planner in your default browser. Use the same identity as the paired planner. Review the task and save there. |
| The status beside **Daymark** | Refresh the plan now. The wallpaper also checks Daymark roughly every 45 seconds during normal use. A sample indicator means the chosen day contains example items. Select **Sample plan → Clear samples** inside Daymark when you’re ready. |
| **Play** next to Focus | Starts a local countdown with your planner’s focus length. Click again to pause. The circular arrow resets the timer. Click the idle timer label to switch between Focus and Break. When a session ends, Play starts the other mode. |
| The sun, moon, or light icon | Switch the scene. Automatic lighting follows the planner clock, with daytime from 7 AM until 6 PM. Choose a permanent override in Wallpaper Engine’s wallpaper properties. |
| The cabin or expand icon | Hides the planner. Click the cabin or the small corner button to return. Click the surface of the lake for a ripple. |

**Privacy.** Hidden mode shows time blocks, counts, completion, shift timing, and generic labels. Private titles stay out of the hidden response. Notes, meeting links, locations, private calendar addresses, and account credentials are never included in a wallpaper view. Anyone at an unlocked desktop can click Reveal or use the controls. Lock Windows when you step away. The full planner in a browser has its own visibility and sign-in state.

**Focus and alerts.** A wallpaper countdown belongs to this PC and is separate from the full planner’s logged focus sessions. Daymark Link can display generic Windows notifications for a finished timer and calendar changes. Use **Focus timer alerts** and **Calendar change alerts** in its tray menu to switch them off. Delivery depends on Windows notification settings and Do Not Disturb. No task or event title is in those alerts.

## Verify the desktop

- With Chrome and the [planner dependencies](../daymark/) installed, run `node tests/wallpaper.mjs` from `desktop/`. It uses a synthetic schedule and saves screenshots under `work/`.
- After pairing, `dotnet work/publish/DaymarkLink.dll --check` verifies the connection and title redaction. With the tray running, `node tests/live.mjs` checks the hidden view in Chrome. Neither test changes a real item.
- If controls overlap desktop shortcuts, change **Space for desktop icons** and **Planner size** in Wallpaper Engine. When playback is paused, return to the desktop to resume it.

Keep the entire runtime folder private. Never publish your running wallpaper to the Workshop. Only the checked-in [source folder](wallpaper/) has an empty session file.

[Calendar and work shift setup](../daymark/README.md#connections) · [Artwork and prompts](Artwork.md)
