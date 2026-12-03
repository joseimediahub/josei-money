// Monthly bills & subscriptions: light, water, gas, DStv, Netflix, rent…
// Pure functions (no DOM) so they can be unit-tested. See tests/bills.test.js.
//
// A bill: { id, name, cat, amt, due (day of month 1-31), acct, est (amount varies),
//           match ("ecg, prepaid" words that tick it off from your spending),
//           paid: { 'YYYY-MM': { amt, date, sid } }, nm: [spend ids that are NOT this bill] }

// [name, category, usual amount, due day, amount varies?, match words]
export const BILL_PRESETS = [
  ['ECG light (prepaid)', 'utilities', 300, 1, true, 'ecg, electricity, prepaid, light'],
  ['Ghana Water', 'utilities', 80, 10, true, 'gwcl, ghana water, water bill'],
  ['Cooking gas refill', 'utilities', 150, 1, true, 'gas, lpg, cylinder'],
  ['DStv / GOtv', 'subs', 200, 5, false, 'dstv, gotv, multichoice'],
  ['Netflix', 'subs', 70, 1, false, 'netflix'],
  ['Spotify', 'subs', 30, 1, false, 'spotify'],
  ['YouTube Premium', 'subs', 40, 1, false, 'youtube'],
  ['iCloud storage', 'subs', 15, 1, false, 'icloud, apple.com'],
  ['Internet / Wi-Fi', 'data', 300, 1, false, 'wifi, wi-fi, internet, broadband, fibre, starlink'],
  ['Rent', 'bills', 1500, 1, false, 'rent'],
];

const pad = n => String(n).padStart(2, '0');
const daysIn = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T12:00') - Date.parse(a + 'T12:00')) / 864e5);

export const dueDate = (b, m) => m + '-' + pad(Math.min(Math.max(1, +b.due || 1), daysIn(m)));
export const matchWords = b => String(b.match || b.name || '').toLowerCase().split(',').map(w => w.trim()).filter(w => w.length >= 3);

/**
 * Where each bill stands for month m.
 * state: 'paid' (marked paid) | 'found' (a matching payment is in your spending)
 *        | 'overdue' | 'soon' (due within 3 days) | 'upcoming'
 * One payment only ever ticks off one bill.
 */
export function billRows(bills, m, spend, today) {
  const cur = today.slice(0, 7), taken = new Set();
  bills.forEach(b => { const p = b.paid && b.paid[m]; if (p && p.sid) taken.add(p.sid); });
  const inMonth = spend.filter(x => x.date && x.date.slice(0, 7) === m);
  return bills.map(b => {
    const date = dueDate(b, m), days = dayDiff(today, date), p = b.paid && b.paid[m];
    if (p) return { b, state: 'paid', amt: +p.amt || 0, date, days, paidOn: p.date, sid: p.sid || null };
    const words = matchWords(b), nm = new Set(b.nm || []);
    const hit = inMonth.find(x => !taken.has(x.id) && !nm.has(x.id) &&
      (x.bill === b.id || words.some(w => String(x.note || '').toLowerCase().includes(w))));
    if (hit) { taken.add(hit.id); return { b, state: 'found', amt: +hit.amt || 0, date, days, paidOn: hit.date, sid: hit.id }; }
    const state = m < cur ? 'overdue' : m > cur ? 'upcoming' : days < 0 ? 'overdue' : days <= 3 ? 'soon' : 'upcoming';
    return { b, state, amt: +b.amt || 0, date, days, sid: null };
  });
}

export function billSummary(rows) {
  const done = r => r.state === 'paid' || r.state === 'found';
  const total = rows.reduce((s, r) => s + r.amt, 0), paid = rows.filter(done).reduce((s, r) => s + r.amt, 0);
  const open = rows.filter(r => !done(r)).sort((a, b) => a.days - b.days);
  const subs = rows.filter(r => r.b.cat === 'subs').reduce((s, r) => s + (+r.b.amt || 0), 0);
  return { total, paid, left: total - paid, overdue: open.filter(r => r.state === 'overdue').length,
    soon: open.filter(r => r.state === 'soon').length, next: open[0] || null, subsMonth: subs, subsYear: subs * 12 };
}

export const whenText = days => days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday'
  : days < 0 ? `${-days} days ago` : `in ${days} days`;
