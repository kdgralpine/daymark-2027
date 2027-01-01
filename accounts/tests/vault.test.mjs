import { test } from "node:test";
import assert from "node:assert/strict";
import { readKey, newRecoveryKey, vaultId, seal, unseal } from "../../daymark/lib/vault.mjs";

test("A saved key opens the same account on another device without a plaintext planner record", async () => {
  const uid = "example-account";
  const recovery = newRecoveryKey();
  const key = await readKey(recovery);
  const other = await readKey("  " + recovery + "\n");
  const vault = vaultId();
  const entries = [{ id: "example", title: "Example note for a class 🏔️" }];
  const first = await seal(key, uid, vault, 1, entries);
  const second = await seal(other, uid, vault, 2, entries);
  assert.deepEqual(await unseal(other, uid, first), entries);
  assert.deepEqual(await unseal(key, uid, second), entries);
  assert.equal(key.extractable, false);
  assert.equal(JSON.stringify(first).includes(recovery), false);
  assert.equal(new TextDecoder().decode(first.sealed).includes("Example note"), false);
  assert.notDeepEqual(first.nonce, second.nonce);
  assert.deepEqual(Object.keys(first).sort(), [
    "nonce",
    "revision",
    "sealed",
    "vault",
    "version",
  ]);
});
test("A mismatched key, account, vault, revision, purpose or malformed envelope never opens a plan", async () => {
  const uid = "example-account";
  const key = await readKey(newRecoveryKey());
  const first = await seal(key, uid, vaultId(), 4, []);
  await assert.rejects(unseal(key, "other", first));
  await assert.rejects(unseal(await readKey(newRecoveryKey()), uid, first));
  await assert.rejects(unseal(key, uid, first, "outbox"));
  const damaged = first.sealed.slice();
  damaged[0] ^= 1;
  for (const change of [
    { version: 2 },
    { revision: 3 },
    { revision: 0 },
    { vault: vaultId() },
    { sealed: damaged },
    { nonce: new Uint8Array(7) },
  ]) {
    await assert.rejects(unseal(key, uid, { ...first, ...change }));
  }
  for (const code of ["", "not-a-key", newRecoveryKey() + "a", "DM1-" + "!".repeat(43)]) {
    await assert.rejects(readKey(code), /key-format/);
  }
});
test("Local encrypted drafts and size limits", async () => {
  const key = await readKey(newRecoveryKey());
  const payload = { edits: [{ id: "flight", value: null }] };
  const result = await seal(key, "account", vaultId(), 3, payload, "draft:1");
  assert.deepEqual(await unseal(key, "account", result, "draft:1"), payload);
  await assert.rejects(unseal(key, "account", result, "draft:2"));
  await assert.rejects(
    seal(key, "account", vaultId(), 1, "f".repeat(13 * 1024 * 1024)),
    /too-large/,
  );
});
