"use client";
import { useState } from "react";
import { Copy, Download, Eye, EyeOff, KeyRound } from "lucide-react";
import { encryptedBackup, newBackupKey, openBackup, portable } from "@/lib/backup";
import { download } from "@/lib/export";
import { type Entry } from "@/lib/model";
import { Dialog, usePlanner } from "./workspace";

export type FileAction = { kind: "create" } | { kind: "plain" } | { kind: "open"; file: unknown };

export default function BackupDialog({
  action,
  close,
  preview,
}: {
  action: FileAction;
  close: () => void;
  preview: (entries: Entry[]) => void;
}) {
  const { entries, notify } = usePlanner();
  const writing = action.kind === "create";
  const reading = action.kind === "open";
  const [code] = useState(() => (writing ? newBackupKey() : ""));
  const [confirmation, setConfirmation] = useState("");
  const [visible, show] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [help, hint] = useState("");
  const ready = writing ? confirmation === code.slice(-6) : !reading || !!confirmation.trim();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      hint("Copied. Store this key separately from your file and clear the clipboard.");
    } catch {
      show(true);
      hint("Select the full backup key above and copy it to a private location.");
    }
  };
  const proceed = async () => {
    if (!ready || busy) return;
    wait(true);
    warn("");
    try {
      if (action.kind === "open") {
        preview(await openBackup(action.file, confirmation));
      } else {
        const json = writing
          ? await encryptedBackup(entries, code)
          : JSON.stringify(portable(entries));
        if (new Blob([json]).size > 18_000_000) throw Error("too-large");
        const name =
          "Daymark-" +
          (writing ? "encrypted-" : "") +
          "backup-" +
          new Date().toISOString().slice(0, 10);
        download(json, name + ".json", "application/json");
        notify(
          writing
            ? "Keep the file and backup key in separate places."
            : "Keep this readable backup private.",
        );
      }
      close();
    } catch (e) {
      warn(
        reading
          ? "Couldn’t open this file. Check the backup key and file. Your planner is unchanged."
          : e instanceof Error && e.message === "too-large"
            ? "This backup exceeds the file limit. Reduce large entries and try again."
            : "This backup couldn’t be saved. Try an updated browser or the Windows app.",
      );
    } finally {
      wait(false);
    }
  };
  return (
    <Dialog
      title={
        writing ? "Encrypt a backup" : reading ? "Unlock backup" : "Download a readable file?"
      }
      onClose={() => {
        if (!busy) close();
      }}
      actions={
        <>
          <button className="btn ghost" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !ready} onClick={proceed}>
            {reading ? <KeyRound size={17} /> : <Download size={17} />}
            {busy
              ? "Working…"
              : writing
                ? "Save encrypted file"
                : reading
                  ? "Preview backup"
                  : "Download readable file"}
          </button>
        </>
      }
    >
      {writing ? (
        <>
          <p>
            Save this key in your password manager first. It opens only this backup. Daymark
            cannot recover it.
          </p>
          <div className="how-to">
            <strong>Backup key</strong>
            <code className="backup-secret">{visible ? code : "DMB1-••••••••••••••••••••"}</code>
            <div className="inline wrap">
              <button className="btn outline" onClick={() => show(!visible)}>
                {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                {visible ? "Hide key" : "Show key"}
              </button>
              <button className="btn outline" onClick={copy}>
                <Copy size={16} />
                Copy key
              </button>
            </div>
            {help && (
              <p className="hint" role="status">
                {help}
              </p>
            )}
          </div>
        </>
      ) : reading ? (
        <p>
          Enter the key that starts with DMB1- from when you made this file. You can review the
          entries before restoring them.
        </p>
      ) : (
        <p>
          Anyone who gets this JSON file can read your planner and notes. Use an encrypted backup
          if you plan to move it between devices.
        </p>
      )}
      {(writing || reading) && (
        <label>
          {writing ? "Last 6 characters of the saved backup key" : "Backup key"}
          <input
            data-first
            type="password"
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            value={confirmation}
            maxLength={writing ? 6 : 64}
            onChange={(e) => setConfirmation(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
