'use strict';
// קורא קבצים שנכתב במיוחד לאתר: אקסל חדש, אקסל ישן, טבלת אתר וקובץ מופרד בפסיקים
const u8 = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
async function unzip(b) {
  const v = u8(b), out = {}; let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw Error('zip');
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
    if (/^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/i.test(name)) {
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(s, s + size);
      out[name.toLowerCase()] = method ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(raw);
    }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
async function readXlsx(b) {
  const z = await unzip(b), xml = s => new DOMParser().parseFromString(s, 'text/xml'), all = (n, t) => [...n.getElementsByTagNameNS('*', t)];
  const text = n => all(n, 't').filter(x => x.parentNode.localName !== 'rPh').map(x => x.textContent).join('');
  const ss = z['xl/sharedstrings.xml'] ? all(xml(z['xl/sharedstrings.xml']), 'si').map(text) : [];
  return Object.keys(z).filter(k => k.includes('worksheets')).sort((a, c) => a.localeCompare(c, 'en', { numeric: true })).map(k => all(xml(z[k]), 'row').map(r => {
    const row = []; let at = 0;
    for (const c of all(r, 'c')) {
      const l = (c.getAttribute('r') || '').match(/^[A-Z]+/); if (l) at = [...l[0]].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1;
      if (at > 200) break;
      const t = c.getAttribute('t'), x = all(c, 'v')[0], s = x ? x.textContent : '';
      row[at++] = t === 's' ? ss[+s] ?? '' : t === 'inlineStr' ? text(c) : t === 'str' || t === 'b' || t === 'e' ? s : s === '' ? '' : Number(s);
    }
    return Array.from(row, x => x ?? '');
  }));
}
function readXls(b) {
  const v = u8(b), ss = 1 << v.getUint16(30, true), ms = 1 << v.getUint16(32, true), per = ss / 4, sec = i => (i + 1) * ss, fatS = [];
  for (let i = 0; i < 109; i++) { const s = v.getInt32(76 + i * 4, true); if (s >= 0) fatS.push(s); }
  for (let d = v.getInt32(68, true), g = 0; d >= 0 && g++ < 999; d = v.getInt32(sec(d) + ss - 4, true)) for (let i = 0; i < per - 1; i++) { const s = v.getInt32(sec(d) + i * 4, true); if (s >= 0) fatS.push(s); }
  const next = (f, s) => v.getInt32(sec(f[Math.floor(s / per)]) + (s % per) * 4, true);
  const chain = (f, s) => { const c = []; while (s >= 0 && c.length < 2e5) { c.push(s); s = next(f, s); } return c; };
  const join = (list, size, get) => { const o = new Uint8Array(list.length * size); list.forEach((s, i) => o.set(get(s), i * size)); return o; };
  const big = s => join(chain(fatS, s), ss, x => b.subarray(sec(x), sec(x) + ss));
  const dir = big(v.getInt32(48, true)), dv = u8(dir); let root, book;
  for (let p = 0; p + 128 <= dir.length; p += 128) { const n = new TextDecoder('utf-16le').decode(dir.subarray(p, p + Math.max(0, dv.getUint16(p + 64, true) - 2))), x = { start: dv.getInt32(p + 116, true), size: dv.getUint32(p + 120, true) }; if (dir[p + 66] === 5) root = x; if (/^(Workbook|Book)$/i.test(n)) book = x; }
  if (!book) throw Error('xls');
  let d;
  if (book.size < v.getUint32(56, true)) { const mini = big(root.start), mf = chain(fatS, v.getInt32(60, true)); d = join(chain(mf, book.start), ms, s => mini.slice(s * ms, s * ms + ms)); } else d = big(book.start);
  d = d.slice(0, book.size);
  const w = u8(d), recs = []; for (let p = 0; p + 4 <= d.length;) { const l = w.getUint16(p + 2, true); recs.push([w.getUint16(p, true), p + 4, l]); p += 4 + l; }
  const strs = [], sheets = []; let cur = null, want = null;
  const chars = (p, n, wide) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(wide ? w.getUint16(p + i * 2, true) : d[p + i]); return s; };
  const put = (r, c, x) => { if (cur && c < 200) (cur[r] ||= [])[c] = x; };
  const rk = p => { const n = w.getInt32(p, true); let x; if (n & 2) x = n >> 2; else { const t = new DataView(new ArrayBuffer(8)); t.setInt32(4, n & ~3, true); x = t.getFloat64(0, true); } return n & 1 ? x / 100 : x; };
  recs.forEach(([t, p, l], i) => {
    if (t === 0x809) { if (w.getUint16(p, true) !== 0x600) throw Error('old'); cur = w.getUint16(p + 2, true) === 0x10 ? [] : null; if (cur) sheets.push(cur); }
    else if (t === 0xfc) {
      const segs = [[p + 8, p + l]]; for (let j = i + 1; recs[j] && recs[j][0] === 0x3c; j++) segs.push([recs[j][1], recs[j][1] + recs[j][2]]);
      let k = 0, q = segs[0][0]; const end = () => segs[k][1], hop = () => { while (q >= end() && k + 1 < segs.length) { k++; q = segs[k][0]; } };
      const skip = n => { while (n > 0) { hop(); const m = Math.min(n, end() - q); if (m <= 0) return; q += m; n -= m; } };
      for (let n = w.getUint32(p + 4, true); n > 0; n--) {
        hop(); let c = w.getUint16(q, true), f = d[q + 2], s = '', runs = 0, ext = 0; q += 3;
        if (f & 8) { runs = w.getUint16(q, true); q += 2; } if (f & 4) { ext = w.getUint32(q, true); q += 4; }
        while (c > 0) { if (q >= end()) { if (k + 1 >= segs.length) break; k++; q = segs[k][0]; f = d[q++]; } const wide = f & 1, m = Math.min(c, Math.floor((end() - q) / (wide ? 2 : 1))); if (m <= 0) { q = end(); continue; } s += chars(q, m, wide); q += m * (wide ? 2 : 1); c -= m; }
        skip(runs * 4 + ext); strs.push(s);
      }
    } else if (cur && l >= 6) {
      const r = w.getUint16(p, true), c = w.getUint16(p + 2, true);
      if (t === 0xfd) put(r, c, strs[w.getUint32(p + 6, true)] ?? ''); else if (t === 0x203) put(r, c, w.getFloat64(p + 6, true)); else if (t === 0x27e) put(r, c, rk(p + 6));
      else if (t === 0xbd) for (let j = 0; j < (l - 6) / 6; j++) put(r, c + j, rk(p + 6 + j * 6));
      else if (t === 0x204) put(r, c, chars(p + 9, w.getUint16(p + 6, true), d[p + 8] & 1));
      else if (t === 6) { if (w.getUint16(p + 12, true) === 0xffff) want = d[p + 6] === 0 ? [r, c] : null; else put(r, c, w.getFloat64(p + 6, true)); }
      else if (t === 0x207 && want) { put(want[0], want[1], chars(p + 3, w.getUint16(p, true), d[p + 2] & 1)); want = null; }
    }
  });
  return sheets.map(s => Array.from(s, r => Array.from(r || [], x => x ?? '')));
}
function readText(b) {
  let s; if (b[0] === 0xff && b[1] === 0xfe) s = new TextDecoder('utf-16le').decode(b); else try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { s = new TextDecoder('windows-1255').decode(b); }
  if (/<(table|html|tr)\b/i.test(s)) return [...new DOMParser().parseFromString(s, 'text/html').querySelectorAll('table')].filter(t => !t.querySelector('table')).map(t => [...t.rows].map(r => [...r.cells].flatMap(c => [c.textContent, ...Array(Math.min(50, c.colSpan) - 1).fill('')])));
  const head = s.split('\n').slice(0, 15).join('\n'), sep = [',', ';', '\t'].sort((a, c) => head.split(c).length - head.split(a).length)[0], rows = [[]]; let x = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { x += c; i++; } else q = false; } else x += c; } else if (c === '"' && !x) q = true; else if (c === sep) { rows.at(-1).push(x); x = ''; } else if (c === '\n') { rows.at(-1).push(x.replace(/\r$/, '')); x = ''; rows.push([]); } else x += c; }
  rows.at(-1).push(x); return [rows];
}
const readFile = async b => b[0] === 0x50 && b[1] === 0x4b ? readXlsx(b) : b[0] === 0xd0 && b[1] === 0xcf ? readXls(b) : readText(b);

