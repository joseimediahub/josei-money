import { describe, it, expect } from 'vitest';
import { billRows, billSummary, dueDate } from '../src/bills.js';
import { guessCat } from '../src/parse.js';

const TODAY = '2026-12-10';
const ecg = { id: 'e', name: 'ECG light', cat: 'utilities', amt: 300, due: 12, match: 'ecg, prepaid' };
const dstv = { id: 'd', name: 'DStv', cat: 'subs', amt: 200, due: 5, match: 'dstv' };
const rent = { id: 'r', name: 'Rent', cat: 'bills', amt: 1500, due: 31, match: 'rent' };

describe('bills', () => {
  it('uses the last day when the month is short', () => {
    expect(dueDate(rent, '2027-02')).toBe('2027-02-28');
  });
  it('shows due soon, overdue and upcoming', () => {
    const r = billRows([ecg, dstv, rent], '2026-12', [], TODAY);
    expect(r.map(x => x.state)).toEqual(['soon', 'overdue', 'upcoming']);
  });
  it('ticks a bill off when the payment is already in spending (e.g. from a MoMo alert)', () => {
    const spend = [{ id: 's1', date: '2026-12-04', amt: 180, note: 'MULTICHOICE DSTV' }];
    const [, d] = billRows([ecg, dstv], '2026-12', spend, TODAY);
    expect(d.state).toBe('found');
    expect(d.amt).toBe(180);
  });
  it('one payment ticks off only one bill', () => {
    const two = [{ ...ecg, id: 'a' }, { ...ecg, id: 'b' }];
    const spend = [{ id: 's1', date: '2026-12-02', amt: 300, note: 'ECG prepaid' }];
    expect(billRows(two, '2026-12', spend, TODAY).map(x => x.state)).toEqual(['found', 'soon']);
  });
  it('totals paid and left, and the yearly cost of subscriptions', () => {
    const paid = { ...dstv, paid: { '2026-12': { amt: 200, date: '2026-12-05' } } };
    const s = billSummary(billRows([ecg, paid], '2026-12', [], TODAY));
    expect([s.total, s.paid, s.left, s.subsYear]).toEqual([500, 200, 300, 2400]);
    expect(s.next.b.id).toBe('e');
  });
});

describe('home categories', () => {
  it('sorts utilities, subscriptions and groceries', () => {
    expect(guessCat('ECG prepaid')).toBe('utilities');
    expect(guessCat('water bill')).toBe('utilities');
    expect(guessCat('gas refill')).toBe('utilities');
    expect(guessCat('netflix')).toBe('subs');
    expect(guessCat('shoprite groceries')).toBe('groceries');
    expect(guessCat('pharmacy')).toBe('health');
    expect(guessCat('drinking water')).toBe('food');
  });
});
