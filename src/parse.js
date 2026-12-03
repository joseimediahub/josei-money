// Categories, keywords and the two text readers:
//  - parseQuick: "50 fuel momo yesterday" -> spending entry
//  - parseAlerts: MoMo / Access Bank SMS alerts -> money in / out entries
// Pure functions (no DOM) so they can be unit-tested. See tests/parse.test.js.

// [key, label, colour, icon]
export const CATS = [
  ['transport', 'Transport & fuel', '#2f6fe0', '⛽'],
  ['data', 'Data & airtime', '#1fa3a3', '📶'],
  ['food', 'Food', '#e5a91f', '🍲'],
  ['groceries', 'Groceries', '#3fae6a', '🛒'],
  ['utilities', 'Light, water & gas', '#f08c2e', '💡'],
  ['subs', 'Subscriptions', '#c04bd6', '📺'],
  ['bills', 'Rent & studio bills', '#e2703b', '🏠'],
  ['health', 'Health & personal care', '#e0506e', '💊'],
  ['crew', 'Crew & staff', '#2fbf5b', '👥'],
  ['print', 'Printing & frames', '#7d4be0', '🖼️'],
  ['gear', 'Gear & repairs', '#e05a9a', '📷'],
  ['family', 'Family & home', '#4fb3ff', '👨‍👩‍👧'],
  ['giving', 'Church & giving', '#a8833a', '⛪'],
  ['fees', 'Fees & e-levy', '#9aa3c4', '🧾'],
  ['transfer', 'Transfers & cash out', '#5d6a96', '🔁'],
  ['other', 'Other', '#6b7590', '•'],
];
export const CAT = Object.fromEntries(CATS.map(([k, l, c, i]) => [k, { l, c, i }]));

export const INC = [
  ['job', 'Client job'],
  ['rental', 'Equipment rental'],
  ['training', 'Training fees'],
  ['sales', 'Prints & frames sales'],
  ['transfer', 'Transfer in / deposit'],
  ['other', 'Other income'],
];
export const INCL = Object.fromEntries(INC);

export const ACCTS = ['MoMo', 'Access Bank', 'Cash'];

// First matching group wins, so order matters (utilities before food: "water bill").
export const KW = [
  ['utilities', ['ecg', 'electricity', 'light bill', 'prepaid', 'power', 'water bill', 'gwcl', 'ghana water', 'gas', 'lpg', 'cylinder', 'utility', 'utilities']],
  ['subs', ['dstv', 'gotv', 'multichoice', 'startimes', 'netflix', 'spotify', 'showmax', 'youtube', 'apple music', 'icloud', 'apple.com', 'canva', 'adobe', 'capcut', 'chatgpt', 'subscription', 'boomplay', 'audiomack']],
  ['bills', ['rent', 'bill', 'office']],
  ['transport', ['fuel', 'petrol', 'diesel', 'transport', 'taxi', 'trotro', 'okada', 'bus', 'fare', 'uber', 'bolt', 'yango', 'motor', 'moto', 'shell', 'goil', 'total energies', 'star oil']],
  ['data', ['data', 'airtime', 'bundle', 'internet', 'wifi']],
  ['crew', ['crew', 'staff', 'assistant', 'wage', 'allowance', 'maxwell', 'gideon', 'isaac', 'samuel', 'vitus', 'prosper', 'vannesa']],
  ['print', ['print', 'frame', 'banner', 'lamination', 'photobook', 'ink', 'paper', 'canvas']],
  ['gear', ['repair', 'battery', 'batteries', 'lens', 'memory card', 'sd card', 'cable', 'gear', 'mic', 'tripod', 'drone', 'charger']],
  ['groceries', ['grocery', 'groceries', 'shoprite', 'melcom', 'maxmart', 'palace', 'china mall', 'provisions', 'foodstuff', 'supermarket', 'market']],
  ['health', ['pharmacy', 'chemist', 'hospital', 'clinic', 'drug', 'medicine', 'nhis', 'haircut', 'barber', 'salon', 'gym', 'lab test']],
  ['family', ['family', 'wife', 'vida', 'josh', 'junior', 'school', 'fees', 'house', 'cement', 'block', 'rod']],
  ['giving', ['church', 'offering', 'tithe', 'giving', 'donation', 'mass', 'harvest']],
  ['food', ['food', 'lunch', 'breakfast', 'supper', 'dinner', 'water', 'chop', 'snack', 'rice', 'drink', 'restaurant', 'eatery']],
  ['transfer', ['cash out', 'withdraw', 'transfer']],
];

