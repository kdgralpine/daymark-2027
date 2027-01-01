import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { deleteUser, signOut, onAuthStateChanged } from "firebase/auth";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import Planner from "../../daymark/app/Planner";
import { AccountAccess } from "../../daymark/app/Account";
import { windowsApp } from "../../daymark/lib/platform";
import { starter } from "../../daymark/lib/starter";
import { runtime } from "daymark-runtime";
import { validate, describeError } from "./identity.mjs";
import { documentFor } from "./document.mjs";
import { newRecoveryKey, readKey, seal, vaultId } from "../../daymark/lib/vault.mjs";
import { knownKey, forgetKey, rememberKey, startJournal, forgetAccount } from "./journal.mjs";
import { readPlan } from "./records.mjs";
import { protectedStore } from "./store.mjs";

const home = __DAYMARK_HOME__;
const first = windowsApp ? "local" : "welcome";
const privacy = home + "privacy.html";
const titles = {
  welcome: "Your planner, wherever you go.",
  create: "Save your recovery key",
  unlock: "Unlock your planner",
  drafts: "Interrupted edits",
  manage: "Your account",
  rekey: "Replace your recovery key?",
  replace: "Save your new key",
  delete: "Delete your account?",
  leave: "Leave this planner?",
  removed: "Account deleted",
};
function Frame({ screen, close, children }) {
  const heading = useRef(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [screen]);
  return (
    <main
      className={"dm-access dm-" + screen}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" && close) close();
      }}
    >
      <section className="dm-access-card" aria-labelledby="dm-access-title">
        <div className="dm-access-art" aria-hidden="true">
          <div className="dm-wordmark">
            <img src="./favicon.svg" alt="" />
            Daymark
          </div>
          {screen === "welcome" && <div className="dm-art-year">2027</div>}
        </div>
        <div className="dm-access-body">
          {close && (
            <button className="dm-access-close" aria-label="Back to planner" onClick={close}>
              <X size={20} />
            </button>
          )}
          <h1 id="dm-access-title" ref={heading} tabIndex={-1}>
            {titles[screen]}
          </h1>
          {children}
          <footer>
            <LockKeyhole size={13} />
            <a href={privacy} target="_blank" rel="noopener noreferrer">
              How Daymark handles your data
            </a>
            <span aria-hidden="true">·</span>
            <a href={home + "about.html"} target="_blank" rel="noopener noreferrer">
              About
            </a>
          </footer>
        </div>
      </section>
    </main>
  );
}

function KeySetup({ create, replacing = false, busy, saved, setSaved, enter, cancel }) {
  const [previous, setPrevious] = useState("");
  const [code] = useState(() => (create ? newRecoveryKey() : ""));
  const [input, setInput] = useState("");
  const [visible, show] = useState(false);
  const [copied, didCopy] = useState(false);
  const [note, setNote] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      didCopy(true);
      setNote("Copied. Save it in your password manager, then clear your clipboard.");
    } catch {
      show(true);
      setNote("Copy the full key above and store it somewhere private.");
    }
  };
  const ready = create
    ? input.trim() === code.slice(-6) && (!replacing || !!previous.trim())
    : !!input.trim();
  return (
    <form
      className="dm-access-stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !busy) enter(create ? code : input, previous);
      }}
      autoComplete="off"
    >
      {create ? (
        <>
          <p>
            {replacing
              ? "Save this new key separately in your password manager. Keep both keys until Daymark confirms the change."
              : "Save this private key in your password manager. You’ll need it to open your planner on another device. Daymark can’t recover a lost key."}
          </p>
          <div className="dm-key">
            <div>
              <KeyRound size={17} />
              {replacing ? "New recovery key" : "Recovery key"}
            </div>
            <code>{visible ? code : "DM1-••••••••••••••••••••••••"}</code>
            <div>
              <button type="button" onClick={() => show(!visible)}>
                {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                {visible ? "Hide" : "Show"}
              </button>
              <button type="button" onClick={copy}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "Copied" : "Copy key"}
              </button>
            </div>
          </div>
          {note && (
            <p className="dm-small" role="status">
              {note}
            </p>
          )}
        </>
      ) : (
        <p>
          Use the private key you saved when you created this planner. It starts with <b>DM1-</b>.
        </p>
      )}
      <label className="dm-access-input">
        {create ? "Enter the last 6 characters of your saved key" : "Recovery key"}
        <input
          type="password"
          value={input}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={create ? 6 : 60}
          onChange={(e) => setInput(e.target.value)}
          required
        />
      </label>
      {replacing ? (
        <label className="dm-access-input">
          Current recovery key
          <input
            type="password"
            value={previous}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={60}
            required
            disabled={busy}
            onChange={(e) => setPrevious(e.target.value)}
          />
        </label>
      ) : (
        <label className="dm-check">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          <span>
            Remember my key on this device
            <small>Only for a device you control. Google sign-in is still required.</small>
          </span>
        </label>
      )}
      <button type="submit" className="btn primary" disabled={!ready || busy}>
        {replacing
          ? "Replace key and sign out"
          : create
            ? "Create private planner"
            : "Unlock planner"}
        <ArrowRight size={17} />
      </button>
      <button className="dm-action" type="button" onClick={cancel} disabled={busy}>
        {replacing ? "Cancel" : "Use a different account"}
      </button>
    </form>
  );
}

