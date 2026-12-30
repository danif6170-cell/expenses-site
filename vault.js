'use strict';
// כספת: קובץ אחד מוצפן במאגר הפרטי. ההצפנה והפענוח נעשים רק במכשיר.
const REPO = 'danif6170-cell/expenses-data', FILE = 'data.enc', API = 'https://api.github.com/repos/' + REPO;
const vErr = (he, code) => Object.assign(Error(he), { he, code });
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
const pipe = async (u, t) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(t)).arrayBuffer());
async function derive(pass, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function gh(token, path = '', opt = {}) {
  let r; try { r = await fetch(API + path, { cache: 'no-store', ...opt, headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' } }); } catch { throw vErr('אין גישה לגיטהאב. בודקים את החיבור לרשת ואת הסינון', 'net'); }
  if (r.status === 401) throw vErr('מפתח הגיטהאב לא תקין או שפג תוקפו', 'token');
  if (r.status === 403 || r.status === 429) throw vErr('למפתח הגיטהאב אין הרשאת כתיבה, או שהגעת למגבלת השימוש', 'token');
  return r;
}
// המפתח נשמר בדפדפן בצורה שאי אפשר לייצא. הסיסמה עצמה לא נשמרת
const device = (mode, f) => new Promise((ok, no) => { const q = indexedDB.open('expenses', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onerror = () => no(q.error); q.onsuccess = () => { const t = q.result.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => { q.result.close(); ok(r && r.result); }; t.onerror = () => no(t.error); }; });
const Device = { get: k => device('readonly', s => s.get(k)), set: (k, v) => device('readwrite', s => { s.put(v, k); }), clear: () => device('readwrite', s => { s.clear(); }) };

class Vault {
  constructor(token, key, salt) { Object.assign(this, { token, key, salt, sha: null, data: null, line: Promise.resolve() }); }
  static async raw(token) {
    const r = await gh(token, '/contents/' + FILE);
    if (r.status === 404) { if ((await gh(token)).status !== 200) throw vErr(`המפתח לא מגיע למאגר ${REPO}. בודקים שהמאגר קיים ושנבחר ביצירת המפתח`, 'token'); return null; }
    if (!r.ok) throw vErr('גיטהאב לא ענה כצפוי. אפשר לנסות שוב', 'net');
    const j = await r.json(); let c = j.content;
    if (!c) { const b = await gh(token, '/git/blobs/' + j.sha); if (!b.ok) throw vErr('גיטהאב לא ענה כצפוי. אפשר לנסות שוב', 'net'); c = (await b.json()).content; }
    return { sha: j.sha, box: JSON.parse(new TextDecoder().decode(unb64(c))) };
  }
  static async connect(token, pass, create) {
    const f = await Vault.raw(token);
    if (!f) { if (!create) throw vErr('עוד אין קובץ נתונים', 'empty'); if (pass.length < 12) throw vErr('הסיסמה צריכה להכיל לפחות 12 תווים'); const salt = crypto.getRandomValues(new Uint8Array(16)), v = new Vault(token, await derive(pass, salt), salt); v.data = {}; await v.put({ months: {}, shops: {} }); return v; }
    const salt = unb64(f.box.salt), v = new Vault(token, await derive(pass, salt), salt); await v.open(f); return v;
  }
  async open(f) {
    let u; try { u = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.box.iv) }, this.key, unb64(f.box.data)); } catch { throw vErr('סיסמת ההצפנה שגויה', 'pass'); }
    this.data = JSON.parse(new TextDecoder().decode(await pipe(new Uint8Array(u), new DecompressionStream('gzip')))); this.sha = f.sha;
  }
  async load() { const f = await Vault.raw(this.token); if (!f) throw vErr('קובץ הנתונים לא נמצא במאגר', 'empty'); if (f.sha !== this.sha) await this.open(f); return this.data; }
  async put(d) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), z = await pipe(new TextEncoder().encode(JSON.stringify(d)), new CompressionStream('gzip'));
    const box = { v: 1, salt: b64(this.salt), iv: b64(iv), data: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, z))) };
    const r = await gh(this.token, '/contents/' + FILE, { method: 'PUT', body: JSON.stringify({ message: 'update', content: b64(new TextEncoder().encode(JSON.stringify(box))), ...(this.sha && { sha: this.sha }) }) });
    if (r.status === 409 || r.status === 422) return false; if (r.status === 404) throw vErr('למפתח הגיטהאב אין הרשאת כתיבה למאגר', 'token'); if (!r.ok) throw vErr('השמירה בגיטהאב לא הצליחה. אפשר לנסות שוב', 'net');
    this.sha = (await r.json()).content.sha; this.data = d; return true;
  }
  // אם מכשיר אחר שמר בינתיים, קוראים מחדש ומחילים את אותו שינוי על הגרסה החדשה
  change(fn) {
    const p = this.line.then(async () => { for (let i = 0; i < 4; i++) { if (!this.data || i) { this.sha = null; await this.load(); } const d = structuredClone(this.data); if (fn(d) === false) return this.data; if (await this.put(d)) return d; await new Promise(r => setTimeout(r, 700)); } throw vErr('הנתונים השתנו במכשיר אחר. מנסים שוב'); });
    this.line = p.catch(() => {}); return p;
  }
}

// כניסה בשם משתמש וסיסמה: מפתח הגישה שמור באתר כשהוא מוצפן, ורק השם והסיסמה יחד פותחים אותו
async function loginKey(user, pass, salt) {
  const S = crypto.subtle, k = await S.importKey('raw', new TextEncoder().encode(user.trim().toLowerCase().normalize('NFC') + '\u0000' + pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return S.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 2000000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function sealLogin(user, pass, token) { const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)); return { v: 1, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await loginKey(user, pass, salt), new TextEncoder().encode(token)))) }; }
async function openLogin(user, pass, box) { try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, await loginKey(user, pass, unb64(box.salt)), unb64(box.data))); } catch { throw vErr('שם המשתמש או הסיסמה שגויים', 'pass'); } }
