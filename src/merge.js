/**
 * Combine two copies of the money data (e.g. two phones that both logged
 * things before syncing). Nothing is lost and nothing is counted twice:
 * - every list item is kept once, by its id (this device's edit wins);
 * - items logged from the same bank/MoMo alert (same `k` fingerprint) are kept once,
 *   even if two devices each logged it with a different id;
 * - items deleted on either device stay deleted (`del` holds "list:id" marks);
 * - settings (goal, limits, balances) come from this device, the latest change.
 */
const isList = a => Array.isArray(a) && a.every(x => x && typeof x === 'object' && 'id' in x);

export function mergeLedgers(remote, local) {
  if (!remote || typeof remote !== 'object') return local;
  if (!local || typeof local !== 'object') return remote;
  const out = { ...remote, ...local };
  const del = new Set([...(remote.del || []), ...(local.del || [])]);
  out.del = [...del].slice(-2000);
  out.seen = [...new Set([...(remote.seen || []), ...(local.seen || [])])].slice(-600);
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    if (k === 'seen' || k === 'del') continue;
    const r = remote[k], l = local[k];
    if ((r !== undefined && !isList(r)) || (l !== undefined && !isList(l))) continue;
    const mine = new Map((l || []).map(x => [String(x.id), x]));
    const keep = new Map(), prints = new Set();
    const add = x => {
      const id = String(x.id);
      if (keep.has(id) || del.has(k + ':' + id)) return;
      if (x.k) { if (prints.has(x.k)) return; prints.add(x.k); }
      keep.set(id, x);
    };
    (r || []).forEach(x => add(mine.get(String(x.id)) || x));
    (l || []).forEach(add);
    out[k] = [...keep.values()];
  }
  return out;
}

/** "list:id" for every item, so deletions can be noted. */
export function itemIds(d) {
  const s = new Set();
  for (const k of Object.keys(d || {})) if (k !== 'seen' && k !== 'del' && isList(d[k])) d[k].forEach(x => s.add(k + ':' + x.id));
  return s;
}
