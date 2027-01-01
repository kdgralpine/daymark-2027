# Reporting a security issue

Use [GitHub’s private reporting form](https://github.com/kdgralpine/daymark-2027/security/advisories/new) to reach the Daymark maintainer. Please keep personal information and security reports out of public issues.

Describe your Daymark version, platform, what you expected and what you saw. Use sample entries and an account you control. Please leave out real planner data, screenshots of personal schedules, private calendar links, identities, session files, sign-in codes, recovery keys, and credentials. Never share another person’s information.

## Protect your planner

- Install only from the [Daymark release page](https://github.com/kdgralpine/daymark-2027/releases/latest). Check the published SHA-256 checksum. The Windows package currently has no code-signing certificate.
- Local planners belong to the browser or Windows profile. Other people with access to that profile may see the local plan. Lock your device when you leave it.
- Unencrypted JSON backups and calendar exports are readable files. Use **Encrypt backup** and keep the separate file key somewhere safe. Keep them private and remove copies from shared devices. A calendar subscription URL can give access to a calendar. If shared by accident, revoke or replace it at the calendar provider.
- Keep your personal Google account protected with a passkey or two-step verification. Daymark never asks for a Google password in its own interface.
- If using an account-enabled version, keep your recovery key in a password manager. The maintainer cannot retrieve it. Sign out to remove the remembered key from that browser or installed app.
- If you think a device was compromised, secure the Google account, end the affected Google sessions, and remove local copies where possible. If you believe someone else has your key, open **Account → Replace recovery key** on a trusted, synced device. You’ll need your current key. Save the new one separately, verify the change and sign in again on your other devices. If you lost the key but still have an open plan, save an encrypted backup before signing out. Key replacement can’t remove copies already downloaded or changes still offline on a lost device.

## For maintainers

The [operator guide](docs/operating-daymark.md) covers project verification, usage limits and incident response.

## Release scope

The public local app, the separate account service, and individually hosted copies have different data stores and authentication settings. Confirm which deployment you are using before reporting a problem. The [account service notes](accounts/README.md) describe the security model, tests, and deployment checks.
