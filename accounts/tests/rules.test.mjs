import { after, before, test } from "node:test";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from "@firebase/rules-unit-testing";
import {
  doc,
  collection,
  setDoc,
  deleteDoc,
  getDocs,
  getDoc,
  serverTimestamp,
  Bytes,
  Timestamp,
  setLogLevel,
} from "firebase/firestore";

setLogLevel("silent");
const endpoint = "127.0.0.1:18081";
const claims = {
  email: "synthetic@gmail.com",
  email_verified: true,
  firebase: { sign_in_provider: "google.com", identities: { "google.com": ["test-account"] } },
};
const now = () => Math.floor(Date.now() / 1000);
let env;
const db = (name, extra = {}) =>
  env.authenticatedContext(name, { ...claims, auth_time: now(), ...extra }).firestore();
const record = (who, id = "test-a") => doc(who, "plans", id);
const v = (revision = 1, overrides = {}) => ({
  version: 1,
  vault: "a".repeat(32),
  revision,
  nonce: Bytes.fromUint8Array(randomBytes(12)),
  sealed: Bytes.fromUint8Array(randomBytes(50)),
  changedAt: serverTimestamp(),
  ...overrides,
});
before(async () => {
  if (process.env.FIRESTORE_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST !== endpoint)
    throw Error("Local emulator required");
  env = await initializeTestEnvironment({
    projectId: "demo-daymark-sync",
    firestore: {
      host: "127.0.0.1",
      port: 18081,
      rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8"),
    },
  });
  await env.clearFirestore();
});
after(async () => env?.cleanup());

test("Verified personal Gmail can read its own single document and make versioned changes", async () => {
  const own = record(db("test-a"));
  await assertSucceeds(setDoc(own, v()));
  assert.equal((await assertSucceeds(getDoc(own))).data().revision, 1);
  await assertSucceeds(setDoc(own, v(2)));
});
test("Different account, signed-out, unverified, Workspace, email password and custom clients are refused", async () => {
  const refused = [
    env.unauthenticatedContext().firestore(),
    db("test-b"),
    db("test-a", { email_verified: false }),
    db("test-a", { email: "synthetic@company.example" }),
    db("test-a", { email: "test@gmail.com.invalid" }),
    db("test-a", { email: "someone@gmailxcom" }),
    db("test-a", { email: "one@two@gmail.com" }),
    ...["password", "anonymous", "custom", "github.com"].map((provider) =>
      db("test-a", { firebase: { sign_in_provider: provider } }),
    ),
  ];
  for (const account of refused) {
    const row = record(account);
    await assertFails(getDoc(row));
    await assertFails(setDoc(row, v(3)));
    await assertFails(deleteDoc(row));
  }
  const a = db("test-a");
  await assertFails(setDoc(record(a, "test-b"), v()));
  await assertFails(getDocs(collection(a, "plans")));
  await assertFails(setDoc(doc(a, "plans/test-a/items/child"), v()));
  await assertFails(setDoc(doc(a, "other/test-a"), v()));
  assert.equal((await getDoc(record(a))).data().revision, 2);
});
test("Reject extra fields, bad types, repeated nonces, invalid versions, replay, mixed vaults and oversized values", async () => {
  const own = record(db("test-a"));
  const nonce = (await getDoc(own)).data().nonce;
  for (const data of [
    v(2),
    v(4),
    v(3, { title: "excluded" }),
    v(3, { version: 2 }),
    v(3, { vault: "b".repeat(32) }),
    v(3, { nonce }),
    v(3, { nonce: Bytes.fromUint8Array(new Uint8Array(11)) }),
    v(3, { sealed: "plain text" }),
    v(3, { changedAt: Timestamp.fromMillis(1) }),
    v(3, { sealed: Bytes.fromUint8Array(new Uint8Array(921601)) }),
  ])
    await assertFails(setDoc(own, data));
  await assertSucceeds(setDoc(own, v(3)));
});
test("Creating or deleting needs a fresh Google login, and deletion cannot be undone by a stale client", async () => {
  const old = db("test-a", { auth_time: now() - 700 });
  await assertFails(deleteDoc(record(old)));
  const b = db("test-b", { auth_time: now() - 700 });
  await assertFails(setDoc(record(b, "test-b"), v()));
  const own = record(db("test-a"));
  await assertSucceeds(deleteDoc(own));
  await assertFails(setDoc(own, v(4)));
  assert.equal((await getDoc(own)).exists(), false);
});

test("Only a fresh, explicit key replacement can move the planner to a new generation", async () => {
  const id = "rotate-test";
  const start = record(db(id), id);
  const stale = record(db(id, { auth_time: now() - 600 }), id);
  const before = record(db(id, { auth_time: now() - 10 }), id);
  const newVault = "d".repeat(32);
  const change = () => v(2, { vault: newVault, keyChangedAt: serverTimestamp() });
  await assertFails(setDoc(start, v(1, { keyChangedAt: serverTimestamp() })));
  await assertSucceeds(setDoc(start, v()));
  await assertSucceeds(getDoc(before));
  await assertFails(setDoc(stale, change()));
  await assertFails(setDoc(record(db("another-user"), id), change()));
  await assertFails(setDoc(start, v(2, { keyChangedAt: serverTimestamp() })));
  await assertFails(
    setDoc(start, v(2, { vault: newVault, keyChangedAt: Timestamp.fromMillis(1) })),
  );
  await assertFails(setDoc(start, v(2, { vault: newVault })));
  await assertSucceeds(setDoc(start, change()));
  const current = record(db(id), id);
  const updated = (await assertSucceeds(getDoc(current))).data();
  assert.equal(updated.vault, newVault);
  const edit = () => v(3, { vault: newVault, keyChangedAt: updated.keyChangedAt });
  await assertFails(getDoc(before));
  await assertFails(setDoc(before, edit()));
  await assertFails(
    setDoc(before, v(3, { vault: "b".repeat(32), keyChangedAt: serverTimestamp() })),
  );
  await assertFails(deleteDoc(before));
  await assertFails(setDoc(current, v(3, { vault: newVault })));
  await assertFails(
    setDoc(current, v(3, { vault: newVault, keyChangedAt: Timestamp.fromMillis(1) })),
  );
  await assertSucceeds(setDoc(current, edit()));
  await assertSucceeds(deleteDoc(current));
});
