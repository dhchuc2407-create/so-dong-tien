// Két dữ liệu: mã hóa AES-GCM 256 bit, khóa sinh từ mật khẩu bằng PBKDF2-SHA256.
// Mật khẩu và khóa chỉ nằm trong bộ nhớ khi app đang mở, không bao giờ được ghi xuống máy.
const APP = 'so-dong-tien';
const ITER = 600000;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function derive(password, salt, iter) {
  const raw = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function newKey(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { key: await derive(password, salt, ITER), salt: b64(salt), iter: ITER };
}
export async function seal(k, state) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(APP) }, k.key, enc.encode(JSON.stringify(state)));
  return { app: APP, enc: 1, salt: k.salt, iter: k.iter, iv: b64(iv), ct: b64(ct), rev: state.rev, at: new Date().toISOString() };
}
export async function unseal(box, password) {
  if (box?.app !== APP || box.enc !== 1 || !(box.iter >= 100000 && box.iter <= 5000000)) throw new Error('File không phải bản sao lưu của app này.');
  const k = { key: await derive(password, unb64(box.salt), box.iter), salt: box.salt, iter: box.iter };
  let pt;
  try { pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode(APP) }, k.key, unb64(box.ct)); }
  catch { throw new Error('Sai mật khẩu.'); }
  return { k, state: JSON.parse(dec.decode(pt)) };
}

// ---- Lưu trên máy (IndexedDB) ----
let dbp;
function db() {
  return dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open(APP, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; no(r.error); };
  });
}
async function run(mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction('kv', mode), q = fn(t.objectStore('kv'));
    t.oncomplete = () => ok(q?.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
export const loadBox = () => run('readonly', s => s.get('box'));
export const wipe = () => run('readwrite', s => s.clear());
export const getMeta = k => run('readonly', s => s.get('meta:' + k));
export const setMeta = (k, v) => run('readwrite', s => s.put(v, 'meta:' + k));

// Ghi có kiểm tra phiên bản: nếu một cửa sổ khác đã lưu bản mới hơn thì từ chối, tránh ghi đè.
export async function saveBox(box, expectRev) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction('kv', 'readwrite'), s = t.objectStore('kv');
    let clash = false;
    const g = s.get('box');
    g.onsuccess = () => {
      if (expectRev !== null && g.result && g.result.rev !== expectRev) { clash = true; return; }
      s.put(box, 'box');
    };
    t.oncomplete = () => clash ? no(new Error('CLASH')) : ok();
    t.onerror = t.onabort = () => no(t.error);
  });
}
