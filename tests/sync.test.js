import { describe, it, expect } from 'vitest';
import { SyncEngine } from '../src/sync.js';

const bill = (name, total, paid) => ({ id: name, name, total, paid, note: '' });
const start = () => ({ goal: 150000, budgets: {}, spend: [{ id: 's1', amt: 50 }], inc: [], cashIn: [], seen: [], del: [],
  toPay: [bill('Gafaru', 6000, 0), bill('Essel', 10000, 6000), bill('Drone', 13000, 0)] });
const copy = x => JSON.parse(JSON.stringify(x));

function cloud(data) {
  let n = 1000; const stamp = () => new Date(++n * 1000).toISOString();
  const c = { row: data ? { data: copy(data), updated_at: stamp() } : null, down: false, saves: 0, before: null };
  const go = async () => { if (c.before) { const f = c.before; c.before = null; await f(); } if (c.down) throw new Error('Failed to fetch'); };
  c.remote = (acct = 'new|george') => ({
    acct: () => acct,
    peek: async () => { await go(); return c.row && c.row.updated_at; },
    get: async () => { await go(); return c.row && copy(c.row); },
    insert: async d => { await go(); if (c.row) return null; c.saves++; c.row = { data: copy(d), updated_at: stamp() }; return c.row.updated_at; },
    update: async (d, was) => { await go(); if (!c.row || c.row.updated_at !== was) return null; c.saves++; c.row = { data: copy(d), updated_at: stamp() }; return c.row.updated_at; },
  });
  return c;
}
function device(c, saved = {}, acct) {
  const box = new Map(Object.entries(saved).map(([k, v]) => [k, JSON.stringify(v)])), d = { shown: null };
  d.engine = new SyncEngine({ storage: { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }, remote: c.remote(acct), onState: s => { d.shown = s; } });
  d.sync = () => d.engine.sync(); d.data = () => d.engine.load();
  d.edit = f => { const s = copy(d.data()); f(s); d.engine.save(s); };
  d.pay = (name, paid) => d.edit(s => { s.toPay.find(x => x.id === name).paid = paid; });
  d.paid = name => d.data().toPay.find(x => x.id === name).paid;
  return d;
}
const paidInCloud = (c, name) => c.row.data.toPay.find(x => x.id === name).paid;

describe('two devices', () => {
  it("a phone with an old copy does not undo what was paid on the PC", async () => {
    const c = cloud(start()), pc = device(c), phone = device(c);
    await pc.sync(); await phone.sync();
    pc.pay('Gafaru', 6000); pc.pay('Essel', 10000); await pc.sync();
    phone.edit(s => s.spend.push({ id: 's2', amt: 20 })); await phone.sync(); // had not fetched the PC's changes yet
    expect([paidInCloud(c, 'Gafaru'), paidInCloud(c, 'Essel')]).toEqual([6000, 10000]);
    expect([phone.paid('Gafaru'), phone.shown.spend.length]).toEqual([6000, 2]);
    await pc.sync();
    expect(pc.data()).toEqual(phone.data());
  });
  it('both editing different fields of one entry keeps both', async () => {
    const c = cloud(start()), a = device(c), b = device(c); await a.sync(); await b.sync();
    a.pay('Drone', 12700); b.edit(s => { s.toPay[2].note = 'last part'; });
    await a.sync(); await b.sync(); await a.sync();
    for (const d of [a, b]) expect(d.data().toPay[2]).toMatchObject({ paid: 12700, note: 'last part' });
  });
  it('a setting changed on one device reaches the other', async () => {
    const c = cloud(start()), a = device(c), b = device(c); await a.sync(); await b.sync();
    a.edit(s => { s.goal = 200000; }); await a.sync();
    b.edit(s => s.spend.push({ id: 'n', amt: 1 })); await b.sync();
    expect([c.row.data.goal, b.data().goal]).toEqual([200000, 200000]);
  });
  it('a deleted entry stays deleted, and undoing the delete brings it back everywhere', async () => {
    const c = cloud(start()), a = device(c), b = device(c); await a.sync(); await b.sync();
    const before = copy(a.data());
    a.edit(s => { s.spend = []; s.del = ['spend:s1']; }); await a.sync(); await b.sync();
    expect(b.data().spend).toEqual([]);
    a.engine.save(before); await a.sync(); await b.sync();
    expect(b.data().spend).toHaveLength(1);
  });
  it('saving at the same moment loses nothing', async () => {
    const c = cloud(start()), a = device(c), b = device(c); await a.sync(); await b.sync();
    a.pay('Gafaru', 6000); b.pay('Drone', 12700);
    await Promise.all([a.sync(), b.sync()]); await a.sync(); await b.sync();
    expect([paidInCloud(c, 'Gafaru'), paidInCloud(c, 'Drone')]).toEqual([6000, 12700]);
    expect(a.data()).toEqual(b.data());
  });
});

