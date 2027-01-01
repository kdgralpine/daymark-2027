import { entrySchema, key as idSchema, validRecord } from "../../daymark/lib/model";
import { mergeFields } from "../../daymark/lib/sync";
import { unseal } from "../../daymark/lib/vault.mjs";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const validId = (id) =>
  idSchema.safeParse(id).success && !["__proto__", "constructor", "prototype"].includes(id);
const check = (id, value) => {
  if (!validId(id)) throw Error("record");
  if (value === null) return null;
  const result = entrySchema.safeParse(value);
  if (
    !result.success ||
    result.data.id !== id ||
    !validRecord(result.data) ||
    Object.keys(value).some((k) => !Object.hasOwn(result.data, k))
  )
    throw Error("record");
  return result.data;
};
export function fromEntries(entries) {
  if (!Array.isArray(entries)) throw Error("record");
  const map = Object.create(null);
  for (const e of entries) {
    if (!e || Object.hasOwn(map, e.id)) throw Error("record");
    map[e.id] = check(e.id, e);
  }
  if (!map.prefs) throw Error("record");
  return map;
}

export async function readPlan(key, uid, row) {
  return fromEntries(await unseal(key, uid, row));
}

export function collect(pending, current, ops) {
  const next = Object.assign(Object.create(null), pending);
  for (const { id, value } of ops) {
    const old = next[id];
    next[id] = {
      base: old ? old.base : current[id] || null,
      value: check(id, value),
      alternative: old?.alternative ?? crypto.randomUUID(),
    };
    if (id === "prefs" && !value) throw Error("record");
  }
  return next;
}

const collides = (base, local, other) => {
  if (!base) return true;
  for (const name of ["title", "notes", "body", "text", "steps", "location", "description"]) {
    if (
      !same(base[name], local[name]) &&
      !same(base[name], other[name]) &&
      !same(local[name], other[name])
    )
      return true;
  }
  return false;
};

export function mergePlan(current, pending) {
  const records = Object.assign(Object.create(null), current);
  const moved = Object.create(null);
  let recovered = false;
  for (const [id, edit] of Object.entries(pending)) {
    const base = check(id, edit.base);
    const local = check(id, edit.value);
    const other = records[id] || null;
    if (same(local, other) || same(local, base)) continue;
    const conflict = !same(base, other);
    const eligible = (value) => value && value.kind !== "prefs" && value.kind !== "list";
    const rescue = (value) => {
      const alt = edit.alternative;
      if (!validId(alt) || alt === id) throw Error("record");
      const copy = check(alt, { ...value, id: alt });
      if (records[alt] && !same(copy, records[alt])) throw Error("record");
      records[alt] = copy;
      recovered = true;
    };
    if (!local) {
      // A conflicting removal must not silently discard someone else's text edit.
      if (conflict && eligible(other)) rescue(other);
      delete records[id];
    } else if (conflict && !other && base) {
      if (eligible(local)) {
        rescue(local);
        moved[id] = edit.alternative;
      }
    } else {
      if (conflict && eligible(other) && collides(base, local, other)) rescue(other);
      records[id] = check(id, mergeFields(base, local, other));
    }
  }
  if (!records.prefs) throw Error("record");
  return { records, moved, recovered };
}

// A user can continue typing while the transaction is in flight. Only clear
// acknowledged operations and carry later keystrokes onto the merged record.
export function afterCommit(pending, sent, { records, moved }) {
  const remaining = Object.create(null);
  for (const [id, edit] of Object.entries(pending)) {
    if (sent[id] === edit) continue;
    if (!sent[id]) {
      remaining[id] = edit;
      continue;
    }
    const target = moved[id] || id;
    const base = records[target] || null;
    const previous = sent[id].value;
    const value = mergeFields(previous, edit.value, base);
    if (!same(base, value))
      remaining[target] = {
        base,
        value: value ? check(target, { ...value, id: target }) : null,
        alternative: crypto.randomUUID(),
      };
  }
  return remaining;
}
