import {
  browserSessionPersistence,
  inMemoryPersistence,
  OperationType,
  setPersistence,
  signOut,
} from "firebase/auth";

const marker = "daymark.google.return";
export const hasRedirect = () => sessionStorage.getItem(marker) !== null;

// Only the Google redirect may use session persistence. A verification
// challenge holds the expected account and vault, never a key or DELETE input.
export async function beginRedirect(auth, verify, start) {
  if (verify && auth.currentUser !== verify.user) throw Error("identity");
  if (!verify) await signOut(auth);
  const request = verify
    ? { uid: verify.user.uid, action: verify.action, vault: verify.vault, started: Date.now() }
    : null;
  sessionStorage.setItem(marker, JSON.stringify(request));
  try {
    await setPersistence(auth, browserSessionPersistence);
    await start();
  } catch (error) {
    sessionStorage.removeItem(marker);
    await setPersistence(auth, inMemoryPersistence);
    throw error;
  }
}

export function checkReturn(request, result, currentUser, now = Date.now()) {
  if (!result) throw Error("auth/popup-closed-by-user");
  if (!currentUser || currentUser !== result.user) throw Error("identity");
  if (request === null && result.operationType === OperationType.SIGN_IN) return { result };
  if (
    !request ||
    result.operationType !== OperationType.REAUTHENTICATE ||
    result.user.uid !== request.uid ||
    !["delete", "replace"].includes(request.action) ||
    (request.action === "replace" && !request.vault) ||
    typeof request.vault !== "string" ||
    (request.vault !== "" && !/^[0-9a-f]{32}$/.test(request.vault)) ||
    !Number.isSafeInteger(request.started) ||
    request.started > now ||
    now - request.started > 5 * 60 * 1000
  )
    throw Error("identity");
  return { result, action: request.action, verifiedVault: request.vault };
}

export async function finishRedirect(auth, resume) {
  const raw = sessionStorage.getItem(marker);
  sessionStorage.removeItem(marker);
  try {
    const request = JSON.parse(raw);
    const result = await resume();
    return checkReturn(request, result, auth.currentUser);
  } catch (error) {
    await signOut(auth);
    throw error;
  } finally {
    await setPersistence(auth, inMemoryPersistence);
  }
}