describe('one device', () => {
  it('an empty device loads the cloud copy and never wipes it, even after changing a setting', async () => {
    const c = cloud(start()), pc = device(c);
    pc.engine.save({ goal: 100000, spend: [], toPay: [], cashIn: [] }); await pc.sync();
    expect([pc.data().toPay.length, c.row.data.goal, c.saves]).toEqual([3, 150000, 0]);
  });
  it('keeps changes while the cloud is down and sends them when it is back', async () => {
    const c = cloud(start()), a = device(c); await a.sync();
    c.down = true; a.pay('Gafaru', 6000);
    await expect(a.sync()).rejects.toThrow(); expect([a.engine.dirty, a.paid('Gafaru')]).toEqual([true, 6000]);
    c.down = false; await a.sync(); expect([paidInCloud(c, 'Gafaru'), a.engine.dirty]).toEqual([6000, false]);
  });
  it('keeps something logged while a sync is on its way', async () => {
    const c = cloud(start()), a = device(c); await a.sync(); a.pay('Gafaru', 6000);
    c.before = async () => a.edit(s => s.spend.push({ id: 'mid', amt: 9 }));
    await a.sync(); expect(c.row.data.spend.map(x => x.id)).toEqual(['s1', 'mid']); expect(paidInCloud(c, 'Gafaru')).toBe(6000);
  });
  it('sends nothing when nothing changed', async () => {
    const c = cloud(start()), a = device(c); await a.sync(); await a.sync(); expect(c.saves).toBe(0);
  });
  it('the first upload works on a brand new account', async () => {
    const c = cloud(null), a = device(c); a.engine.save(start()); await a.sync(); expect(c.row.data.toPay).toHaveLength(3);
  });
});

describe('devices updating from the old version', () => {
  const paidUp = () => { const s = start(); s.toPay[0].paid = 6000; s.toPay[1].paid = 10000; return s; };
  it('unsent To pay changes on the PC reach the cloud', async () => {
    const c = cloud(start()), at = Date.parse(c.row.updated_at);
    const pc = device(c, { 'josei-money-v1': paidUp(), 'josei-money-meta': { updatedAt: at + 5000, syncedAt: at } });
    await pc.sync(); expect([paidInCloud(c, 'Gafaru'), paidInCloud(c, 'Essel')]).toEqual([6000, 10000]);
  });
  it('and an old copy with its own unsent changes does not take them back', async () => {
    const c = cloud(paidUp()), old = start(); old.spend.push({ id: 'x', amt: 3 });
    const phone = device(c, { 'josei-money-v1': old, 'josei-money-meta': { updatedAt: 9e12, syncedAt: 1 } });
    await phone.sync(); expect(paidInCloud(c, 'Gafaru')).toBe(6000); expect(c.row.data.spend).toHaveLength(2);
  });
  it('moving to another account combines instead of overwriting', async () => {
    const c1 = cloud(start()), c2 = cloud(start()); c2.row.data.spend.push({ id: 'z', amt: 4 });
    const a = device(c1, {}, 'old|g'); await a.sync(); a.engine.remote = c2.remote('new|g'); a.pay('Drone', 12700); await a.sync();
    expect(paidInCloud(c2, 'Drone')).toBe(12700); expect(c2.row.data.spend).toHaveLength(2);
  });
});
