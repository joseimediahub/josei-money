import { describe, it, expect } from 'vitest';
import { mergeLedgers } from '../src/merge.js';
import { parseAlerts } from '../src/parse.js';

const momoOut = 'Payment made for GHS 85.00 to SHELL BOLGA FUEL. Current Balance: GHS 1,165.50. Available Balance: GHS 1,165.50. Reference: fuel. Transaction ID: 51234567890. Fee charged: GHS 0.00 Tax charged: GHS 0.85.';
const access = 'Debit Alert! Acct: 10230****5678 Amt: GHS 1,200.00 DR Desc: POS PURCHASE GAME BOLGA Date: 30-11-2026 Avail Bal: GHS 8,450.20';

describe('same alert on several devices', () => {
  it('gets the same fingerprint wherever it is read', () => {
    const [a] = parseAlerts(momoOut, { today: '2026-12-01' });
    const [b] = parseAlerts(' ' + momoOut.replace(/ /g, '  ') + ' ', { today: '2026-12-01' });
    expect(a.key).toBe(b.key);
  });
  it('counts an alert forwarded twice in one batch only once', () => {
    const r = parseAlerts(momoOut + '\n\n' + access + '\n\n' + momoOut, { today: '2026-12-01' });
    expect(r.map(x => x.dup)).toEqual([false, false, true]);
  });
});

describe('mergeLedgers', () => {
  const base = { goal: 100, spend: [{ id: 'a', amt: 10 }], inc: [], cashIn: [], seen: [], del: [] };

  it('keeps what each phone added', () => {
    const phone1 = { ...base, spend: [...base.spend, { id: 'p1', amt: 20 }] };
    const phone2 = { ...base, spend: [...base.spend, { id: 'p2', amt: 30 }] };
    expect(mergeLedgers(phone1, phone2).spend.map(x => x.id).sort()).toEqual(['a', 'p1', 'p2']);
  });
  it('keeps one copy when two phones logged the same alert', () => {
    const phone1 = { ...base, spend: [...base.spend, { id: 'x1', k: 'abc', amt: 85 }], seen: ['abc'] };
    const phone2 = { ...base, spend: [...base.spend, { id: 'x2', k: 'abc', amt: 85 }], seen: ['abc'] };
    const m = mergeLedgers(phone1, phone2);
    expect(m.spend.filter(x => x.k === 'abc')).toHaveLength(1);
    expect(m.seen).toEqual(['abc']);
  });
  it('does not bring back something deleted on another device', () => {
    const tablet = { ...base, spend: [], del: ['spend:a'] };
    const phone = { ...base, spend: [...base.spend, { id: 'n', amt: 5 }] };
    expect(mergeLedgers(tablet, phone).spend.map(x => x.id)).toEqual(['n']);
  });
  it("uses this device's edit and settings", () => {
    const cloud = { ...base, goal: 100 };
    const mine = { ...base, goal: 200, spend: [{ id: 'a', amt: 15 }] };
    const m = mergeLedgers(cloud, mine);
    expect(m.goal).toBe(200);
    expect(m.spend).toEqual([{ id: 'a', amt: 15 }]);
  });
});
