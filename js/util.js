// Majhne pomožne funkcije: varno sestavljanje HTML, datumi, denar, slike.

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function val(v) {
  if (v == null || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(val).join('');
  return esc(String(v));
}

// html`<p>${x}</p>` – vse vrednosti so escapirane, razen raw() in ugnezdenih html``.
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < vals.length) out += val(vals[i]); });
  return new Raw(out);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));

// ---------- Datumi (vedno lokalni čas) ----------
export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function startOfWeek(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const wd = (x.getDay() + 6) % 7; return addDays(x, -wd); }
export function localIso(dateStr, timeStr) { return new Date(`${dateStr}T${timeStr || '08:00'}:00`).toISOString(); }

export const DAYS = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
export const DAYS_LONG = ['nedelja', 'ponedeljek', 'torek', 'sreda', 'četrtek', 'petek', 'sobota'];
export const MONTHS = ['januar', 'februar', 'marec', 'april', 'maj', 'junij', 'julij', 'avgust', 'september', 'oktober', 'november', 'december'];
export const MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'avg', 'sep', 'okt', 'nov', 'dec'];

export function fmtDate(v) { if (!v) return ''; const d = typeof v === 'string' && v.length === 10 ? parseYmd(v) : new Date(v); return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`; }
export function fmtDateShort(v) { const d = new Date(v); return `${d.getDate()}. ${d.getMonth() + 1}.`; }
export function fmtDayLong(d) { return `${DAYS_LONG[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`; }
export function fmtDur(min) { if (min == null || isNaN(min)) return '–'; min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? `${h} h ${m ? m + ' min' : ''}`.trim() : `${m} min`; }

// ---------- Denar ----------
const eurFmt = new Intl.NumberFormat('sl-SI', { style: 'currency', currency: 'EUR' });
const eur0Fmt = new Intl.NumberFormat('sl-SI', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
export const eur = (n) => eurFmt.format(Number(n) || 0);
export const eur0 = (n) => eur0Fmt.format(Number(n) || 0);
export const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? 0 : n; };

// ---------- Slike: stiskanje pred nalaganjem ----------
async function loadBitmap(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* naprej */ }
  }
  return await new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

function toBlob(src, maxSide, quality) {
  const w = src.width, h = src.height;
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
}

// Vrne { full, thumb } – full do 1600 px (~200–350 KB), thumb 360 px (~20 KB).
export async function compressImage(file, { max = 1600, q = 0.72 } = {}) {
  const bmp = await loadBitmap(file);
  const full = await toBlob(bmp, max, q);
  const thumb = await toBlob(bmp, 360, 0.6);
  if (bmp.close) bmp.close();
  return { full, thumb };
}

export function debounce(fn, ms = 200) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

export function telHref(p) { return 'tel:' + String(p || '').replace(/[^\d+]/g, ''); }
export function mapsHref(addr) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr || ''); }

// Cena paketa brez dodatkov (upsells)
export const upSum = (j) => (j.upsells || []).reduce((a, u) => a + num(u.price), 0);
export const basePrice = (j) => num(j.price) - upSum(j);
