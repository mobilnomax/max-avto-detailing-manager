// Podatkovna plast. Ista oblika za Supabase (pravi podatki) in demo (podatki v tem brskalniku).
import { CONFIG } from './config.js';
import { uid, ymd, addDays, localIso } from './util.js';
import { demoSeed } from './demo-data.js';

export const isDemo = !(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);

// q = { eq:{f:v}, gte:{f:v}, lt:{f:v}, in:{f:[..]}, order:['f','asc'|'desc'], limit:n }
function applyLocal(rows, q = {}) {
  let r = rows.slice();
  for (const [k, v] of Object.entries(q.eq || {})) r = r.filter((x) => x[k] === v);
  for (const [k, v] of Object.entries(q.gte || {})) r = r.filter((x) => x[k] != null && x[k] >= v);
  for (const [k, v] of Object.entries(q.lt || {})) r = r.filter((x) => x[k] != null && x[k] < v);
  for (const [k, v] of Object.entries(q.in || {})) r = r.filter((x) => v.includes(x[k]));
  if (q.order) {
    const [f, dir] = q.order; const s = dir === 'desc' ? -1 : 1;
    r.sort((a, b) => (a[f] ?? '') > (b[f] ?? '') ? s : (a[f] ?? '') < (b[f] ?? '') ? -s : 0);
  }
  if (q.limit) r = r.slice(0, q.limit);
  return r;
}

// ---------------- DEMO ----------------
const LS_KEY = 'sp-demo-v4';
function demoBackend() {
  let state;
  try { state = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { state = null; }
  if (!state) state = demoSeed();
  if (!state.documents) state.documents = demoSeed().documents; // starejši demo podatki
  const save = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* poln ali nedosegljiv */ } };
  save();

  // Slike v demo načinu: IndexedDB, sicer samo v pomnilniku.
  const mem = new Map();
  let idb = null;
  const idbReady = new Promise((res) => {
    try {
      const rq = indexedDB.open('sp-demo-media', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('m');
      rq.onsuccess = () => { idb = rq.result; res(); };
      rq.onerror = () => res();
    } catch (e) { res(); }
  });
  const idbPut = async (k, blob) => { await idbReady; if (!idb) return; await new Promise((r) => { const t = idb.transaction('m', 'readwrite'); t.objectStore('m').put(blob, k); t.oncomplete = r; t.onerror = r; }); };
  const idbGet = async (k) => { await idbReady; if (!idb) return null; return new Promise((r) => { const t = idb.transaction('m'); const g = t.objectStore('m').get(k); g.onsuccess = () => r(g.result || null); g.onerror = () => r(null); }); };
  const urls = new Map();

  let session = null;
  try { session = JSON.parse(sessionStorage.getItem('sp-demo-session') || 'null'); } catch (e) { /* */ }

  return {
    mode: 'demo',
    async session() { return session; },
    async signIn(role) {
      const p = state.profiles.find((x) => x.role === role) || state.profiles[0];
      session = { user: { id: p.id, email: p.email }, profile: p };
      try { sessionStorage.setItem('sp-demo-session', JSON.stringify(session)); } catch (e) { /* */ }
      return session;
    },
    async signOut() { session = null; try { sessionStorage.removeItem('sp-demo-session'); } catch (e) { /* */ } },
    async list(t, q) {
      if (['expenses', 'incomes'].includes(t) && session?.profile.role !== 'admin') return [];
      return applyLocal(state[t] || [], q).map((x) => ({ ...x }));
    },
    async get(t, id) { const r = (state[t] || []).find((x) => x.id === id); return r ? { ...r } : null; },
    async insert(t, obj) {
      const row = { id: uid(), created_at: new Date().toISOString(), ...obj };
      (state[t] = state[t] || []).push(row); save(); return { ...row };
    },
    async update(t, id, patch) {
      const r = (state[t] || []).find((x) => x.id === id); if (!r) throw new Error('Ni najdeno');
      Object.assign(r, patch); save(); return { ...r };
    },
    async remove(t, id) { state[t] = (state[t] || []).filter((x) => x.id !== id); save(); },
    async upload(path, blob) { mem.set(path, blob); await idbPut(path, blob); return path; },
    async removeFiles(paths) { paths.forEach((p) => mem.delete(p)); },
    async urls(paths) {
      const out = {};
      for (const p of paths) {
        if (!p) continue;
        if (urls.has(p)) { out[p] = urls.get(p); continue; }
        if (p.startsWith('demo:doc')) continue; // vzorčni dokumenti nimajo vsebine
        if (p.startsWith('data:') || p.startsWith('demo:')) { out[p] = demoPicture(p); urls.set(p, out[p]); continue; }
        const b = mem.get(p) || (await idbGet(p));
        if (b) { const u = URL.createObjectURL(b); urls.set(p, u); out[p] = u; }
      }
      return out;
    },
    async rpc() { throw new Error('V demo načinu ni na voljo.'); },
    reset() { state = demoSeed(); save(); },
  };
}

