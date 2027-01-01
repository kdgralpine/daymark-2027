import { initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getRedirectResult,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from "firebase/auth";
import { initializeFirestore, memoryLocalCache, setLogLevel } from "firebase/firestore";
import { windowsApp } from "../../daymark/lib/platform";

const config = __DAYMARK_FIREBASE__;
const redirectMarker = "daymark.google.return";
let instance;
const google = () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
};
async function desktop() {
  const idToken = await window.daymarkLogin?.google();
  if (!idToken) throw Error("auth/popup-closed-by-user");
  return GoogleAuthProvider.credential(idToken);
}
export function runtime() {
  if (instance) return instance;
  if (
    !config ||
    !crypto.subtle ||
    !window.isSecureContext ||
    (!windowsApp && location.origin !== "https://" + config.authDomain) ||
    (windowsApp && (location.protocol !== "daymark:" || location.host !== "planner"))
  )
    throw Error("setup");
  setLogLevel("silent");
  const app = initializeApp(config);
  const returning = !windowsApp && sessionStorage.getItem(redirectMarker) === "1";
  const auth = initializeAuth(app, {
    persistence: returning ? browserSessionPersistence : inMemoryPersistence,
    ...(!windowsApp ? { popupRedirectResolver: browserPopupRedirectResolver } : {}),
  });
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  instance = {
    auth,
    db,
    login: windowsApp
      ? async () => signInWithCredential(auth, await desktop())
      : () => signInWithPopup(auth, google()),
    fresh: windowsApp
      ? async (user) => reauthenticateWithCredential(user, await desktop())
      : (user) => reauthenticateWithPopup(user, google()),
    redirect: windowsApp
      ? null
      : async () => {
          await signOut(auth);
          sessionStorage.setItem(redirectMarker, "1");
          await setPersistence(auth, browserSessionPersistence);
          try {
            await signInWithRedirect(auth, google());
          } catch (error) {
            sessionStorage.removeItem(redirectMarker);
            await setPersistence(auth, inMemoryPersistence);
            throw error;
          }
        },
    returning: returning
      ? async () => {
          sessionStorage.removeItem(redirectMarker);
          try {
            return await getRedirectResult(auth);
          } finally {
            await setPersistence(auth, inMemoryPersistence);
          }
        }
      : null,
  };
  return instance;
}
