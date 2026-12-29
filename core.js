'use strict';
// חישובים, קטגוריות ומניעת כפילויות. אין כאן ספריות חיצוניות.
const SWEETS = 'ממתקים ושטויות', WAITING = 'ממתין לסיווג', INCOME = 'הכנסה', BILL = 'חיוב אשראי', SAVING = 'העברה לחיסכון';
const SPEND = ['מזון', SWEETS, 'אוכל בחוץ', 'ביגוד והנעלה', 'דיור', 'בית וריהוט', 'תחבורה', 'חשבונות', 'בריאות', 'טיפוח', 'צדקה', 'חגים ואירועים', 'לימודים וספרים', 'מחשבים וטכנולוגיה', 'פנאי וטיולים', 'מתנות', 'מזומן והעברות', 'עמלות ומסים'];
const CATS = [...SPEND, INCOME, BILL, SAVING, WAITING];
// [תבנית, שם אחיד לחנות או ריק, קטגוריה]. הראשון שמתאים קובע
const RULES = [
  [/רמי לוי תקשורת/, '', 'חשבונות'],
  [/ממתק|שוקולד|סוכרי|גליד|קיוסק|פיצוצי|פיצוח|נשנוש|וופל|קונדיטורי|דונאט|חטיפ|קינוח|מתוק/, '', SWEETS],
  [/שופרסל/, 'שופרסל', 'מזון'], [/רמי לוי/, 'רמי לוי', 'מזון'], [/אושר עד/, 'אושר עד', 'מזון'], [/יש חסד/, 'יש חסד', 'מזון'], [/יש בשכונה/, 'יש בשכונה', 'מזון'], [/נתיב החסד/, 'נתיב החסד', 'מזון'], [/ברכל/, 'ברכל', 'מזון'], [/ויקטורי/, 'ויקטורי', 'מזון'], [/יוחננוף/, 'יוחננוף', 'מזון'], [/זול ובגדול/, 'זול ובגדול', 'מזון'],
  [/מכולת|מינימרקט|סופרמרקט|מאפי|קצבי|אטליז|פירות|ירקות|מעדני/, '', 'מזון'],
  [/פיצה|פיצרי|פלאפל|שווארמה|מסעד|המבורגר|סושי|קפה/, '', 'אוכל בחוץ'],
  [/סופר[ -]?פארם/, 'סופר פארם', 'בריאות'], [/מכבי|כללית שירותי|מאוחדת|לאומית שירותי|קופת חולים|מרפא|בית מרקחת|פארם|אופטיק|רופא|שיניים/, '', 'בריאות'],
  [/פז (?!גז)|^פז$|דלק |סונול|דור אלון|תחנת דלק|רב[ -]?קו|רכבת|אגד|מוניות|חניון|פנגו|סלופארק|כביש 6|דרך ארץ|מוסך/, '', 'תחבורה'],
  [/חברת ה?חשמל/, 'חברת החשמל', 'חשבונות'], [/בזק|הוט |פרטנר|סלקום|פלאפון|גולן טלקום|תאגיד מים|הגיחון|מי ברק|פזגז|אמישראגז|סופרגז|ארנונה|עיריי?ת|ביטוח/, '', 'חשבונות'],
  [/שכר דירה|שכירות|משכנתא|ועד בית/, '', 'דיור'], [/איקאה|הום סנטר|רהיט|כלי בית|חומרי בניין/, '', 'בית וריהוט'],
  [/ביגוד|בגדי|אופנה|הלבש|נעלי|חליפות|כובע|מגבעות|קסטרו|גולף|פוקס|דלתא|המשביר/, '', 'ביגוד והנעלה'],
  [/מספר(ה|ת)|קוסמטיק|פאות/, '', 'טיפוח'], [/צדקה|קופת העיר|ועד הרבנים|יד שרה|תרומ|עזר מציון|נדרים|עמותת/, '', 'צדקה'],
  [/אולמי|אולם אירועים|קייטרינג|תשמישי קדושה|יודאיקה|אתרוג/, '', 'חגים ואירועים'], [/ספרי|ישיבה|ישיבת|כולל |שכר לימוד/, '', 'לימודים וספרים'],
  [/מחשב|אלקטרוניק|באג|קיי אס פי|ksp|ivory|אייבורי/, '', 'מחשבים וטכנולוגיה'], [/מתנות|פרחי/, '', 'מתנות'],
  [/עמלת|עמלה|מס הכנסה|ריבית/, '', 'עמלות ומסים'], [/משיכ|מזומן|כספומט|העבר|שיק|צ['׳]?ק |ביט|\bbit\b|paybox|פייבוקס/, '', 'מזומן והעברות'],
];
const clean = v => String(v ?? '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[\s\u00a0]+/g, ' ').trim();
const round = n => Math.round(n * 100) / 100, pad = n => String(n).padStart(2, '0');
const generic = d => /העבר|הפקד|שיק|צ['׳]?ק |משיכ|מזומן|כספומט|ביט|\bbit\b|paybox|פייבוקס/i.test(d);
const shopKey = d => clean(d).toLowerCase().replace(/["״'׳]/g, '').replace(/(^| )בעמ(?= |$)/g, ' ').replace(/\d{3,}/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || clean(d).toLowerCase();
const byRule = d => { const s = clean(d).toLowerCase(), r = RULES.find(x => x[0].test(s)); return r ? { category: r[2], store: r[1] || clean(d) } : null; };
const isSpend = t => t.amount < 0 || t.source === 'card';
const addMonths = (ym, n) => { const t = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n; return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`; };
const shiftDate = (d, n) => { const ym = addMonths(d.slice(0, 7), n); return `${ym}-${pad(Math.min(+d.slice(8), new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate()))}`; };
const between = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));

function categorize(t, shops) {
  if (t.source === 'bank' && t.amount < 0 && /ישראכרט|isracard|כרטיסי אשראי/i.test(t.desc)) return BILL;
  if (t.source !== 'card' && t.amount > 0) return INCOME;
  const m = !generic(t.desc) && shops[shopKey(t.desc)] || byRule(t.desc);
  return m && CATS.includes(m.category) ? m.category : WAITING;
}
const storeOf = (t, shops) => (byRule(t.desc) || {}).store || (shops[shopKey(t.desc)] || {}).store || t.desc;
const keyOf = t => (t.origin === 'sync' ? ['sync', t.source, t.acct, t.date, t.amount, t.desc, t.ref] : [t.source, t.date, t.amount, t.desc, t.ref || '', t.note || '']).join('|');
const looseOf = t => [t.source, t.date, t.amount].join('|');
// אותה תנועה פעמיים באותו מקור היא שתי תנועות; אותה תנועה בקובץ ובייבוא האוטומטי היא אחת
function mergeItems(existing, items, shops) {
  const have = new Map(), seen = new Map(), pool = new Map(), fresh = [], links = [];
  for (const t of existing) { for (const k of [t.key, t.altKey]) if (k) have.set(k, (have.get(k) || 0) + 1); if (t.key && !t.altKey) { const l = looseOf(t); if (!pool.has(l)) pool.set(l, []); pool.get(l).push(t); } }
  for (const t of items) {
    const key = keyOf(t), n = (seen.get(key) || 0) + 1; seen.set(key, n); if (n <= (have.get(key) || 0)) continue;
    const p = pool.get(looseOf(t)) || [], c = p.filter(x => (x.origin === 'sync') !== (t.origin === 'sync'));
    if (c.length) { const x = c.find(y => y.desc === t.desc) || c[0]; p.splice(p.indexOf(x), 1); links.push({ id: x.id, altKey: key, chargeMonth: t.origin === 'sync' ? t.chargeMonth : undefined }); }
    else fresh.push({ id: crypto.randomUUID(), ...t, key, category: categorize(t, shops) });
  }
  return { fresh, links, duplicates: items.length - fresh.length };
}
const allTx = d => Object.values(d.months || {}).flat();
// מוסיף תנועות לנתונים ומחזיר כמה נוספו
function addItems(d, items) {
  const { fresh, links } = mergeItems(allTx(d), items, d.shops || {}), m = new Map(links.map(l => [l.id, l])); d.months ||= {};
  for (const t of allTx(d)) { const l = m.get(t.id); if (l) { t.altKey = l.altKey; if (l.chargeMonth) t.chargeMonth = l.chargeMonth; } }
  for (const t of fresh) (d.months[t.date.slice(0, 7)] ||= []).push(t);
  return { added: fresh.length, linked: links.length };
}
// חיוב אשראי בבנק לא נספר כשפירוט הקניות של אותו חיוב כבר קיים
function counted(txs) {
  const covered = new Set(txs.filter(t => t.source === 'card').map(t => t.chargeMonth));
  return txs.filter(t => t.category !== SAVING && !(t.category === BILL && covered.has(t.date.slice(0, 7))));
}
// קנייה בסופר שסימנת שחלק ממנה ממתקים מתחלקת לשתי קטגוריות
function parts(txs, shops) {
  const out = [];
  for (const t of counted(txs)) {
    if (!isSpend(t)) continue;
    const base = { date: t.date, store: storeOf(t, shops), sum: -t.amount, cat: t.category, n: t.amount < 0 ? 1 : 0 };
    const s = t.amount < 0 && t.category !== SWEETS ? Math.min(t.sweets || 0, -t.amount) : 0;
    if (s) out.push({ ...base, cat: SWEETS, sum: s });
    if (!s || base.sum - s > 0.004) out.push({ ...base, sum: round(base.sum - s) });
  }
  return out;
}
function group(list, f) { const m = new Map(); for (const p of list) { const k = f(p), x = m.get(k) || { k, sum: 0, n: 0 }; x.sum += p.sum; x.n += p.n; m.set(k, x); } return [...m.values()].map(x => ({ ...x, sum: round(x.sum) })).sort((a, b) => b.sum - a.sum); }
const total = l => round(l.reduce((a, p) => a + p.sum, 0));
function goalState(txs, g, today) {
  const now = today.slice(0, 7), net = {};
  for (const t of counted(txs)) if (t.date <= today) { const m = t.date.slice(0, 7); net[m] = (net[m] || 0) + t.amount; }
  const upTo = lim => g.initial + Object.entries(net).filter(([m]) => m >= g.from && m <= g.to && m <= lim).reduce((a, [, v]) => a + v, 0);
  const left = now > g.to ? 0 : between(now < g.from ? g.from : now, g.to) + 1;
  return { saved: round(upTo(now)), left, need: left ? round(Math.max(0, g.target - upTo(addMonths(now, -1))) / left) : 0 };
}
