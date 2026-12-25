/**
 * Combine two copies of the money data. `base` is the copy both devices last agreed on
 * (kept on each device after every sync), so we can tell WHO changed something:
 * - only one side changed an entry or setting: that change is kept, whichever device it came from;
 * - both changed the same entry: combined field by field, and this device wins a true clash;
 * - an entry in `base` that is missing on either side was deleted there, and stays deleted;
 * - entries logged from the same bank/MoMo alert (same `k` fingerprint) are kept once.
 * Without a base (first sync on a device) both sets are kept, and an empty value never replaces a filled one.
 */
const isList = a => Array.isArray(a) && a.every(x => x && typeof x === 'object' && 'id' in x);
const isObj = a => !!a && typeof a === 'object' && !Array.isArray(a);

/** Same content, whatever order the keys are in (the database reorders them). */
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
  return ka.length === kb.length && ka.every(k => same(a[k], b[k]));
}

function mergeValue(b, r, l) {
  if (same(r, l)) return l;
  if (same(l, b)) return r;
  if (same(r, b)) return l;
  if (isObj(r) && isObj(l)) {
    const out = {};
    for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
      const v = mergeValue(isObj(b) ? b[k] : undefined, r[k], l[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return b === undefined && !l ? r : l;
}

/** Marks/fingerprints: everything on either side, except what one side took away since the base. */
const mergeSet = (b, r, l) => {
  const R = new Set(r || []), L = new Set(l || []), B = new Set(b || []);
  return [...new Set([...R, ...L])].filter(x => !B.has(x) || (R.has(x) && L.has(x)));
};

export function mergeLedgers(remote, local, base) {
  if (!isObj(remote)) return local;
  if (!isObj(local)) return remote;
  const b = isObj(base) ? base : null, out = {};
  out.del = mergeSet(b && b.del, remote.del, local.del).slice(-2000);
  out.seen = [...new Set([...(remote.seen || []), ...(local.seen || [])])].slice(-600);
  const del = new Set(out.del);
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    if (k === 'seen' || k === 'del') continue;
    const r = remote[k], l = local[k];
    if ((r !== undefined && !isList(r)) || (l !== undefined && !isList(l))) { out[k] = mergeValue(b ? b[k] : undefined, r, l); continue; }
    const byId = a => new Map((a || []).map(x => [String(x.id), x]));
    const R = byId(r), L = byId(l), B = byId(b && b[k]), prints = new Set();
    out[k] = [];
    for (const id of new Set([...R.keys(), ...L.keys()])) {
      const x = R.get(id), y = L.get(id), was = B.get(id);
      if (del.has(k + ':' + id) || (was && (!x || !y))) continue;
      const item = x && y ? mergeValue(was, x, y) : x || y;
      // First sync only: with no history to go by, the larger amount paid is the later one.
      if (k === 'toPay' && x && y && !was) item.paid = Math.max(+x.paid || 0, +y.paid || 0);
      if (item.k) { if (prints.has(item.k)) continue; prints.add(item.k); }
      out[k].push(item);
    }
  }
  return out;
}

/** "list:id" for every item, so deletions can be noted. */
export function itemIds(d) {
  const s = new Set();
  for (const k of Object.keys(d || {})) if (k !== 'seen' && k !== 'del' && isList(d[k])) d[k].forEach(x => s.add(k + ':' + x.id));
  return s;
}
