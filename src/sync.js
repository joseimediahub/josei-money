// The sync engine: keeps this device's copy and the cloud copy the same.
// It knows nothing about Supabase or the screen, so tests can run several pretend devices against a pretend cloud.
import { mergeLedgers, same } from './merge.js';

const DATA_KEY = 'josei-money-v1';
const META_KEY = 'josei-money-meta';   // { rev, dirty, acct, remoteAt, updatedAt, syncedAt }
const BASE_KEY = 'josei-money-base';   // the copy this device and the cloud last agreed on

/** True when nothing has been entered yet. An empty device never replaces data in the cloud. */
export const isBlank = d => !d || !['cashIn', 'toPay', 'equip', 'hold', 'setup', 'projects', 'pending', 'spend', 'inc', 'bills'].some(k => (d[k] || []).length);

export class SyncEngine {
  /**
   * storage: localStorage-like. onState(data): the data changed because of a sync.
   * remote: { acct(), peek(), get(), insert(data), update(data, ifUpdatedAt) }. get → {data, updated_at} or null;
   * insert/update → the new updated_at, or null when another device got there first.
   */
  constructor({ storage, remote, onState = () => {}, now = Date.now }) { Object.assign(this, { storage, remote, onState, now, running: null, again: false }); }

  read(k, d = null) { try { const v = this.storage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
  write(k, v) { try { this.storage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
  load() { return this.read(DATA_KEY); }
  meta() {
    const m = this.read(META_KEY, {}) || {};
    // Devices from before this version kept two times instead of a "has unsent changes" mark.
    if (m.dirty === undefined) m.dirty = (m.updatedAt || 0) > (m.syncedAt || 0);
    return m;
  }
  get dirty() { return this.meta().dirty; }

  /** Keep a change on this device, marked as not yet in the cloud. */
  save(state) {
    const ok = this.write(DATA_KEY, state), m = this.meta();
    return this.write(META_KEY, { ...m, rev: (m.rev || 0) + 1, dirty: true, updatedAt: this.now() }) && ok;
  }

  /** Send and fetch changes. Calls made while one is running wait for it, then go round once more. */
  sync() {
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => { do { this.again = false; await this.once(); } while (this.again); })().finally(() => { this.running = null; });
    return this.running;
  }

  async once() {
    const acct = this.remote.acct();
    for (let tries = 0; tries < 8; tries++) {
      const m = this.meta(), start = this.load(), known = m.acct === acct;
      const dirty = m.dirty || !!(m.acct && !known); // a different account: combine, never overwrite
      if (known && !dirty && m.remoteAt && (await this.remote.peek()) === m.remoteAt) { this.write(META_KEY, { ...this.meta(), syncedAt: this.now() }); return; }
      const cur = await this.remote.get();
      let base = known ? this.read(BASE_KEY) : null;
      if (!m.acct && cur && m.syncedAt && Date.parse(cur.updated_at) === m.syncedAt) base = cur.data;

      let next, at;
      if (!cur) {
        if (isBlank(start)) return;
        next = start; at = await this.remote.insert(next);
        if (!at) continue;
      } else {
        next = !dirty || (isBlank(start) && !base) ? cur.data : mergeLedgers(cur.data, start, base);
        at = cur.updated_at;
        if (!same(next, cur.data)) { at = await this.remote.update(next, cur.updated_at); if (!at) continue; }
      }

      // Something may have been logged while we waited for the internet: keep that too.
      const m2 = this.meta(), moved = (m2.rev || 0) !== (m.rev || 0), mine = this.load();
      const final = moved ? mergeLedgers(next, mine, start) : next;
      const left = moved && !same(final, next);
      if (!this.write(DATA_KEY, final) || !this.write(BASE_KEY, next)) throw new Error('This device is out of storage space');
      this.write(META_KEY, { ...m2, acct, remoteAt: at, dirty: left, syncedAt: this.now() });
      if (!same(final, mine)) this.onState(final);
      if (left) this.again = true;
      return;
    }
    throw new Error('Other devices kept saving at the same moment');
  }
}
export { DATA_KEY };