function AccessApp({ identity }) {
  const [screen, setScreen] = useState(first);
  const [client] = useState(() => {
    try {
      return runtime();
    } catch {
      return null;
    }
  });
  const [connection, connect] = useState(null);
  const [active, activate] = useState(null);
  const [preparing, prepare] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, working] = useState(false);
  const [problem, report] = useState("");
  const [info, inform] = useState("");
  const [phrase, type] = useState("");
  const [fallback, offerRedirect] = useState(false);
  const [partial, setPartial] = useState(false);
  const lock = useRef(false);
  const current = useRef({});
  const verified = useRef(null);
  current.current = { active, connection, preparing };
  const channel = useRef(null);
  const go = (name) => {
    verified.current = null;
    offerRedirect(false);
    report("");
    inform("");
    type("");
    setScreen(name);
  };
  const act = async (callback) => {
    if (lock.current) return;
    lock.current = true;
    working(true);
    report("");
    inform("");
    try {
      await callback();
    } catch (error) {
      if (
        [
          "auth/popup-blocked",
          "auth/popup-closed-by-user",
          "auth/operation-not-supported-in-this-environment",
        ].includes(error.code)
      )
        offerRedirect(true);
      report(describeError(error));
    } finally {
      working(false);
      lock.current = false;
    }
  };
  const end = async ({
    forget = false,
    discard = false,
    message = "",
    broadcast = false,
    removed = false,
  } = {}) => {
    const { active, connection, preparing } = current.current;
    const uid = connection?.user.uid;
    const vault = connection?.row?.vault;
    if (broadcast && uid)
      channel.current?.postMessage({ type: removed ? "deleted" : "logout", uid });
    current.current = {};
    activate(null);
    prepare(null);
    connect(null);
    setSaved(false);
    setPartial(false);
    go(removed ? "removed" : "welcome");
    if (message) inform(message);
    const closing = [active?.close(discard), preparing?.journal?.close(discard)];
    if (client) closing.push(signOut(client.auth));
    const completed = await Promise.allSettled(closing);
    if (completed.some((x) => x.status === "rejected"))
      report("Close this window and clear site data to finish signing out.");
    if (uid && (removed || (forget && vault))) {
      try {
        if (removed) await forgetAccount(uid);
        else await forgetKey(uid, vault);
      } catch {
        report("Clear this site’s data on this device to finish removing local account storage.");
      }
    }
  };
  const invalidate = (reason) =>
    void end({
      message: describeError(Error(reason)),
      forget: reason === "replaced" || reason === "session-ended",
      discard: reason === "replaced",
    });
  const start = (params, restore) => {
    if (client.auth.currentUser !== params.user) throw Error("identity");
    const store = protectedStore({ ...params, restore, invalid: invalidate });
    prepare(null);
    activate(store);
    go("planner");
  };
  const unlock = async (account, key, remember) => {
    const { row, remote, user } = account;
    const records = await readPlan(key, user.uid, row);
    if (client.auth.currentUser !== user) throw Error("identity");
    let didRemember = remember;
    let notice = "";
    if (remember) {
      try {
        await rememberKey(user.uid, row.vault, key);
      } catch {
        didRemember = false;
        notice = "The key couldn’t be remembered. Keep your recovery key safe.";
      }
    }
    setSaved(didRemember);
    let journal;
    try {
      journal = await startJournal(user.uid, row.vault, key);
    } catch (error) {
      if (error.message === "draft") throw error;
      notice =
        "Local draft storage is unavailable. Keep Daymark open until your edits finish syncing.";
    }
    if (client.auth.currentUser !== user) {
      await journal?.close();
      throw Error("identity");
    }
    const opened = { user, remote, row, key, records, journal };
    if (journal?.orphaned.length) {
      prepare(opened);
      go("drafts");
    } else start(opened, false);
    if (notice) inform(notice);
  };
  const openConfirmed = (user, vault, action) => {
    go(action);
    verified.current = { action, user, vault, expires: Date.now() + 4 * 60 * 1000 };
  };
  const access = async (result, verifiedVault, action) => {
    if (!result) throw Error("auth/popup-closed-by-user");
    const user = await validate(result);
    const remote = documentFor(client, user);
    let row;
    try {
      row = await remote.read();
    } catch (error) {
      await signOut(client.auth);
      throw error;
    }
    const account = { user, remote, row };
    if (
      verifiedVault !== undefined &&
      (verifiedVault !== (row?.vault ?? "") || (action === "replace" && !row))
    ) {
      await signOut(client.auth);
      throw Error("replaced");
    }
    connect(account);
    if (verifiedVault !== undefined) {
      // Returning from Google never deletes anything. Require a new, explicit
      // confirmation bound to this same account and planner generation.
      openConfirmed(user, verifiedVault, action);
      if (action === "replace") return;
      inform(
        "Google verified this account. Nothing has been deleted. Type DELETE again to confirm.",
      );
      return;
    }
    if (!row) {
      go("create");
      return;
    }
    go("unlock");
    let known;
    try {
      known = await knownKey(user.uid, row.vault);
    } catch {}
    if (known) {
      try {
        await unlock(account, known, true);
      } catch (error) {
        if (error.message === "unlock") await forgetKey(user.uid, row.vault).catch(() => {});
        throw error;
      }
    }
  };
  useEffect(() => {
    if (!client) return;
    if (client.returning) {
      const resume = client.returning;
      client.returning = null;
      void act(async () => {
        const { result, verifiedVault, action } = await resume();
        await access(result, verifiedVault, action);
      });
    }
    const listener =
      "BroadcastChannel" in window ? new BroadcastChannel("daymark-account") : null;
    channel.current = listener;
    if (listener)
      listener.onmessage = ({ data }) => {
        const uid = current.current.connection?.user.uid;
        if (!uid || data?.uid !== uid || !["deleted", "logout"].includes(data.type)) return;
        void end({
          discard: data.type === "deleted",
          forget: true,
          message: "You signed out on another tab.",
        });
      };
    const hide = (event) => {
      if (event.persisted && current.current.connection)
        document.documentElement.style.visibility = "hidden";
    };
    const resume = (event) => {
      if (event.persisted && current.current.connection) location.reload();
    };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", resume);
    return () => {
      listener?.close();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", resume);
    };
  }, [client]);
  useEffect(() => {
    if (!client || !connection) return;
    return onAuthStateChanged(client.auth, (user) => {
      const state = current.current;
      if (!lock.current && state.connection && state.connection.user.uid !== user?.uid)
        invalidate("identity");
    });
  }, [client, connection]);
  const enter = (code) =>
    act(async () => {
      const key = await readKey(code);
      let account = connection;
      if (!account.row) {
        const row = await account.remote.create(key, vaultId(), starter("", false));
        account = { ...account, row };
        connect(account);
      }
      await unlock(account, key, saved);
    });
  const verifyReplacement = () =>
    act(async () => {
      const { row, user } = connection;
      if (active?.hasDraft()) {
        report("Finish syncing before replacing your recovery key.");
        return;
      }
      await validate(await client.fresh(user));
      if (user !== client.auth.currentUser) throw Error("identity");
      openConfirmed(user, row.vault, "replace");
    });
  const replaceKey = (code, previous) =>
    act(async () => {
      const { user, row, remote } = connection;
      const proof = verified.current;
      if (
        !proof ||
        proof.action !== "replace" ||
        proof.user !== user ||
        proof.vault !== row.vault ||
        Date.now() >= proof.expires
      ) {
        go("rekey");
        report("That verification expired. Verify with Google again before creating a new key.");
        return;
      }
      if (!navigator.onLine) throw Error("unavailable");
      const oldKey = await readKey(previous);
      const key = await readKey(code);
      // Check the original secret before closing the active view. The
      // transaction below reads and authenticates the newest copy again.
      await readPlan(oldKey, user.uid, row);
      if (active?.hasDraft()) {
        report("Finish syncing before replacing your recovery key.");
        return;
      }
      if (user !== client.auth.currentUser || verified.current !== proof) throw Error("identity");
      verified.current = null;
      const vault = vaultId();
      try {
        if (active) {
          await active.close();
          activate(null);
        }
        await remote.change(row.vault, async (latest) => {
          const records = await readPlan(oldKey, user.uid, latest);
          return {
            replaceKey: true,
            row: await seal(key, user.uid, vault, latest.revision + 1, Object.values(records)),
          };
        });
      } catch {
        await end({
          forget: true,
          message:
            "Daymark couldn’t confirm the key change. Keep both keys. Sign in again and try the new key first, then your previous key.",
        });
        return;
      }
      await end({
        forget: true,
        broadcast: true,
        message: "Recovery key replaced. Sign in again and unlock with your new key.",
      });
    });
  const erase = () =>
    act(async () => {
      if (phrase !== "DELETE") return;
      const { remote, row, user } = connection;
      if (active?.hasDraft()) {
        report("Finish syncing before deleting your account.");
        return;
      }
      const proof = verified.current;
      verified.current = null;
      if (
        !proof ||
        proof.action !== "delete" ||
        proof.user !== user ||
        proof.vault !== (row?.vault ?? "") ||
        Date.now() >= proof.expires
      )
        await validate(await client.fresh(user));
      if (user !== client.auth.currentUser) throw Error("identity");
      if (!partial) {
        if (active) {
          await active.close();
          activate(null);
        }
        if (preparing) {
          await preparing.journal.close();
          prepare(null);
        }
        try {
          await remote.remove(row?.vault);
        } catch (error) {
          go(row ? "unlock" : "create");
          throw error;
        }
        setPartial(true);
      }
      try {
        await deleteUser(user);
      } catch {
        throw Error("partial");
      }
      await end({ forget: true, discard: true, broadcast: true, removed: true });
    });
  const verifyInTab = () =>
    act(async () => {
      if (active?.hasDraft()) {
        report("Finish syncing before verifying your account.");
        return;
      }
      type("");
      await client.redirect({
        action: screen === "rekey" ? "replace" : "delete",
        user: connection.user,
        vault: partial ? "" : (connection.row?.vault ?? ""),
      });
    });
  const guest = () => go("local");
  const back = () => go(active ? "planner" : connection?.row ? "unlock" : "welcome");
  const menu = () => go(active ? "manage" : "welcome");
  if (screen === "local")
    return (
      <AccountAccess.Provider value={{ signed: false, open: menu, home }}>
        <Planner key="device" person={identity} />
      </AccountAccess.Provider>
    );
  const leave = () =>
    act(async () => {
      if (active?.hasDraft()) {
        await active.sync();
        if (active.hasDraft()) {
          go("leave");
          return;
        }
      }
      await end({ forget: true, broadcast: true });
    });
  const cancel = () =>
    act(() => end({ forget: true, broadcast: screen === "drafts" || partial }));
  const manage = screen === "manage";
  return (
    <>
      {active && (
        <div hidden={screen !== "planner"}>
          <AccountAccess.Provider value={{ signed: true, open: menu, home }}>
            <Planner key={active.storageKey} person={null} accountStore={active} />
          </AccountAccess.Provider>
        </div>
      )}
      {active && screen === "planner" && info && (
        <button className="dm-access-note" onClick={() => inform("")}>
          {info} <X size={14} />
        </button>
      )}
      {screen !== "planner" && (
        <Frame screen={screen} close={manage && !busy ? back : undefined}>
          {connection && (
            <p className="dm-identity">
              <ShieldCheck size={16} />
              {connection.user.email}
            </p>
          )}
          {problem && (
            <p className="dm-error" role="alert">
              {problem}
            </p>
          )}
          {info && (
            <p className="dm-info" role="status">
              {info}
            </p>
          )}
          {screen === "welcome" && (
            <>
              <p>
                {windowsApp
                  ? "Google opens in your default browser. Return here after sign-in to unlock your planner in Windows."
                  : "Keep tasks, calendars, notes and habits in step on your phone, tablet and computer."}
              </p>
              <div className="dm-protection">
                <ShieldCheck size={21} />
                <div>
                  <strong>Private by design</strong>
                  <p>
                    Sign in with a personal Gmail address. Your recovery key protects your planner
                    before it leaves this device.
                  </p>
                </div>
              </div>
              <div className="dm-access-stack">
                <button
                  className="dm-google"
                  disabled={busy || !client}
                  onClick={() => act(async () => access(await client.login()))}
                >
                  {busy ? <RefreshCw size={18} className="spinning" /> : null}
                  {busy ? (
                    "Opening your account…"
                  ) : (
                    <img
                      width="216"
                      height="48"
                      src="./google-sign-in.png"
                      alt="Sign in with Google"
                    />
                  )}
                </button>
                {busy && windowsApp && (
                  <button className="dm-action" onClick={() => window.daymarkLogin?.cancel()}>
                    Cancel sign-in
                  </button>
                )}
                {windowsApp && (
                  <a className="dm-action" href={home} target="_blank" rel="noreferrer">
                    Open in browser
                  </a>
                )}
                {!client && (
                  <p className="dm-small">
                    Sign-in is unavailable here. Use the dedicated Daymark site.
                  </p>
                )}
                {fallback && client?.redirect && (
                  <button
                    className="dm-action"
                    disabled={busy}
                    onClick={() => act(client.redirect)}
                  >
                    Continue in this tab
                  </button>
                )}
                <button className="dm-action" disabled={busy} onClick={guest}>
                  Use this device only <ArrowRight size={16} />
                </button>
              </div>
              <p className="dm-small">
                First visit? Signing in starts account setup. You can transfer an existing plan
                later in Settings → Backup &amp; restore.
              </p>
            </>
          )}
          {["create", "unlock"].includes(screen) && (
            <>
              <KeySetup
                key={screen}
                create={screen === "create"}
                saved={saved}
                setSaved={setSaved}
                enter={enter}
                cancel={cancel}
                busy={busy}
              />
              <button
                type="button"
                className="dm-action dm-subtle"
                disabled={busy}
                onClick={() => go("delete")}
              >
                {screen === "create"
                  ? "Delete this sign-in account"
                  : "Lost your key? Delete your account"}
              </button>
            </>
          )}
          {screen === "drafts" && (
            <>
              <p>
                Daymark found unsynced changes from an earlier session on this device. Recover
                them into this account or discard the local drafts.
              </p>
              <div className="dm-access-stack">
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={() => act(() => start(preparing, true))}
                >
                  Recover edits
                </button>
                <button
                  className="dm-action"
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      await preparing.journal.acknowledge();
                      start(preparing, false);
                    })
                  }
                >
                  Discard unsynced edits
                </button>
                <button className="dm-action" disabled={busy} onClick={cancel}>
                  Decide later and sign out
                </button>
              </div>
            </>
          )}
          {manage && (
            <>
              <div className="dm-protection">
                <LockKeyhole size={20} />
                <div>
                  <strong>Encrypted sync</strong>
                  <p>
                    On a new device, use this Gmail address and your recovery key. Keep your key
                    private.
                  </p>
                </div>
              </div>
              <p className="dm-small">
                {saved
                  ? "This device remembers your key. Signing out will remove it."
                  : "Your key lasts only for this session."}{" "}
                {windowsApp
                  ? "Closing this window leaves Daymark in the tray. Sign out before you leave a shared PC."
                  : "Your guest plan is separate."}
              </p>
              <div className="dm-access-stack">
                <button className="btn primary" disabled={busy} onClick={back}>
                  <ArrowLeft size={17} />
                  Back to planner
                </button>
                <button className="btn outline" disabled={busy} onClick={leave}>
                  <LogOut size={17} />
                  Sign out{saved ? " and forget key" : ""}
                </button>
                <button className="dm-action" disabled={busy} onClick={() => go("rekey")}>
                  <KeyRound size={16} />
                  Replace recovery key
                </button>
                <button
                  className="dm-action dm-delete-link"
                  disabled={busy}
                  onClick={() => go("delete")}
                >
                  <Trash2 size={16} />
                  Delete account
                </button>
              </div>
            </>
          )}
          {screen === "rekey" && (
            <>
              <p>
                Your current key and a fresh Google verification let you protect the same planner
                with a new key. Devices will need the new key to reopen it.
              </p>
              <div className="dm-protection">
                <ShieldCheck size={21} />
                <div>
                  <strong>Finish syncing first</strong>
                  <p>
                    Check that every device says Synced. Unsynced changes on other devices won’t
                    transfer. A new key can’t erase old downloads or offline copies.
                  </p>
                </div>
              </div>
              <div className="dm-access-stack">
                <button className="btn primary" disabled={busy} onClick={verifyReplacement}>
                  Verify with Google
                  <ArrowRight size={17} />
                </button>
                {fallback && client?.redirect && (
                  <button
                    type="button"
                    className="dm-action"
                    disabled={busy}
                    onClick={verifyInTab}
                  >
                    Verify with Google in this tab
                  </button>
                )}
                <button
                  className="dm-action"
                  disabled={busy}
                  onClick={() => go(active ? "manage" : "unlock")}
                >
                  Cancel
                </button>
              </div>
            </>
          )}
          {screen === "replace" && (
            <KeySetup
              key="replace"
              replacing
              create
              busy={busy}
              enter={replaceKey}
              cancel={() => go(active ? "manage" : "unlock")}
            />
          )}
          {screen === "leave" && (
            <>
              <p>
                Some edits haven’t synced. Keep Daymark open until it reconnects, or download a
                backup from Settings. Discarding these edits cannot be undone.
              </p>
              <button className="btn primary" onClick={back}>
                Return to planner
              </button>
              <button
                className="dm-action dm-delete-link"
                disabled={busy}
                onClick={() => act(() => end({ discard: true, forget: true, broadcast: true }))}
              >
                Discard unsynced edits and sign out
              </button>
            </>
          )}
          {screen === "delete" && (
            <>
              <p>
                This permanently removes your encrypted planner and Daymark sign-in account. It
                leaves your Google account, guest plans and exported files alone. Save a backup
                first if you need one.
              </p>
              <label className="dm-access-input">
                Type DELETE to confirm
                <input
                  type="text"
                  value={phrase}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => type(e.target.value)}
                />
              </label>
              <div className="dm-access-stack">
                <button
                  disabled={busy || phrase !== "DELETE"}
                  className="btn dm-destructive"
                  onClick={erase}
                >
                  {verified.current
                    ? "Permanently delete my account"
                    : "Verify with Google and delete"}
                </button>
                {fallback && client?.redirect && (
                  <button
                    type="button"
                    className="dm-action"
                    disabled={busy}
                    onClick={verifyInTab}
                  >
                    Verify with Google in this tab
                  </button>
                )}
                <button
                  className="dm-action"
                  disabled={busy}
                  onClick={() =>
                    partial
                      ? cancel()
                      : go(active ? "manage" : connection?.row ? "unlock" : "create")
                  }
                >
                  {partial ? "Sign out" : "Cancel"}
                </button>
              </div>
            </>
          )}
          {screen === "removed" && (
            <>
              <p>
                Your Daymark planner and sign-in account have been removed. Clear site data on any
                other devices where you remembered a key.
              </p>
              <button className="btn primary" onClick={() => go("welcome")}>
                Done
              </button>
            </>
          )}
          {busy && screen !== "welcome" && (
            <p role="status" className="dm-small">
              Working…
            </p>
          )}
        </Frame>
      )}
    </>
  );
}
export default AccessApp;
