# Install Daymark 2027

**[Windows installer](https://github.com/kdgralpine/daymark-2027/releases/latest/download/Daymark-2027-Setup-x64.exe)** · **[Web app](https://kdgralpine.github.io/daymark-2027/)** · [All release files](https://github.com/kdgralpine/daymark-2027/releases/latest)

No account, build tools or developer setup are required. Choose where you want to keep your plan before adding personal entries. Installing a web app can give it storage separate from the browser tab you started in.

## Windows 10 and 11

1. On a 64-bit Intel or AMD PC, download **Daymark-2027-Setup-x64.exe** from the [latest release](https://github.com/kdgralpine/daymark-2027/releases/latest).
2. Run the installer in your Windows account. Open **Daymark 2027** from Start.
3. Review **Settings** for time zone, reminders and appearance. Try the sample plan, then click **Sample plan → Clear samples** when you're ready.
4. Open **Connections** to link supported calendar feeds, import a file, or set up the optional desktop wallpaper. For work shifts, see [WhenToWork setup](../daymark/README.md#whentowork).

For a copy without a setup wizard, choose the [Windows ZIP](https://github.com/kdgralpine/daymark-2027/releases/latest/download/Daymark-2027-Windows-x64.zip). Use **Extract All** and run **Daymark 2027.exe** from inside the resulting folder. Keep the files together. The ZIP and installed version use the same local Windows profile. The two **Source code** archives at the bottom of the release are for developers.

### Verify your download

The current Windows build is **unsigned**. Windows may identify an unknown publisher. If you need signed applications, use the [web app](https://kdgralpine.github.io/daymark-2027/). Keep Windows protection enabled.

Compare the hash of the downloaded file with the corresponding line in [SHA256SUMS.txt](https://github.com/kdgralpine/daymark-2027/releases/latest/download/SHA256SUMS.txt) from the same release. In PowerShell, open the folder containing your download and run the matching command.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Daymark-2027-Setup-x64.exe
Get-FileHash -Algorithm SHA256 -LiteralPath .\Daymark-2027-Windows-x64.zip
```

If the value differs, discard the file. A matching checksum verifies the downloaded bytes against those published in the release. It does not certify the publisher.

### Wallpaper Engine

1. Install Wallpaper Engine separately. In Daymark for Windows, choose **Connections → Wallpaper Engine → Enable wallpaper**.
2. Select **Copy path**. In Wallpaper Engine, select your preferred display, open a wallpaper from a file, paste the path and open **project.json**. If needed, use **Open folder** in Daymark to find the project.
3. To keep it connected after a restart, opt into **Start Daymark in the tray when I sign in**. Closing the window keeps calendar checks and the wallpaper active. To stop the app, right-click the mountain icon in the Windows notification area and select **Quit Daymark**.
4. To disconnect, use **Connections → Wallpaper Engine → Disconnect**. To change the wallpaper itself, use Wallpaper Engine's display controls.

Titles are hidden until someone clicks **Reveal**. By default they hide again after 30 seconds. People using an unlocked PC can reveal them and check off tasks or habits. Lock Windows when you step away. Keep the runtime project private and out of the Steam Workshop. The [wallpaper controls](../desktop/README.md#use-the-desktop) work with the bundled Windows app. The separate Daymark Link build and pairing procedure are for developers running their own server.

![Interactive Alpine Lake wallpaper with generic event labels](alpine-night.png)

## iPhone, iPad and Mac

Open the [Daymark web app](https://kdgralpine.github.io/daymark-2027/) in Safari with a connection. Install it before you start planning.

- On [iPhone](https://support.apple.com/guide/iphone/iphea86e5236/ios) or [iPad](https://support.apple.com/guide/ipad/ipad8f1f7a29/ipados), choose **Share → Add to Home Screen**. Turn on **Open as Web App** if shown and tap **Add**.
- On [Mac](https://support.apple.com/en-us/104996) with macOS Sonoma or later, choose **File → Add to Dock**, then **Add**.
- For Apple Watch, use **Connections → Apple Watch & Calendar** to export Calendar check-ins and enable Calendar notifications on your watch.

In Chrome or Edge on a compatible device, click the download icon in Daymark and choose **Install web app** if offered. You can also use the browser's install option. If the option is missing, try a regular browser window. Daymark also works in a tab.

Open the installed app once while online. Check **Settings → Web app** for **Ready to open offline**. The web version reads calendar files. Reimport the current file when your schedule changes. Use Windows for automatic feed checks. Browser alerts require notification permission and an active planner. Calendar check-ins are a separate way to get reminders.

## Backups, privacy and updates

- Each browser or app stores its own plan. The public web app and Windows build have no automatic cloud sync or access to a private hosted Daymark site.
- Choose **Settings → Backup & restore → Encrypt backup**. Save the key beginning with **DMB1-** in a password manager. Confirm its last six characters, select **Save encrypted file**, and transfer the JSON file. Keep its key separate. Each new file has a different key, and a lost key cannot be recovered.
- On another device running version 1.0.1 or later, choose **Restore a file**, enter the backup key, review matching entries and select **Restore entries**. Connect live feeds again on Windows. Sample entries and feed addresses are excluded.
- Older readable backups still work. **Download unencrypted JSON** creates a file that anyone can read, including your notes and links. Store it privately and remove any unneeded copies.
- The web version uses browser storage. Clearing site data or removing an installed web app can erase it. Back up regularly. GitHub Pages serves the web files. Planner entries stay local unless you choose to share or export them.
- Windows saves entries in SQLite in the current user's app profile. Subscription addresses use a key protected by Windows. When connected, Daymark retrieves your calendar from that provider. Never put a secret calendar link in a GitHub issue.
- To update Windows, export a backup, quit Daymark from the tray and run the new installer from **Releases**. For the ZIP, extract the new release into a fresh folder. To uninstall, use **Settings → Apps → Installed apps** in Windows. The uninstaller preserves planner data for future reinstalls. If you enabled startup, turn it off before removing the app.
- For a web update, close all Daymark windows and reopen while connected. If you have questions, [open an issue](https://github.com/kdgralpine/daymark-2027/issues) with a description and sample data only.
