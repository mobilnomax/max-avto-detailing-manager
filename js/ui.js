// Skupni gradniki vmesnika: spodnji list (obrazci), obvestila, pregledovalnik slik, ikone.
import { html, raw, $, esc } from './util.js';

// ---------- Ikone (inline SVG, brez zunanjih knjižnic) ----------
const P = {
  today: '<path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><circle cx="12" cy="14.5" r="2.2" fill="currentColor" stroke="none"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chart: '<path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chevL: '<path d="M14 6l-6 6 6 6"/>',
  chevR: '<path d="M10 6l6 6-6 6"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3.5 6l8.5 7 8.5-7"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  car: '<path d="M3 15l2-5.5A2 2 0 0 1 6.9 8h10.2a2 2 0 0 1 1.9 1.5L21 15v3a1 1 0 0 1-1 1h-1.5a1 1 0 0 1-1-1v-1h-11v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><circle cx="7.5" cy="14" r="1" fill="currentColor"/><circle cx="16.5" cy="14" r="1" fill="currentColor"/>',
  camera: '<path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  alert: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.3" r=".9" fill="currentColor"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  euro: '<path d="M17.5 6.5A7 7 0 1 0 17.5 17.5"/><path d="M4 10.5h9M4 13.5h9"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.4"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  gallery: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="M21 16l-5-5-8 8"/>',
  folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  pdf: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><text x="12" y="17" font-size="6" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="sans-serif">PDF</text>',
  clip: '<path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/>',
  box: '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
  upload: '<path d="M12 16V5M7 10l5-5 5 5M5 20h14"/>',
  logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
};
export const icon = (n, cls = '') => raw(`<svg class="i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`);

// ---------- Obvestilo ----------
let toastT;
export function toast(msg, kind = '') {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.className = 'toast show ' + kind; t.textContent = msg;
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600);
}

// ---------- Spodnji list z obrazcem ----------
// openSheet({ title, body: html``, submit: 'Shrani', danger: {label, onClick}, onSubmit(fd, form) => Promise<bool|void>, onOpen(form) })
export function openSheet(o) {
  closeSheet();
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = html`
    <div class="sheet-bg" data-close></div>
    <form class="sheet" novalidate>
      <div class="sheet-head">
        <h2>${o.title}</h2>
        <button type="button" class="icon-btn" data-close aria-label="Zapri">${icon('x')}</button>
      </div>
      <div class="sheet-body">${o.body}</div>
      <div class="sheet-foot">
        ${o.danger ? html`<button type="button" class="btn ghost danger" data-danger>${o.danger.label}</button>` : ''}
        ${o.submit === false ? '' : html`<button type="submit" class="btn primary grow">${o.submit || 'Shrani'}</button>`}
      </div>
    </form>`.s;
  document.body.append(wrap);
  document.body.classList.add('noscroll');
  const form = wrap.querySelector('form');
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });
  if (o.danger) wrap.querySelector('[data-danger]').addEventListener('click', () => o.danger.onClick(form));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const bad = [...form.querySelectorAll('[required]')].find((el) => !String(el.value).trim());
    if (bad) { bad.focus(); bad.classList.add('invalid'); toast('Izpolni označena polja.', 'err'); return; }
    const btn = form.querySelector('[type=submit]');
    if (btn) { btn.disabled = true; btn.textContent = 'Shranjujem…'; }
    try {
      const r = await o.onSubmit(new FormData(form), form);
      if (r !== false) closeSheet();
    } catch (err) {
      console.error(err); toast('Napaka: ' + (err.message || err), 'err');
    } finally {
      if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = o.submit || 'Shrani'; }
    }
  });
  requestAnimationFrame(() => wrap.classList.add('open'));
  if (o.onOpen) o.onOpen(form);
  return form;
}
export function closeSheet() {
  document.querySelectorAll('.sheet-wrap').forEach((w) => w.remove());
  document.body.classList.remove('noscroll');
}

// Potrditev znotraj strani (confirm() v nekaterih okoljih ne deluje).
export function confirmSheet(title, text, label = 'Izbriši') {
  return new Promise((res) => {
    let done = false;
    openSheet({
      title, submit: label,
      body: html`<p class="muted">${text}</p>`,
      onSubmit: async () => { done = true; res(true); },
    });
    const obs = new MutationObserver(() => { if (!document.querySelector('.sheet-wrap')) { obs.disconnect(); if (!done) res(false); } });
    obs.observe(document.body, { childList: true });
  });
}

