import { describe, it, expect } from 'vitest';
import { parseQuick, parseAlerts, guessCat } from '../src/parse.js';

const TODAY = '2026-12-01';

describe('parseQuick', () => {
  it('reads amount, category, account and day', () => {
    expect(parseQuick('200 lunch for crew cash yesterday', TODAY)).toEqual({
      amt: 200, acct: 'Cash', date: '2026-11-30', cat: 'crew', note: 'Lunch for crew',
    });
  });
  it('understands k for thousands and momo', () => {
    const r = parseQuick('1.5k drone battery momo', TODAY);
    expect(r.amt).toBe(1500);
    expect(r.acct).toBe('MoMo');
    expect(r.cat).toBe('gear');
  });
  it('puts water bill under utilities, not food', () => {
    expect(guessCat('water bill')).toBe('utilities');
  });
});

describe('parseAlerts', () => {
  const momoOut = 'Payment made for GHS 85.00 to SHELL BOLGA FUEL. Current Balance: GHS 1,165.50. Available Balance: GHS 1,165.50. Reference: fuel. Transaction ID: 51234567890. Fee charged: GHS 0.00 Tax charged: GHS 0.85.';
  const momoIn = 'Payment received for GHS 3,000.00 from AKOSUA OGYIRI Current Balance: GHS 4,165.50 . Available Balance: GHS 4,165.50. Reference: WaterAid deposit. Transaction ID: 51234567999. TRANSACTION FEE: 0.00';
  const access = 'Debit Alert! Acct: 10230****5678 Amt: GHS 1,200.00 DR Desc: POS PURCHASE GAME BOLGA Date: 30-11-2026 Avail Bal: GHS 8,450.20';

  it('reads a MoMo payment out with fee, balance and category', () => {
    const [r] = parseAlerts(momoOut, { today: TODAY });
    expect(r).toMatchObject({ dir: 'out', amt: 85, fee: 0.85, bal: 1165.5, acct: 'MoMo', cat: 'transport', date: TODAY });
    expect(r.note).toBe('SHELL BOLGA FUEL · fuel');
  });
  it('reads a MoMo payment in with the sender', () => {
    const [r] = parseAlerts(momoIn, { today: TODAY });
    expect(r).toMatchObject({ dir: 'in', amt: 3000, bal: 4165.5, acct: 'MoMo', src: 'transfer' });
    expect(r.note).toBe('AKOSUA OGYIRI · WaterAid deposit');
  });
  it('reads an Access Bank debit alert and drops the account number', () => {
    const [r] = parseAlerts(access, { today: TODAY });
    expect(r).toMatchObject({ dir: 'out', amt: 1200, bal: 8450.2, acct: 'Access Bank', date: '2026-11-30' });
    expect(r.note).toBe('POS PURCHASE GAME BOLGA');
    expect(JSON.stringify(r)).not.toMatch(/5678/);
  });
  it('splits several pasted alerts and flags duplicates', () => {
    const first = parseAlerts(momoOut + '\n\n' + momoIn + '\n\n' + access, { today: TODAY });
    expect(first).toHaveLength(3);
    const again = parseAlerts(momoOut, { today: TODAY, seen: first.map(r => r.key) });
    expect(again[0].dup).toBe(true);
  });
  it('ignores text without an amount', () => {
    expect(parseAlerts('Hello, your MoMo PIN was changed successfully.', { today: TODAY })).toHaveLength(0);
  });
  it('reads a short Siri note as spending or income', () => {
    const [a] = parseAlerts('50 fuel momo', { today: TODAY });
    expect(a).toMatchObject({ dir: 'out', amt: 50, cat: 'transport', acct: 'MoMo', date: TODAY });
    const [b] = parseAlerts('received 2000 rental cash', { today: TODAY });
    expect(b).toMatchObject({ dir: 'in', amt: 2000, acct: 'Cash' });
  });
});
