import { getAdditionalUserInfo, deleteUser, signOut } from "firebase/auth";

export async function validate(result) {
  const { user } = result;
  const token = await user.getIdTokenResult();
  const email = token.claims.email;
  if (
    token.signInProvider === "google.com" &&
    token.claims.email_verified === true &&
    typeof email === "string" &&
    /^[^@\s]+@gmail[.]com$/.test(email) &&
    user.email === email &&
    user.emailVerified
  )
    return user;

  // Provider identities are minted before Firebase can tell the browser which
  // domain signed in. Never remove a pre-existing identity or rely on this UI
  // check for access. The database independently verifies these token claims.
  if (getAdditionalUserInfo(result)?.isNewUser) await deleteUser(user).catch(() => {});
  await signOut(user.auth);
  throw Error("gmail");
}

export function describeError(error) {
  const code = error?.code || error?.message;
  switch (code) {
    case "gmail":
      return "Choose a verified personal @gmail.com address. School and work domains are unavailable.";
    case "key-format":
      return "Enter the complete recovery key, including DM1- at the start.";
    case "unlock":
      return "That key didn’t open this planner. Check the Gmail address and key. No data changed.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in was canceled. You can try again.";
    case "auth/popup-blocked":
      return "Your browser blocked the sign-in window. Allow pop-ups or use the same tab.";
    case "auth/user-mismatch":
    case "identity":
      return "Choose the same Gmail account to continue.";
    case "replaced":
      return "This planner was deleted or its recovery key changed on another device. Sign in again to continue.";
    case "session-ended":
      return "This session ended. Sign in again with Google and use your latest recovery key.";
    case "exists":
      return "Another device finished setup first. Sign in again and use the key you saved there.";
    case "record":
    case "metadata":
      return "Daymark couldn’t verify the saved plan. Update Daymark before trying again.";
    case "draft":
      return "An encrypted draft couldn’t be verified. Its original copy is still on this device.";
    case "storage":
      return "This browser couldn’t save the unlock key. Try again without remembering the key.";
    case "too-large":
      return "This planner is above the sync limit. Download a backup and reduce large imports.";
    case "auth/requires-recent-login":
    case "permission-denied":
      return "Access was refused. Sign in with Google again and retry within five minutes.";
    case "auth/too-many-requests":
    case "resource-exhausted":
      return "Daymark has reached a temporary limit. Try again later.";
    case "auth/network-request-failed":
    case "unavailable":
      return "Connect to the internet to open your private planner.";
    case "browser-required":
      return "Google requires a browser for this app. Choose Open in browser to access your planner.";
    case "desktop-unavailable":
      return "Windows couldn’t finish Google sign-in. Try again or choose Open in browser.";
    case "auth/invalid-credential":
      return "Google couldn’t verify this app’s sign-in. Try the Daymark website in your browser.";
    case "auth/unauthorized-domain":
    case "auth/operation-not-allowed":
    case "setup":
      return "Google sign-in is unavailable here. You can still use Daymark on this device.";
    case "partial":
      return "Your saved planner has been removed. Retry deletion to finish removing the sign-in account.";
    default:
      return "Daymark couldn’t finish that step. Check your connection and try again.";
  }
}