// Narisane vzorčne "fotografije" za demo (ni pravih slik).
function demoPicture(key) {
  const hue = [...key].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  const after = key.includes(':po');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},25%,${after ? 82 : 62}%)"/><stop offset="1" stop-color="hsl(${hue},20%,${after ? 60 : 38}%)"/></linearGradient></defs><rect width="160" height="120" fill="url(#g)"/><path d="M22 82 L36 58 Q42 50 54 49 L104 49 Q116 50 124 58 L140 78 L140 92 L22 92 Z" fill="hsl(${hue},45%,${after ? 42 : 30}%)"/><path d="M48 58 L58 53 L100 53 L112 60 Z" fill="hsl(${hue},30%,${after ? 85 : 55}%)" opacity=".8"/><circle cx="50" cy="92" r="11" fill="#1d1f22"/><circle cx="114" cy="92" r="11" fill="#1d1f22"/><circle cx="50" cy="92" r="4" fill="#9aa"/><circle cx="114" cy="92" r="4" fill="#9aa"/>${after ? '<path d="M120 30l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff"/>' : '<g fill="#4a3b2a" opacity=".55"><circle cx="70" cy="70" r="5"/><circle cx="92" cy="78" r="4"/><circle cx="110" cy="68" r="3"/></g>'}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// ---------------- SUPABASE ----------------
async function supaBackend() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');
  const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const BUCKET = 'media';
  const urlCache = new Map(); // path -> { url, exp }

  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  async function loadProfile(user) {
    const { data } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    return data || { id: user.id, name: user.email, role: 'worker' };
  }

  return {
    mode: 'supabase',
    async session() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      return { user: data.session.user, profile: await loadProfile(data.session.user) };
    },
    async signIn(email, password) {
      const data = ok(await sb.auth.signInWithPassword({ email, password }));
      return { user: data.user, profile: await loadProfile(data.user) };
    },
    async signOut() { await sb.auth.signOut(); },
    async list(t, q = {}) {
      let r = sb.from(t).select('*');
      for (const [k, v] of Object.entries(q.eq || {})) r = r.eq(k, v);
      for (const [k, v] of Object.entries(q.gte || {})) r = r.gte(k, v);
      for (const [k, v] of Object.entries(q.lt || {})) r = r.lt(k, v);
      for (const [k, v] of Object.entries(q.in || {})) r = r.in(k, v);
      if (q.order) r = r.order(q.order[0], { ascending: q.order[1] !== 'desc', nullsFirst: false });
      r = r.limit(q.limit || 5000);
      return ok(await r);
    },
    async get(t, id) { return ok(await sb.from(t).select('*').eq('id', id).maybeSingle()); },
    async insert(t, obj) { return ok(await sb.from(t).insert(obj).select().single()); },
    async update(t, id, patch) { return ok(await sb.from(t).update(patch).eq('id', id).select().single()); },
    async remove(t, id) { ok(await sb.from(t).delete().eq('id', id)); },
    async rpc(fn, args = {}) { return ok(await sb.rpc(fn, args)); },
    async upload(path, blob) {
      ok(await sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || 'application/octet-stream', cacheControl: '31536000', upsert: false }));
      return path;
    },
    async removeFiles(paths) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); },
    async urls(paths) {
      const out = {}; const need = [];
      const now = Date.now();
      for (const p of paths) {
        if (!p) continue;
        const c = urlCache.get(p);
        if (c && c.exp > now) out[p] = c.url; else need.push(p);
      }
      if (need.length) {
        const { data } = await sb.storage.from(BUCKET).createSignedUrls([...new Set(need)], 60 * 60 * 6);
        for (const d of data || []) if (d.signedUrl) { out[d.path] = d.signedUrl; urlCache.set(d.path, { url: d.signedUrl, exp: now + 1000 * 60 * 60 * 5 }); }
      }
      return out;
    },
  };
}

export const db = isDemo ? demoBackend() : await supaBackend();
export { ymd, addDays, localIso };
