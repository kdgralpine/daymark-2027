import { test } from "node:test";
import assert from "node:assert/strict";
import { OperationType } from "firebase/auth";
import { checkReturn } from "../src/redirect.mjs";

const now = 1_800_000_000_000;
const user = { uid: "first" };
const request = { uid: user.uid, action: "delete", vault: "e".repeat(32), started: now - 3000 };
const result = { user, operationType: OperationType.REAUTHENTICATE };
const login = { user, operationType: OperationType.SIGN_IN };
test("An ordinary sign-in never authorizes a deletion confirmation", () => {
  assert.deepEqual(checkReturn(null, login, user), { result: login });
  assert.throws(() => checkReturn(request, login, user, now));
  assert.throws(() => checkReturn(null, result, user, now));
  assert.throws(() => checkReturn(request, null, user, now));
});
test("Only a recent matching reauthentication can reopen the final confirmation", () => {
  assert.equal(checkReturn(request, result, user, now).verifiedVault, request.vault);
  assert.equal(checkReturn({ ...request, vault: "" }, result, user, now).verifiedVault, "");
  assert.equal(
    checkReturn({ ...request, action: "replace" }, result, user, now).action,
    "replace",
  );
  for (const fields of [
    { action: "other" },
    { action: "replace", vault: "" },
    { uid: "someone-else" },
    { vault: 1 },
    { vault: "invalid" },
    { started: now + 1 },
    { started: now - 300001 },
    { started: "not a time" },
  ])
    assert.throws(() => checkReturn({ ...request, ...fields }, result, user, now));
  assert.throws(() => checkReturn(request, result, null, now));
  assert.throws(() => checkReturn(request, result, { ...user }, now));
  assert.throws(() =>
    checkReturn(request, { ...result, operationType: OperationType.LINK }, user, now),
  );
});