function amountOf(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = clean(v).replace(/[₪,\s]|ש"ח|ש״ח|NIS|ILS/g, '').replace(/[−–]/g, '-'), g = 1; if (!s) return null;
  if (/^\(.*\)$/.test(s)) { g = -1; s = s.slice(1, -1); } if (/-$/.test(s)) { g = -1; s = s.slice(0, -1); }
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? g * Number(s) : null;
}
function dateOf(v) {
  const iso = (y, m, d) => { if (y < 100) y += 2000; const t = new Date(Date.UTC(y, m - 1, d)); return y < 2000 || y > 2100 || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d ? null : `${y}-${pad(m)}-${pad(d)}`; };
  if (typeof v === 'number') return v < 36526 || v > 73050 ? null : new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10);
  const s = clean(v); let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/); return m ? iso(+m[3], +m[2], +m[1]) : null;
}
function headerMap(row) {
  const c = row.map(x => clean(x).replace(/["״'׳:*]/g, '')); if (c.some(x => x.length > 40)) return null;
  const find = (...res) => { for (const r of res) { const i = c.findIndex(x => r.test(x)); if (i >= 0) return i; } return -1; };
  const m = { date: find(/^תאריך (רכישה|ה?עסקה|ה?פעולה|ה?תנועה)/, /^תאריך$/, /^תאריך(?!.*(ערך|חיוב))/), desc: find(/בית ה?עסק/, /^ת[יא]*אור/, /^ה?פעולה$/, /^סוג ה?(פעולה|תנועה)/, /^פרטים/), debit: find(/^(ב)?חובה/), credit: find(/^(ב)?זכות/), amount: find(/^סכום ה?חיוב/, /^סכום/), currency: find(/^מטבע ה?חיוב/), note: find(/^פי?רוט נוסף/, /^הערות/, /^פרטים נוספים/), ref: find(/שובר/, /אסמכת/) };
  if (m.date < 0 || m.desc < 0 || (m.amount < 0 && m.debit < 0 && m.credit < 0)) return null;
  m.kind = c.some(x => /בית ה?עסק/.test(x)) ? 'card' : 'bank'; return m;
}
// opt: { kind, chargeMonth, map }
function extract(sheets, opt = {}) {
  const items = []; let kind = opt.kind || null, charge = null, foreign = 0;
  for (const rows of sheets) {
    let map = opt.map ? { currency: -1, note: -1, ref: -1, ...opt.map, kind: opt.kind || 'bank' } : null;
    for (const row of rows) {
      if (!opt.map) { const h = headerMap(row); if (h) { map = h; kind ||= h.kind; continue; } }
      const cm = row.map(clean).join(' ').match(/(?:מועד|תאריך|ל)[ ]?ה?חיוב[^\d]{0,20}(\d{1,2}[./]\d{1,2}[./]\d{2,4})/); if (cm && !charge) charge = (dateOf(cm[1]) || '').slice(0, 7) || null;
      if (!map) continue;
      let date = dateOf(row[map.date]); const desc = clean(row[map.desc]), src = opt.kind || map.kind, val = i => i >= 0 ? amountOf(row[i]) : null; let amount;
      if (!date || !desc || /^סה["״']?כ/.test(desc)) continue;
      if (map.debit >= 0 || map.credit >= 0) amount = Math.abs(val(map.credit) || 0) - Math.abs(val(map.debit) || 0); else { const a = val(map.amount); if (a === null) continue; amount = src === 'card' ? -a : a; }
      amount = round(amount); if (!amount) continue;
      const cur = map.currency >= 0 ? clean(row[map.currency]) : ''; if (cur && !/₪|ש"ח|ש״ח|שח|שקל|ILS|NIS/i.test(cur)) { foreign++; continue; }
      const note = map.note >= 0 ? clean(row[map.note]) : '', inst = src === 'card' && note.match(/תשלום (\d+) מתוך (\d+)/); if (inst && +inst[1] > 1) date = shiftDate(date, +inst[1] - 1);
      items.push({ date, desc: desc.slice(0, 120), amount, note: note.slice(0, 120), source: src, ref: map.ref >= 0 ? clean(row[map.ref]) : '' });
    }
  }
  charge = opt.chargeMonth || charge; for (const t of items) if (t.source === 'card') t.chargeMonth = charge || addMonths(t.date.slice(0, 7), 1);
  return { items, kind: kind || 'bank', charge, foreign, sample: sheets.reduce((a, c) => c.length > a.length ? c : a, []).filter(r => r.some(x => clean(x))).slice(0, 12).map(r => r.map(clean)) };
}
