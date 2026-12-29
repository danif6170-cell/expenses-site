'use strict';
// תחזית, חיובים קבועים ותשלומים עתידיים. הכול מחושב מהתנועות, בלי בינה
const daysIn = ym => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
const mid = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
// קבוע = פעם אחת בדיוק בכל אחד מהחודשים המלאים האחרונים, בסכום דומה ובתאריך קרוב
function fixedOf(list, months, shops) {
  const by = new Map(); for (const t of list) { const k = (t.amount > 0 ? '+' : '-') + shopKey(t.desc); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
  const out = [];
  for (const l of by.values()) {
    const old = l.filter(t => months.includes(t.date.slice(0, 7))); if (months.length < 2 || old.length !== months.length || new Set(old.map(t => t.date.slice(0, 7))).size !== months.length) continue;
    const m = mid(old.map(t => Math.abs(t.amount))), d = old.map(t => +t.date.slice(8)); if (old.some(t => Math.abs(Math.abs(t.amount) - m) > m * 0.2) || Math.max(...d) - Math.min(...d) > 6) continue;
    const last = old.reduce((a, t) => t.date > a.date ? t : a); out.push({ key: shopKey(last.desc), income: last.amount > 0, store: storeOf(last, shops), category: last.category, sum: round(Math.abs(last.amount)), day: mid(d), ids: new Set(old.map(t => t.id)) });
  }
  return out;
}
function forecast(txs, shops, today) {
  const now = today.slice(0, 7), use = counted(txs).filter(t => t.date <= today && t.category !== BILL), have = new Set(use.map(t => t.date.slice(0, 7))), first = [...have].sort()[0], months = [];
  for (let i = 1; i <= 3; i++) { const m = addMonths(now, -i); if (first && m >= first && have.has(m)) months.push(m); else break; }
  const one = t => !/תשלום \d+ מתוך \d+/.test(t.note || ''), fixed = fixedOf(use.filter(one), months, shops), cur = use.filter(t => t.date.startsWith(now));
  for (const f of fixed) f.done = cur.some(t => shopKey(t.desc) === f.key && (t.amount > 0) === f.income);
  const spent = round(-cur.filter(isSpend).reduce((a, t) => a + t.amount, 0)), income = round(cur.filter(t => !isSpend(t)).reduce((a, t) => a + t.amount, 0));
  const ids = new Set(fixed.flatMap(f => [...f.ids])), loose = months.length ? -use.filter(t => isSpend(t) && months.includes(t.date.slice(0, 7)) && !ids.has(t.id)).reduce((a, t) => a + t.amount, 0) / months.length : 0;
  const left = (daysIn(now) - +today.slice(8)) / daysIn(now), sum = inc => round(fixed.filter(f => !f.done && f.income === inc).reduce((a, f) => a + f.sum, 0)), due = sum(false), daily = round(Math.max(0, loose) * left);
  return { months: months.length, spent, income, due, daily, endSpend: round(spent + due + daily), endIncome: round(income + sum(true)), fixed: fixed.sort((a, b) => a.day - b.day) };
}
// תשלומים שעוד יירדו בחודשים הבאים, לפי "תשלום 2 מתוך 5"
function installments(txs, shops, today) {
  const last = new Map(), now = today.slice(0, 7);
  for (const t of txs) { const m = t.source === 'card' && t.amount < 0 && (t.note || '').match(/תשלום (\d+) מתוך (\d+)/); if (!m) continue; const n = +m[1], of = +m[2], start = addMonths(t.date.slice(0, 7), 1 - n), k = [shopKey(t.desc), of, start, t.date.slice(8), Math.round(-t.amount / 5)].join('|'), x = last.get(k); if (!x || n > x.n) last.set(k, { store: storeOf(t, shops), n, of, sum: -t.amount, start }); }
  const list = [], months = {};
  for (const x of last.values()) { let left = 0; for (let n = x.n + 1; n <= x.of; n++) { const m = addMonths(x.start, n - 1); if (m < now) continue; left++; months[m] = round((months[m] || 0) + x.sum); } if (left) list.push({ ...x, left, total: round(left * x.sum) }); }
  return { list: list.sort((a, b) => b.total - a.total), months: Object.entries(months).sort() };
}
function budgets(txs, shops, budget, today) {
  const now = today.slice(0, 7), g = new Map(group(parts(txs, shops).filter(p => p.date <= today && p.date.startsWith(now)), p => p.cat).map(x => [x.k, x.sum]));
  return Object.entries(budget || {}).filter(([c, v]) => SPEND.includes(c) && v > 0).map(([cat, limit]) => { const sum = g.get(cat) || 0; return { cat, limit, sum, part: sum / limit, state: sum > limit ? 'over' : sum >= limit * 0.8 ? 'near' : 'ok' }; }).sort((a, b) => b.part - a.part);
}