// ---------- Pregledovalnik slik ----------
// items: [{ url, caption, onDelete? }]
export function openViewer(items, start = 0) {
  const v = document.createElement('div');
  v.className = 'viewer';
  v.innerHTML = html`
    <div class="viewer-track">${items.map((it, i) => html`
      <figure data-i="${i}"><img src="${it.url}" alt="${it.caption || 'Slika'}"><figcaption>${it.caption || ''}</figcaption></figure>`)}
    </div>
    <div class="viewer-bar">
      <button class="icon-btn light" data-prev aria-label="Prejšnja">${icon('chevL')}</button>
      <span class="viewer-count"></span>
      <button class="icon-btn light" data-next aria-label="Naslednja">${icon('chevR')}</button>
      <span class="grow"></span>
      ${items.some((x) => x.onDelete) ? html`<button class="icon-btn light" data-del aria-label="Izbriši">${icon('trash')}</button>` : ''}
      <button class="icon-btn light" data-x aria-label="Zapri">${icon('x')}</button>
    </div>`.s;
  document.body.append(v); document.body.classList.add('noscroll');
  const track = v.querySelector('.viewer-track');
  const count = v.querySelector('.viewer-count');
  const cur = () => Math.round(track.scrollLeft / track.clientWidth);
  const upd = () => { count.textContent = `${cur() + 1} / ${items.length}`; };
  const go = (n) => { n = Math.max(0, Math.min(items.length - 1, n)); track.scrollTo({ left: n * track.clientWidth, behavior: 'smooth' }); };
  const close = () => { v.remove(); document.body.classList.remove('noscroll'); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(cur() + 1); if (e.key === 'ArrowLeft') go(cur() - 1); };
  document.addEventListener('keydown', key);
  track.addEventListener('scroll', upd, { passive: true });
  v.querySelector('[data-x]').onclick = close;
  v.querySelector('[data-prev]').onclick = () => go(cur() - 1);
  v.querySelector('[data-next]').onclick = () => go(cur() + 1);
  const del = v.querySelector('[data-del]');
  if (del) del.onclick = async () => { const it = items[cur()]; if (!it.onDelete) return; close(); await it.onDelete(); };
  requestAnimationFrame(() => { track.scrollLeft = start * track.clientWidth; upd(); });
}

// ---------- Kamera v aplikaciji ----------
// Vrne Promise<Blob[] | null>. Najprej poskusi kamero znotraj aplikacije (getUserMedia),
// če ni na voljo, odpre sistemsko izbiro s kamero (capture).
function pickWithCapture() {
  return new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', 'environment'); i.hidden = true;
    i.onchange = () => { res(i.files.length ? [...i.files] : null); i.remove(); };
    i.addEventListener('cancel', () => { res(null); i.remove(); });
    document.body.append(i); i.click();
  });
}
export async function snapPhotos({ single = false, title = 'Slikaj' } = {}) {
  if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) return pickWithCapture();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
  } catch (e) {
    if (e && e.name === 'NotAllowedError') toast('Dovoli dostop do kamere v nastavitvah brskalnika.', 'err');
    return pickWithCapture();
  }
  return new Promise((resolve) => {
    const shots = [];
    const ov = document.createElement('div');
    ov.className = 'camera';
    ov.innerHTML = html`
      <div class="cam-top"><b>${title}</b><span class="cam-count"></span></div>
      <video playsinline muted autoplay></video>
      <div class="cam-flash"></div>
      <div class="cam-strip"></div>
      <div class="cam-bar">
        <button type="button" class="cam-txt" data-c="cancel">Prekliči</button>
        <button type="button" class="cam-shutter" data-c="shot" aria-label="Slikaj"><span></span></button>
        <button type="button" class="cam-txt strong" data-c="done" ${single ? raw('hidden') : ''}>Končano</button>
      </div>`.s;
    document.body.append(ov); document.body.classList.add('noscroll');
    const video = ov.querySelector('video');
    video.srcObject = stream;
    video.play().catch(() => {});
    const count = ov.querySelector('.cam-count'), strip = ov.querySelector('.cam-strip'), done = ov.querySelector('[data-c=done]');
    const upd = () => { count.textContent = shots.length ? `${shots.length} ${shots.length === 1 ? 'slika' : shots.length === 2 ? 'sliki' : shots.length < 5 ? 'slike' : 'slik'}` : ''; done.disabled = !shots.length; };
    upd();
    const finish = (val) => { stream.getTracks().forEach((t) => t.stop()); ov.remove(); document.body.classList.remove('noscroll'); resolve(val); };
    ov.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      if (b.dataset.c === 'cancel') return finish(shots.length ? shots : null);
      if (b.dataset.c === 'done') return finish(shots);
      if (!video.videoWidth) return;
      const c = document.createElement('canvas');
      c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      ov.querySelector('.cam-flash').classList.remove('go'); void ov.offsetWidth; ov.querySelector('.cam-flash').classList.add('go');
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
      if (!blob) return;
      shots.push(blob);
      if (single) return finish(shots);
      const im = document.createElement('img'); im.src = URL.createObjectURL(blob); strip.append(im); strip.scrollLeft = strip.scrollWidth;
      upd();
    });
  });
}

export const STATUS = {
  planned: { label: 'Načrtovano', cls: 'st-planned' },
  in_progress: { label: 'V teku', cls: 'st-progress' },
  done: { label: 'Zaključeno', cls: 'st-done' },
  cancelled: { label: 'Preklicano', cls: 'st-cancel' },
};
export const statusPill = (s) => html`<span class="pill ${STATUS[s]?.cls || ''}">${STATUS[s]?.label || s}</span>`;
export const PAY = { gotovina: 'Gotovina', kartica: 'Kartica', nakazilo: 'Nakazilo' };
export { esc };