export const pad = n => String(n).padStart(2, '0');
export const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const todayISO = () => iso(new Date());
export const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
export const okDate = s => /^\d{4}-\d\d-\d\d$/.test(s || '');

export function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function guessCat(text) {
  const s = ' ' + String(text).toLowerCase() + ' ';
  for (const [k, words] of KW) if (words.some(w => new RegExp('\\b' + w).test(s))) return k;
  return '';
}

/** "50 fuel momo yesterday" -> { amt, acct, cat, date, note } (fields only when found) */
export function parseQuick(t, today = todayISO()) {
  const s = ' ' + t.toLowerCase() + ' ';
  const r = {};
  const m = s.match(/(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/);
  if (m) r.amt = parseFloat(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1);
  if (/\b(momo|mobile money|mtn|telecel|airteltigo)\b/.test(s)) r.acct = 'MoMo';
  else if (/\b(bank|access|transfer)\b/.test(s)) r.acct = 'Access Bank';
  else if (/\bcash\b/.test(s)) r.acct = 'Cash';
  if (/\byesterday\b/.test(s)) r.date = addDays(today, -1);
  else if (/\btoday\b/.test(s)) r.date = today;
  const c = guessCat(t);
  if (c) r.cat = c;
  const n = t
    .replace(/(gh[sc₵¢]?\s*|₵\s*)?\d[\d,]*(\.\d+)?\s*(k\b)?\s*(cedis?|ghs)?/i, ' ')
    .replace(/\b(from|with|via|using|on|paid|spent|spend|bought|yesterday|today|momo|mobile money|mtn|cash|bank|access bank|access|cedis?|ghs)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  if (n) r.note = n[0].toUpperCase() + n.slice(1);
  return r;
}

const SPLIT = /\n\s*\n|(?=\b(?:Payment made for|Payment received for|You have received|Cash Out made|Debit Alert|Credit Alert|Your payment of|Transfer of)\b)/i;

/**
 * Read MoMo / Access Bank SMS alerts. Returns one entry per message:
 * { dir:'in'|'out', amt, fee, bal, acct, note, date, cat, src, key, dup }
 * Account numbers (6+ digits or masked like 1023****5678) are removed from notes.
 */
export function parseAlerts(text, { seen = [], today = todayISO() } = {}) {
  const parts = String(text).split(SPLIT).map(x => (x || '').trim()).filter(x => x.length > 3);
  const batch = new Set(); // the same alert pasted or forwarded twice (e.g. from two phones)
  return parts.map(raw => {
    const s = raw.replace(/\s+/g, ' ');
    const lo = s.toLowerCase();
    const R = {};
    const re = /(?:gh[s₵c¢]|₵|¢)\s?\.?\s?(\d[\d,]*(?:\.\d{1,2})?)|amt\s*:?\s*(\d[\d,]*\.\d{2})/gi;
    const amts = [];
    let mm;
    while ((mm = re.exec(s))) {
      const v = parseFloat((mm[1] || mm[2]).replace(/,/g, ''));
      amts.push({ v, pre: lo.slice(Math.max(0, mm.index - 28), mm.index) });
    }
    const isBal = p => /bal/.test(p.slice(-16));
    const isFee = p => /(fee|charge|levy|tax|commission)/.test(p.slice(-20));
    const main = amts.find(a => !isBal(a.pre) && !isFee(a.pre));
    if (!main) {
      // Short spoken/typed note from the Siri shortcut, e.g. "50 fuel momo" or "received 2000 rental".
      if (s.length > 120) return null;
      const q = parseQuick(s.replace(/^(log|spent|i spent|received|got)\s*:?\s*/i, m => /rec|got/i.test(m) ? 'received ' : ''), today);
      if (!q.amt) return null;
      const inc = /\b(received|got|income|paid me)\b/i.test(s);
      return { dir: inc ? 'in' : 'out', amt: q.amt, fee: 0, bal: null, acct: q.acct || 'MoMo',
        note: (q.note || '').replace(/^Received\s*/i, '') || (inc ? 'Money received' : 'Spending'), date: q.date || today,
        cat: inc ? '' : (q.cat || 'other'), src: inc ? 'other' : '', key: hash('quick|' + s + '|' + Math.random()), dup: false };
    }
    R.amt = main.v;
    const bal = amts.find(a => /avail\w*\s*bal/.test(a.pre)) || amts.find(a => isBal(a.pre));
    R.bal = bal ? bal.v : null;
    R.fee = Math.round(amts.filter(a => isFee(a.pre)).reduce((t, a) => t + a.v, 0) * 100) / 100;
    R.dir = /payment received|you have received|credit alert|\bcr\b|credited|deposit|received from|cash in received|has been credited/.test(lo) ? 'in' : 'out';
    R.acct = /access|acct|a\/c|\bdr\b|\bcr\b|debit alert|credit alert/.test(lo) && !/mobile money|momo|mtn/.test(lo) ? 'Access Bank' : 'MoMo';

    let party = '';
    const pm = s.match(/\b(?:to|from)\s+([A-Z0-9][A-Za-z0-9 .'&\-]{1,40}?)(?=\s*[.,;]|\s+(?:current|available|avail|ref|reference|on|at|transaction|trans|fee|with|has|is|desc|date)\b|\s+\d{2,}|\s*$)/i);
    if (pm) party = pm[1].trim();
    const rf = s.match(/\b(?:reference|ref|desc|description|narration|remarks?)\s*[:.\-]?\s*([^.;]{2,50}?)(?=\s*(?:[.;]|\b(?:date|avail\w*|bal\w*|amt|acct|transaction|trans|current)\b|$))/i);
    let refT = rf ? rf[1].trim() : '';
    const clean = x => x.replace(/\d{6,}/g, '').replace(/\b\w*\*{2,}\w*\b/g, '').replace(/\s+/g, ' ').trim();
    party = clean(party);
    refT = clean(refT);
    if (/^(transaction|trans|id)\b/i.test(refT)) refT = '';
    R.note = [party, refT && refT.toLowerCase() !== party.toLowerCase() ? refT : ''].filter(Boolean).join(' · ').slice(0, 60)
      || (R.dir === 'in' ? 'Money received' : 'Payment');

    const dm = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    const dm2 = s.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
    if (dm) R.date = `${dm[1]}-${dm[2]}-${dm[3]}`;
    else if (dm2) {
      let y = +dm2[3]; if (y < 100) y += 2000;
      const d = +dm2[1], mo = +dm2[2];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) R.date = `${y}-${pad(mo)}-${pad(d)}`;
    }
    if (!okDate(R.date) || R.date > today) R.date = today;

    const tx = s.match(/\b(?:transaction\s*id|trans(?:action)?\.?\s*id|txn\s*id|financial transaction id|ref(?:erence)?\s*no)\s*[:.]?\s*([A-Za-z0-9]{5,})/i);
    R.key = hash(R.acct + '|' + (tx ? tx[1] : R.date + '|' + R.amt + '|' + R.dir + '|' + (R.bal ?? '') + '|' + party));
    R.dup = seen.includes(R.key) || batch.has(R.key);
    batch.add(R.key);
    R.cat = R.dir === 'out' ? (guessCat(party + ' ' + refT + ' ' + lo.slice(0, 40)) || (/cash out|withdraw/.test(lo) ? 'transfer' : 'other')) : '';
    R.src = R.dir === 'in' ? (/deposit|transfer/.test(lo) ? 'transfer' : 'job') : '';
    return R;
  }).filter(Boolean);
}
