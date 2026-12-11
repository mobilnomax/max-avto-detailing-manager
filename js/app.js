import { db, isDemo } from './db.js';
import { CONFIG } from './config.js';
import {
  html, raw, $, $$, uid, ymd, hm, parseYmd, addDays, startOfWeek, localIso, DAYS, MONTHS,
  fmtDate, fmtDateShort, fmtDayLong, fmtDur, eur, num, compressImage, debounce, telHref, mapsHref, basePrice, upSum,
} from './util.js';
import { icon, toast, openSheet, closeSheet, confirmSheet, openViewer, snapPhotos, statusPill, STATUS, PAY } from './ui.js';
import { financeView, setFinTab } from './finance.js';
import { zalogaView, needsBuy } from './zaloga.js';
import { smsView } from './sms.js';
import { getForecast, wIcon, W_LABEL } from './weather.js';

// ---------------- Stanje ----------------
export const S = {
  session: null, profile: null, admin: false,
  packages: [], customers: [], vehicles: [],
  day: ymd(new Date()),
  timers: [],
};
const app = $('#app');

export async function loadRefs() {
  const [packages, customers, vehicles] = await Promise.all([
    db.list('packages', { order: ['sort', 'asc'] }),
    db.list('customers', { order: ['name', 'asc'] }),
    db.list('vehicles', {}),
  ]);
  S.packages = packages; S.customers = customers; S.vehicles = vehicles;
}
const cust = (id) => S.customers.find((c) => c.id === id);
const veh = (id) => S.vehicles.find((v) => v.id === id);
const vehLabel = (v) => v ? [v.make, v.model].filter(Boolean).join(' ') + (v.plate ? ` · ${v.plate}` : '') : '';
const custVehicles = (cid) => S.vehicles.filter((v) => v.customer_id === cid);

// Dve ploščici za dodajanje slik: kamera (slikaj takoj) in galerija (več naenkrat).
function addTiles(kind, { job = '', customer = '' }) {
  return html`
    <button type="button" class="thumb add cam" data-act="camera" data-kind="${kind}" data-job="${job}" data-customer="${customer}">${icon('camera')}<span>Slikaj</span></button>
    <label class="thumb add gal">${icon('gallery')}<span>Galerija</span>
      <input type="file" accept="image/*" multiple hidden data-upload="${kind}" data-job="${job}" data-customer="${customer}">
    </label>`;
}

// ---------------- Ogrodje ----------------
function shell(active, content, opts = {}) {
  const nav = [
    ['danes', 'today', 'Danes'],
    ['stranke', 'users', 'Stranke'],
    ['__new', 'plus', 'Novo delo'],
    ['dokumenti', 'folder', 'Dokumenti'],
    S.admin ? ['finance', 'chart', 'Finance'] : null,
    ['vec', 'more', 'Več'],
  ].filter(Boolean);
  return html`
    ${opts.top || ''}
    <main class="main">${content}</main>
    <nav class="tabbar" aria-label="Glavni meni">
      ${nav.map(([r, ic, label]) => r === '__new'
        ? html`<button class="tab tab-new" data-act="new-job" aria-label="${label}"><span>${icon(ic)}</span></button>`
        : html`<a class="tab ${active === r ? 'on' : ''}" href="#${r}">${icon(ic)}<span>${label}</span></a>`)}
    </nav>`;
}
const topbar = (title, back, actions = '') => html`
  <header class="topbar">
    ${back ? html`<button class="icon-btn" data-act="back" data-fallback="${back}" aria-label="Nazaj">${icon('back')}</button>` : ''}
    <h1 class="topbar-title">${title}</h1>
    <div class="topbar-act">${actions}</div>
  </header>`;

function render(view) { app.innerHTML = view.s; window.scrollTo(0, 0); }
function clearTimers() { S.timers.forEach(clearInterval); S.timers = []; }

// ---------------- Usmerjanje ----------------
async function route() {
  clearTimers(); closeSheet();
  if (!S.session) return loginView();
  const h = decodeURIComponent(location.hash.slice(1)) || 'danes';
  try {
    if (h === 'danes') return await todayView();
    if (h.startsWith('delo-')) return await jobView(h.slice(5));
    if (h === 'stranke') return await customersView();
    if (h.startsWith('stranka-')) return await customerView(h.slice(8));
    if (h === 'finance' && S.admin) return await financeView({ app, shell, topbar, S });
    if (h === 'projekcija' && S.admin) { setFinTab('projekcija'); return await financeView({ app, shell, topbar, S }); }
    if (h === 'cenik') return await priceListView();
    if (h === 'dokumenti') return await docsView();
    if (h === 'zaloga') return await zalogaView({ app, shell, topbar, S });
    if (h === 'sms' && S.admin) return await smsView({ app, shell, topbar, S });
    if (h === 'vec') return await moreView();
    location.hash = 'danes';
  } catch (e) {
    console.error(e);
    render(shell('', html`<div class="empty"><p>Nalaganje ni uspelo.</p><p class="muted">${e.message}</p><button class="btn" data-act="reload">Poskusi znova</button></div>`));
  }
}
let navCount = 0;
window.addEventListener('hashchange', () => { navCount++; route(); });
export const rerender = route;

// ---------------- Prijava ----------------
function loginView() {
  render(html`
    <div class="login">
      <h1 class="login-logo"><img src="img/logo-gold.png" alt="MAX – mobilni detailing" width="720" height="380"></h1>
      <p class="muted">Urnik, stranke in dela na terenu.</p>
      ${isDemo ? html`
        <div class="demo-note">Demo način – vzorčni podatki, shranjeni samo v tem brskalniku.</div>
        <button class="btn primary big" data-act="demo-login" data-role="admin">Vstopi kot lastnica</button>
        <button class="btn big" data-act="demo-login" data-role="worker">Vstopi kot Max (teren)</button>`
      : html`
        <form id="loginForm" class="stack-form">
          <label>E-pošta<input name="email" type="email" autocomplete="username" required></label>
          <label>Geslo<input name="password" type="password" autocomplete="current-password" required></label>
          <button class="btn primary big" type="submit">Prijava</button>
        </form>`}
    </div>`);
  const f = $('#loginForm');
  if (f) f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    try { setSession(await db.signIn(fd.get('email').trim(), fd.get('password'))); await start(); }
    catch (err) { toast(/invalid login/i.test(err.message) ? 'Napačna e-pošta ali geslo.' : 'Prijava ni uspela: ' + err.message, 'err'); }
  });
}
function carArt() {
  return `<svg viewBox="0 0 320 150"><defs><linearGradient id="la" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--acc-2)"/><stop offset="1" stop-color="var(--acc)"/></linearGradient></defs>
  <ellipse cx="160" cy="130" rx="138" ry="10" fill="var(--acc)" opacity=".18"/>
  <path d="M40 104 L62 70 Q72 56 92 54 L214 52 Q236 52 250 66 L282 98 Q288 104 288 112 L288 118 L40 118 Z" fill="url(#la)"/>
  <path d="M96 62 L114 56 L196 56 L224 70 L100 72 Z" fill="#fff" opacity=".55"/>
  <path d="M70 96 H270" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>
  <circle cx="92" cy="118" r="19" fill="#0b0c0f" stroke="#3a3d44" stroke-width="2"/><circle cx="236" cy="118" r="19" fill="#0b0c0f" stroke="#3a3d44" stroke-width="2"/>
  <circle cx="92" cy="118" r="7" fill="var(--acc-2)"/><circle cx="236" cy="118" r="7" fill="var(--acc-2)"/>
  <path d="M262 26l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="var(--acc-2)"/><path d="M290 50l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="var(--acc-2)" opacity=".7"/></svg>`;
}
function setSession(s) { S.session = s; S.profile = s?.profile || null; S.admin = S.profile?.role === 'admin'; }

// ---------------- DANES / TEDEN ----------------
async function todayView() {
  const sel = parseYmd(S.day);
  const ws = startOfWeek(sel);
  const we = addDays(ws, 7);
  const jobs = await db.list('jobs', { gte: { scheduled_at: ws.toISOString() }, lt: { scheduled_at: we.toISOString() }, order: ['scheduled_at', 'asc'] });
  const todayKey = ymd(new Date());
  const byDay = {};
  for (const j of jobs) { const k = ymd(new Date(j.scheduled_at)); (byDay[k] = byDay[k] || []).push(j); }
  const dayJobs = (byDay[S.day] || []).filter((j) => j.status !== 'cancelled');
  const docCount = {};
  if (dayJobs.length) for (const d of await db.list('documents', { in: { job_id: dayJobs.map((j) => j.id) } })) docCount[d.job_id] = (docCount[d.job_id] || 0) + 1;
  for (const j of dayJobs) j._docs = (docCount[j.id] || 0) + (j.linked_docs || []).length;
  const cancelled = (byDay[S.day] || []).filter((j) => j.status === 'cancelled');
  const nextId = S.day === todayKey ? (dayJobs.find((j) => j.status === 'in_progress') || dayJobs.find((j) => j.status === 'planned'))?.id : null;
  const left = dayJobs.filter((j) => j.status !== 'done').length;
  // Projekcija (samo lastnica): koliko prinese urnik ta teden in ta mesec
  let proj = '';
  if (S.admin) {
    const now = new Date(); const mS = new Date(now.getFullYear(), now.getMonth(), 1), mE = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const cwS = startOfWeek(now), cwE = addDays(cwS, 7);
    const pj = await db.list('jobs', { gte: { scheduled_at: new Date(Math.min(mS, cwS)).toISOString() }, lt: { scheduled_at: new Date(Math.max(mE, cwE)).toISOString() } });
    const live = pj.filter((j) => j.status !== 'cancelled');
    const sumIn = (a, b) => live.filter((j) => { const d = new Date(j.scheduled_at); return d >= a && d < b; }).reduce((t, j) => t + num(j.price), 0);
    const doneIn = (a, b) => live.filter((j) => { const d = new Date(j.scheduled_at); return j.status === 'done' && d >= a && d < b; }).reduce((t, j) => t + num(j.price), 0);
    const wk = sumIn(cwS, cwE), mo = sumIn(mS, mE);
    proj = html`
      <a class="projstrip" href="#projekcija" aria-label="Odpri projekcijo">
        <span><small>Ta teden v urniku</small><b>${eur(wk)}</b><i style="--p:${wk ? (doneIn(cwS, cwE) / wk * 100).toFixed(0) : 0}%"></i></span>
        <span><small>${MONTHS[now.getMonth()].replace(/^./, (c) => c.toUpperCase())} v urniku</small><b>${eur(mo)}</b><i style="--p:${mo ? (doneIn(mS, mE) / mo * 100).toFixed(0) : 0}%"></i></span>
        ${icon('chevR')}
      </a>`;
  }
  const hello = new Date().getHours() < 11 ? 'Dobro jutro' : new Date().getHours() < 18 ? 'Dober dan' : 'Dober večer';

  const [wx, sup] = await Promise.all([
    Promise.race([getForecast(), new Promise((r) => setTimeout(() => r({}), 1500))]),
    db.list('supplies', {}).catch(() => []),
  ]);
  const lowSup = sup.filter(needsBuy);
  const wDay = wx[S.day];
  const week = html`
    <section class="week" aria-label="Teden">
      <div class="week-head">
        <button class="icon-btn" data-act="week" data-d="-7" aria-label="Prejšnji teden">${icon('chevL')}</button>
        <span>${ws.getDate()}. ${MONTHS[ws.getMonth()].slice(0, 3)} – ${addDays(ws, 6).getDate()}. ${MONTHS[addDays(ws, 6).getMonth()].slice(0, 3)}</span>
        <button class="icon-btn" data-act="week" data-d="7" aria-label="Naslednji teden">${icon('chevR')}</button>
      </div>
      <div class="week-days">
        ${[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const d = addDays(ws, i); const k = ymd(d); const list = (byDay[k] || []).filter((j) => j.status !== 'cancelled');
          const done = list.filter((j) => j.status === 'done').length;
          return html`<button class="wd ${k === S.day ? 'sel' : ''} ${k === todayKey ? 'today' : ''}" data-act="day" data-day="${k}" aria-label="${fmtDayLong(d)}, ${list.length} del">
            <span class="wd-n">${DAYS[d.getDay()]}</span><b>${d.getDate()}</b>
            ${wx[k] ? html`<span class="wd-w ${wx[k].icon === 'rain' || wx[k].icon === 'storm' ? 'wet' : ''}">${raw(wIcon(wx[k].icon))}<i>${wx[k].tmax}°</i></span>` : ''}
            <span class="dots">${list.slice(0, 5).map((j) => html`<i class="${j.status === 'done' ? 'd' : j.status === 'in_progress' ? 'p' : ''}"></i>`)}</span>
            <span class="wd-c">${list.length ? `${done}/${list.length}` : ''}</span>
          </button>`;
        })}
      </div>
      ${S.day !== todayKey ? html`<button class="link-btn" data-act="day" data-day="${todayKey}">Nazaj na danes</button>` : ''}
      ${Object.keys(wx).length ? html`<p class="wx-credit">Vreme za Koper: MET Norway (CC BY 4.0)</p>` : ''}
    </section>
    ${wDay && (wDay.icon === 'rain' || wDay.icon === 'storm' || wDay.icon === 'snow') && dayJobs.some((j) => j.status === 'planned') ? html`
      <div class="wxwarn">${raw(wIcon(wDay.icon))}<span><b>${W_LABEL[wDay.icon].replace(/^./, (c) => c.toUpperCase())}${wDay.rain ? `, ${String(wDay.rain).replace('.', ',')} mm` : ''}</b><small>Razmisli, ali je treba zunanja pranja ta dan prestaviti.</small></span></div>` : ''}
    ${lowSup.length ? html`<a class="supwarn" href="#zaloga">${icon('box')}<span><b>Zmanjkuje: ${lowSup.length}</b><small>${lowSup.slice(0, 3).map((x) => x.name).join(', ')}${lowSup.length > 3 ? ' …' : ''}</small></span>${icon('chevR')}</a>` : ''}`;

  const list = dayJobs.length ? html`<ol class="sched">${dayJobs.map((j) => jobRow(j, j.id === nextId))}</ol>`
    : html`<div class="empty"><p>Za ta dan ni vpisanih del.</p><button class="btn primary" data-act="new-job">${icon('plus')} Dodaj delo</button></div>`;

  render(shell('danes', html`
    <section class="hero">
      <div class="brand"><img src="img/logo-mark.png" alt="MAX" width="360" height="170"></div>
      <p class="hero-hi">${hello}, ${S.profile.name}</p>
      <h1>${S.day === todayKey ? 'Danes' : fmtDayLong(sel).replace(/^./, (c) => c.toUpperCase())}</h1>
      <p class="hero-sub">${S.day === todayKey ? fmtDayLong(sel) + ' · ' : ''}${dayJobs.length ? `${dayJobs.length} ${dayJobs.length === 1 ? 'delo' : dayJobs.length === 2 ? 'deli' : dayJobs.length < 5 ? 'dela' : 'del'}${left !== dayJobs.length ? `, še ${left}` : ''}` : 'prost dan'}</p>
    </section>
    ${week}
    ${proj}
    ${list}
    ${cancelled.length ? html`<p class="muted small center">Preklicano: ${cancelled.map((j) => cust(j.customer_id)?.name).join(', ')}</p>` : ''}
  `));
}

function jobRow(j, isNext) {
  const c = cust(j.customer_id); const v = veh(j.vehicle_id); const d = new Date(j.scheduled_at);
  return html`
    <li class="sched-item ${isNext ? 'next' : ''} ${j.status}">
      <a href="#delo-${j.id}" class="sched-link">
        <time class="sched-time">${hm(d)}</time>
        <div class="sched-card">
          ${isNext ? html`<span class="next-tag">${j.status === 'in_progress' ? 'V teku' : 'Naslednje'}</span>` : ''}
          <div class="sched-top"><b>${c?.name || 'Neznana stranka'}</b>${c?.alerts ? html`<span class="alert-dot" title="Posebnosti">${icon('alert')}</span>` : ''}</div>
          <div class="sched-meta">${j.title}${v ? html` · ${vehLabel(v)}` : ''}</div>
          <div class="sched-meta">${icon('pin')} ${j.address || c?.address || '–'}</div>
          <div class="sched-foot">${statusPill(j.status)}${j._docs ? html`<span class="doc-badge">${icon('clip')}${j._docs}</span>` : ''}<span class="price">${eur(j.price)}</span></div>
        </div>
      </a>
    </li>`;
}

// ---------------- DELO ----------------
async function jobView(id) {
  const j = await db.get('jobs', id);
  if (!j) { toast('Delo ne obstaja več.'); location.hash = 'danes'; return; }
  const c = cust(j.customer_id) || (await db.get('customers', j.customer_id));
  const v = veh(j.vehicle_id);
  const photos = await db.list('photos', { eq: { job_id: id }, order: ['created_at', 'asc'] });
  const urls = await db.urls(photos.map((p) => p.thumb_path || p.path));
  const prev = await db.list('jobs', { eq: { customer_id: j.customer_id, status: 'done' }, order: ['scheduled_at', 'desc'], limit: 4 });
  const smsRows = await db.list('sms_log', { eq: { job_id: id } }).catch(() => []);
  const smsTxt = (k) => { const m = smsRows.find((x) => x.kind === k); return m ? `${m.status === 'poslano' ? 'poslan' : m.status === 'napaka' ? 'napaka' : 'v vrsti'} ${fmtDateShort(m.created_at)} ob ${hm(new Date(m.created_at))}` : null; };
  const ownDocs = await db.list('documents', { eq: { job_id: id }, order: ['created_at', 'asc'] });
  const linkedIds = j.linked_docs || [];
  const linkedDocs = linkedIds.length ? await db.list('documents', { in: { id: linkedIds } }) : [];
  const jobDocs = [...linkedDocs, ...ownDocs];
  Object.assign(urls, await db.urls(jobDocs.flatMap((d) => [d.path, d.thumb_path]).filter(Boolean)));
  const d = new Date(j.scheduled_at);
  const canDelete = S.admin || j.created_by === S.session.user.id;

  let action;
  if (j.status === 'planned') action = html`<button class="btn go big" data-act="start-job" data-id="${j.id}">${icon('play')} Začni delo</button>`;
  else if (j.status === 'in_progress') action = html`
    <div class="running"><span class="pulse"></span>V teku <b id="elapsed" data-since="${j.started_at}">0:00</b></div>
    <button class="btn stop big" data-act="finish-job" data-id="${j.id}">${icon('stop')} Zaključi delo</button>`;
  else if (j.status === 'done') action = html`
    <div class="done-box">${icon('check')} Zaključeno ${j.finished_at ? `ob ${hm(new Date(j.finished_at))}` : ''}${j.started_at && j.finished_at ? html` · trajalo ${fmtDur((new Date(j.finished_at) - new Date(j.started_at)) / 60000)}` : ''}</div>
    ${j.paid ? html`<div class="paid-box">${icon('euro')} Plačano${j.payment_method ? ' – ' + PAY[j.payment_method] : ''}</div>`
      : html`<button class="btn primary big" data-act="mark-paid" data-id="${j.id}">${icon('euro')} Označi kot plačano</button>`}`;
  else action = html`<div class="muted">To delo je preklicano.</div><button class="btn" data-act="restore-job" data-id="${j.id}">Obnovi</button>`;

  const group = (kind, title) => {
    const list = photos.filter((p) => p.kind === kind);
    return html`
      <div class="pgroup">
        <h3>${title} <span class="muted">${list.length || ''}</span></h3>
        <div class="pgrid">
          ${list.map((p) => html`<button class="thumb" data-act="view-photo" data-job="${j.id}" data-kind="${kind}" data-pid="${p.id}"><img loading="lazy" src="${urls[p.thumb_path || p.path] || ''}" alt="${title}"></button>`)}
          ${addTiles(kind, { job: j.id, customer: j.customer_id })}
        </div>
      </div>`;
  };

  render(shell('', html`
    <section class="job-head">
      <div class="job-when">${fmtDayLong(d)} · <b>${hm(d)}</b> · ${fmtDur(j.duration_min)}</div>
      <h1>${c?.name || 'Stranka'}</h1>
      <div class="job-sub">${j.title}${(j.upsells || []).length ? ` + ${j.upsells.length} ${j.upsells.length === 1 ? 'dodatek' : j.upsells.length === 2 ? 'dodatka' : 'dodatki'}` : ''} · <b>${eur(j.price)}</b> ${statusPill(j.status)}</div>
    </section>
    <section class="job-action">${action}</section>

    ${c?.alerts ? html`<section class="alert-box" role="note">${icon('alert')}<div><b>Posebnosti</b><p>${c.alerts}</p></div></section>` : ''}
    ${j.notes ? html`<section class="note-box"><b>Navodila za to delo</b><p>${j.notes}</p></section>` : ''}

    <section class="card">
      <div class="quick">
        ${c?.phone ? html`<a class="qbtn" href="${telHref(c.phone)}">${icon('phone')}<span>Pokliči</span></a>` : ''}
        ${(j.address || c?.address) ? html`<a class="qbtn" href="${mapsHref(j.address || c.address)}" target="_blank" rel="noopener">${icon('pin')}<span>Navigacija</span></a>` : ''}
        <a class="qbtn" href="#stranka-${j.customer_id}">${icon('users')}<span>Profil</span></a>
      </div>
      <dl class="facts">
        <dt>Telefon</dt><dd>${c?.phone || '–'}</dd>
        <dt>Naslov</dt><dd>${j.address || c?.address || '–'}</dd>
        <dt>Vozilo</dt><dd>${v ? vehLabel(v) : '–'}${v?.color ? `, ${v.color}` : ''}</dd>
        ${v?.notes ? html`<dt>O vozilu</dt><dd>${v.notes}</dd>` : ''}
        ${c?.notes ? html`<dt>Opombe</dt><dd>${c.notes}</dd>` : ''}
        <dt>Vnesel/a</dt><dd>${j.created_by_name || '–'}</dd>
        ${smsRows.length ? html`<dt>SMS</dt><dd>${[smsTxt('opomnik') && 'opomnik ' + smsTxt('opomnik'), smsTxt('zahvala') && 'zahvala ' + smsTxt('zahvala')].filter(Boolean).join(' · ')}</dd>` : c?.no_sms ? html`<dt>SMS</dt><dd>stranka ne želi SMS</dd>` : ''}
      </dl>
    </section>

    <section class="card">
      <h2>Slike</h2>
      ${group('pred', 'Pred')}
      ${group('po', 'Po')}
      ${group('pogodba', 'Pogodba')}
      <p class="muted small">Slike se pred nalaganjem samodejno pomanjšajo.</p>
    </section>

    <section class="card">
      <div class="card-h"><h2>Dokumenti za to delo <span class="muted">${jobDocs.length || ''}</span></h2></div>
      ${jobDocs.length ? html`<ul class="doclist flat">${jobDocs.map((d) => docRow(d, urls, { linked: linkedIds.includes(d.id) }))}</ul>`
        : html`<p class="muted">Ni dokumentov. Dodaj navodila, skico ali karkoli, kar Max rabi pri tem delu.</p>`}
      <div class="row-actions tight">
        <button class="btn small" data-act="new-doc" data-customer="${j.customer_id}" data-job="${j.id}">${icon('upload')} Naloži nov</button>
        <button class="btn small" data-act="link-docs" data-id="${j.id}">${icon('folder')} Iz dokumentov</button>
      </div>
    </section>

    ${(j.upsells || []).length ? html`<section class="card">
      <h2>Opravljeno</h2>
      <ul class="mini-list">
        <li><div class="ml-row"><span>Paket</span><span>${j.title}</span><b>${eur(basePrice(j))}</b></div></li>
        ${j.upsells.map((u) => html`<li><div class="ml-row"><span>Dodatek</span><span>${u.name}</span><b>+${eur(u.price)}</b></div></li>`)}
        <li><div class="ml-row tot"><span></span><span>Skupaj</span><b>${eur(j.price)}</b></div></li>
      </ul>
    </section>` : ''}

    <section class="card">
      <h2>Opombe po delu</h2>
      <p class="${j.work_notes ? '' : 'muted'}">${j.work_notes || 'Ni opomb.'}</p>
      <button class="btn small" data-act="work-notes" data-id="${j.id}">${icon('edit')} Uredi opombe</button>
    </section>

    ${prev.filter((p) => p.id !== j.id).length ? html`
    <section class="card">
      <h2>Prejšnja dela pri stranki</h2>
      <ul class="mini-list">${prev.filter((p) => p.id !== j.id).slice(0, 3).map((p) => html`
        <li><a href="#delo-${p.id}"><span>${fmtDate(p.scheduled_at)}</span><span>${p.title}</span><b>${eur(p.price)}</b></a></li>`)}</ul>
    </section>` : ''}

    <section class="row-actions">
      <button class="btn" data-act="edit-job" data-id="${j.id}">${icon('edit')} Uredi delo</button>
      ${j.status !== 'cancelled' && j.status !== 'done' ? html`<button class="btn ghost" data-act="cancel-job" data-id="${j.id}">Prekliči</button>` : ''}
      ${canDelete ? html`<button class="btn ghost danger" data-act="delete-job" data-id="${j.id}">${icon('trash')} Izbriši</button>` : ''}
    </section>
  `, { top: topbar('Delo', '#danes') }));

  const el = $('#elapsed');
  if (el) {
    const tick = () => { const s = Math.max(0, Math.floor((Date.now() - new Date(el.dataset.since)) / 1000)); el.textContent = `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
    tick(); S.timers.push(setInterval(tick, 1000));
  }
}

// ---------------- Obrazec za delo ----------------
function jobForm(j = {}, preset = {}) {
  const isNew = !j.id;
  const dt = j.scheduled_at ? new Date(j.scheduled_at) : null;
  const cid = j.customer_id || preset.customer_id || '';
  const opts = (sel) => S.customers.map((c) => html`<option value="${c.id}" ${c.id === sel ? raw('selected') : ''}>${c.name}</option>`);
  openSheet({
    title: isNew ? 'Novo delo' : 'Uredi delo',
    submit: isNew ? 'Dodaj delo' : 'Shrani',
    body: html`
      <div class="two">
        <label>Datum<input type="date" name="date" value="${dt ? ymd(dt) : (preset.date || S.day)}" required></label>
        <label>Ura<input type="time" name="time" value="${dt ? hm(dt) : '08:00'}" step="300" required></label>
      </div>
      <label>Stranka
        <select name="customer_id" required>
          <option value="">Izberi stranko …</option>
          <option value="__new">+ Nova stranka</option>
          ${opts(cid)}
        </select>
      </label>
      <fieldset class="newbox" data-new-cust hidden>
        <legend>Nova stranka</legend>
        <label>Ime in priimek / podjetje<input name="nc_name"></label>
        <label>Telefon<input name="nc_phone" type="tel" inputmode="tel"></label>
        <label>Naslov<input name="nc_address"></label>
      </fieldset>
      <label>Vozilo<select name="vehicle_id"></select></label>
      <fieldset class="newbox" data-new-veh hidden>
        <legend>Novo vozilo</legend>
        <div class="two"><label>Znamka<input name="nv_make"></label><label>Model<input name="nv_model"></label></div>
        <label>Registrska<input name="nv_plate" autocapitalize="characters"></label>
      </fieldset>
      <label>Paket
        <select name="package_id">
          <option value="">Po meri</option>
          ${S.packages.filter((p) => !p.is_addon && (p.active !== false || p.id === j.package_id)).map((p) => html`<option value="${p.id}" data-price="${p.price}" data-dur="${p.duration_min}" ${p.id === j.package_id ? raw('selected') : ''}>${p.name} – ${eur(p.price)}</option>`)}
        </select>
      </label>
      <label data-title-wrap>Naziv storitve<input name="title" value="${j.title || ''}" placeholder="npr. Pranje + vosek"></label>
      <div class="two">
        <label>Cena (€)<input name="price" inputmode="decimal" value="${j.price ?? ''}" required></label>
        <label>Trajanje (min)<input name="duration_min" inputmode="numeric" value="${j.duration_min ?? ''}"></label>
      </div>
      <p class="muted small" data-price-hint></p>
      <label>Naslov izvedbe<input name="address" value="${j.address || ''}" placeholder="Privzeto naslov stranke"></label>
      <label>Navodila za to delo<textarea name="notes" rows="2">${j.notes || ''}</textarea></label>`,
    onOpen(f) {
      const cs = f.customer_id, vs = f.vehicle_id, ps = f.package_id;
      const fillVeh = () => {
        const list = custVehicles(cs.value);
        vs.innerHTML = html`<option value="">Brez vozila</option>${list.map((v) => html`<option value="${v.id}" ${v.id === j.vehicle_id ? raw('selected') : ''}>${vehLabel(v)}</option>`)}<option value="__new">+ Novo vozilo</option>`.s;
        if (!j.vehicle_id && list.length === 1) vs.value = list[0].id;
        f.querySelector('[data-new-veh]').hidden = vs.value !== '__new';
        f.querySelector('[data-new-cust]').hidden = cs.value !== '__new';
        f.nc_name.required = cs.value === '__new';
        const c = cust(cs.value);
        if (c && (!f.address.value || f.address.dataset.auto)) { f.address.value = c.address || ''; f.address.dataset.auto = '1'; }
        hint();
      };
      const hint = () => {
        const h = f.querySelector('[data-price-hint]');
        if (!cs.value || cs.value === '__new' || !ps.value) { h.textContent = ''; return; }
        db.list('jobs', { eq: { customer_id: cs.value, package_id: ps.value }, order: ['scheduled_at', 'desc'], limit: 1 }).then((r) => {
          const last = r.find((x) => x.id !== j.id);
          h.textContent = last ? `Zadnjič za ta paket: ${eur(last.price)} (${fmtDate(last.scheduled_at)})` : '';
        });
      };
      const pkg = () => {
        const o = ps.selectedOptions[0];
        f.querySelector('[data-title-wrap]').hidden = !!ps.value;
        if (ps.value && o) { f.price.value = o.dataset.price; f.duration_min.value = o.dataset.dur; }
        hint();
      };
      cs.addEventListener('change', fillVeh);
      vs.addEventListener('change', () => { f.querySelector('[data-new-veh]').hidden = vs.value !== '__new'; });
      ps.addEventListener('change', pkg);
      f.address.addEventListener('input', () => { delete f.address.dataset.auto; });
      if (!j.address) f.address.dataset.auto = '1';
      f.querySelector('[data-title-wrap]').hidden = !!ps.value;
      fillVeh();
    },
    async onSubmit(fd) {
      let customer_id = fd.get('customer_id');
      if (customer_id === '__new') {
        const c = await db.insert('customers', { name: fd.get('nc_name').trim(), phone: fd.get('nc_phone').trim(), address: fd.get('nc_address').trim(), type: 'fizicna', alerts: '', notes: '' });
        S.customers.push(c); customer_id = c.id;
      }
      let vehicle_id = fd.get('vehicle_id') || null;
      if (vehicle_id === '__new') {
        const v = await db.insert('vehicles', { customer_id, make: fd.get('nv_make').trim(), model: fd.get('nv_model').trim(), plate: fd.get('nv_plate').trim().toUpperCase(), color: '', notes: '' });
        S.vehicles.push(v); vehicle_id = v.id;
      }
      const p = S.packages.find((x) => x.id === fd.get('package_id'));
      const c = cust(customer_id);
      const row = {
        customer_id, vehicle_id, package_id: p?.id || null,
        title: p ? p.name : (fd.get('title').trim() || 'Storitev po meri'),
        price: num(fd.get('price')), duration_min: Math.round(num(fd.get('duration_min'))) || null,
        scheduled_at: localIso(fd.get('date'), fd.get('time')),
        address: fd.get('address').trim() || c?.address || '', notes: fd.get('notes').trim(),
      };
      if (isNew) {
        const saved = await db.insert('jobs', { ...row, status: 'planned', paid: false, work_notes: '', created_by: S.session.user.id, created_by_name: S.profile.name });
        S.day = fd.get('date'); toast('Delo dodano.');
        location.hash = 'delo-' + saved.id;
      } else {
        await db.update('jobs', j.id, row); toast('Shranjeno.'); route();
      }
    },
  });
}

// ---------------- Nalaganje slik ----------------
async function uploadPhotos(input) {
  const { upload: kind, job, customer } = input.dataset;
  return uploadFiles([...input.files], { kind, job, customer }, input.closest('.thumb'));
}
async function uploadFiles(files, { kind, job, customer }, label) {
  if (!files || !files.length) return;
  if (label) label.classList.add('busy');
  let n = 0;
  for (const file of files) {
    try {
      if (label) label.querySelector('span').textContent = `${++n}/${files.length}`;
      const { full, thumb } = await compressImage(file);
      const base = `${kind === 'pogodba' ? 'pogodbe' : 'dela'}/${job || customer}/${uid()}`;
      const path = await db.upload(base + '.jpg', full);
      const thumb_path = await db.upload(base + '_t.jpg', thumb);
      await db.insert('photos', { job_id: job || null, customer_id: customer, kind, path, thumb_path, caption: '' });
    } catch (e) { console.error(e); toast('Slike ni bilo mogoče naložiti: ' + e.message, 'err'); }
  }
  const k = files.length;
  toast(k === 1 ? 'Slika naložena.' : k === 2 ? 'Naloženi 2 sliki.' : k < 5 ? `Naložene ${k} slike.` : `Naloženih ${k} slik.`);
  route();
}

async function viewPhotos(filter, startId) {
  const list = await db.list('photos', { eq: filter, order: ['created_at', 'asc'] });
  const urls = await db.urls(list.map((p) => p.path));
  const items = list.map((p) => ({
    url: urls[p.path], caption: [p.kind === 'pred' ? 'Pred' : p.kind === 'po' ? 'Po' : 'Pogodba', p.caption, fmtDate(p.created_at)].filter(Boolean).join(' · '),
    onDelete: async () => {
      if (!(await confirmSheet('Izbrišem sliko?', 'Slika bo trajno odstranjena.'))) return;
      await db.remove('photos', p.id); await db.removeFiles([p.path, p.thumb_path].filter(Boolean));
      toast('Slika izbrisana.'); route();
    },
  }));
  openViewer(items, Math.max(0, list.findIndex((p) => p.id === startId)));
}

// ---------------- STRANKE ----------------
let custQuery = '';
async function customersView() {
  await loadRefs();
  const lastJob = {};
  const jobs = await db.list('jobs', { eq: { status: 'done' }, order: ['scheduled_at', 'desc'] });
  for (const j of jobs) if (!lastJob[j.customer_id]) lastJob[j.customer_id] = j;
  render(shell('stranke', html`
    <section class="hero slim"><h1>Stranke</h1><p class="hero-sub">${S.customers.length} v imeniku</p></section>
    <div class="searchbar">${icon('search')}<input id="cq" type="search" placeholder="Ime, telefon ali registrska" value="${custQuery}" autocomplete="off"></div>
    <ul class="clist" id="clist"></ul>
    <button class="btn primary wide" data-act="new-customer">${icon('plus')} Nova stranka</button>
  `));
  const draw = () => {
    const q = custQuery.trim().toLowerCase().replace(/[\s-]/g, '');
    const rows = S.customers.filter((c) => {
      if (!q) return true;
      const hay = [c.name, c.phone, c.email, c.company, ...custVehicles(c.id).map((v) => v.plate + v.make + v.model)].join(' ').toLowerCase().replace(/[\s-]/g, '');
      return hay.includes(q);
    });
    $('#clist').innerHTML = rows.length ? rows.map((c) => html`
      <li><a href="#stranka-${c.id}" class="crow">
        <span class="avatar">${(c.name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
        <span class="cmain"><b>${c.name}</b>${c.alerts ? html`<span class="alert-dot">${icon('alert')}</span>` : ''}
          <small>${custVehicles(c.id).map((v) => v.plate || v.model).filter(Boolean).join(', ') || c.phone || ''}</small></span>
        <span class="cside">${lastJob[c.id] ? fmtDateShort(lastJob[c.id].scheduled_at) : ''}</span>
      </a></li>`.s).join('') : html`<li class="empty"><p>Ni zadetkov.</p></li>`.s;
  };
  draw();
  $('#cq').addEventListener('input', debounce((e) => { custQuery = e.target.value; draw(); }, 120));
}

async function customerView(id) {
  await loadRefs();
  const c = cust(id); if (!c) { location.hash = 'stranke'; return; }
  const jobs = await db.list('jobs', { eq: { customer_id: id }, order: ['scheduled_at', 'desc'] });
  const photos = await db.list('photos', { eq: { customer_id: id }, order: ['created_at', 'desc'] });
  const docs = await db.list('documents', { eq: { customer_id: id }, order: ['created_at', 'desc'] });
  const contracts = photos.filter((p) => p.kind === 'pogodba');
  const gallery = photos.filter((p) => p.kind !== 'pogodba').slice(0, 12);
  const urls = await db.urls([...contracts, ...gallery].map((p) => p.thumb_path || p.path).concat(docs.flatMap((d) => [d.path, d.thumb_path])).filter(Boolean));
  const done = jobs.filter((j) => j.status === 'done');
  const upcoming = jobs.filter((j) => j.status === 'planned' || j.status === 'in_progress').reverse();
  const total = done.reduce((a, j) => a + num(j.price), 0);
  const vs = custVehicles(id);

  // Cene po paketih
  const byPkg = {};
  for (const j of done) { const k = j.title; (byPkg[k] = byPkg[k] || []).push(j); }

  render(shell('stranke', html`
    <section class="profile-head">
      <span class="avatar big">${(c.name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
      <div><h1>${c.name}</h1><p class="muted">${c.type === 'podjetje' ? `Podjetje${c.tax_id ? ' · ' + c.tax_id : ''}` : 'Fizična oseba'}</p></div>
    </section>
    <div class="quick">
      ${c.phone ? html`<a class="qbtn" href="${telHref(c.phone)}">${icon('phone')}<span>Pokliči</span></a>` : ''}
      ${c.email ? html`<a class="qbtn" href="mailto:${c.email}">${icon('mail')}<span>E-pošta</span></a>` : ''}
      ${c.address ? html`<a class="qbtn" href="${mapsHref(c.address)}" target="_blank" rel="noopener">${icon('pin')}<span>Zemljevid</span></a>` : ''}
      <button class="qbtn" data-act="new-job" data-customer="${c.id}">${icon('plus')}<span>Novo delo</span></button>
    </div>

    <section class="alert-box ${c.alerts ? '' : 'empty-alert'}" role="note">${icon('alert')}<div><b>Posebnosti</b><p>${c.alerts || 'Ni posebnosti.'}</p></div></section>

    <section class="stats">
      <div><b>${done.length}</b><span>opravljenih del</span></div>
      <div><b>${eur(total)}</b><span>skupaj</span></div>
      <div><b>${done.length ? eur(total / done.length) : '–'}</b><span>povprečno</span></div>
      <div><b>${done[0] ? fmtDateShort(done[0].scheduled_at) : '–'}</b><span>zadnji obisk</span></div>
    </section>

    <section class="card">
      <div class="card-h"><h2>Podatki</h2><button class="btn small" data-act="edit-customer" data-id="${c.id}">${icon('edit')} Uredi</button></div>
      <dl class="facts">
        <dt>Telefon</dt><dd>${c.phone || '–'}</dd>
        <dt>E-pošta</dt><dd>${c.email || '–'}</dd>
        <dt>Naslov</dt><dd>${c.address || '–'}</dd>
        ${c.type === 'podjetje' ? html`<dt>Podjetje</dt><dd>${c.company || c.name}</dd><dt>Davčna</dt><dd>${c.tax_id || '–'}</dd>` : ''}
        <dt>Opombe</dt><dd>${c.notes || '–'}</dd>
        <dt>SMS</dt><dd>${c.no_sms ? 'ne pošiljaj' : 'opomniki in zahvale'}</dd>
      </dl>
    </section>

    <section class="card">
      <div class="card-h"><h2>Vozila</h2><button class="btn small" data-act="vehicle" data-customer="${c.id}">${icon('plus')} Dodaj</button></div>
      ${vs.length ? html`<ul class="vlist">${vs.map((v) => html`
        <li><button class="vrow" data-act="vehicle" data-customer="${c.id}" data-id="${v.id}">${icon('car')}
          <span><b>${[v.make, v.model].filter(Boolean).join(' ') || 'Vozilo'}</b><small>${[v.plate, v.color, v.year].filter(Boolean).join(' · ')}${v.notes ? ' · ' + v.notes : ''}</small></span>
          <span class="muted small">${done.filter((j) => j.vehicle_id === v.id).length}×</span></button></li>`)}</ul>`
      : html`<p class="muted">Ni vpisanih vozil.</p>`}
    </section>

    ${upcoming.length ? html`<section class="card"><h2>Prihajajoča dela</h2><ul class="mini-list">${upcoming.map((j) => html`
      <li><a href="#delo-${j.id}"><span>${fmtDate(j.scheduled_at)} ${hm(new Date(j.scheduled_at))}</span><span>${j.title}</span><b>${eur(j.price)}</b></a></li>`)}</ul></section>` : ''}

    <section class="card">
      <h2>Cene preteklih paketov</h2>
      ${Object.keys(byPkg).length ? html`<table class="ptable"><thead><tr><th>Paket</th><th class="r">Krat</th><th class="r">Zadnja cena</th><th class="r">Razpon</th></tr></thead><tbody>
        ${Object.entries(byPkg).sort((a, b) => b[1].length - a[1].length).map(([k, list]) => {
          const prices = list.map((x) => basePrice(x)); const mn = Math.min(...prices), mx = Math.max(...prices);
          return html`<tr><td>${k}</td><td class="r">${list.length}</td><td class="r"><b>${eur(basePrice(list[0]))}</b></td><td class="r muted">${mn === mx ? '–' : `${eur(mn)}–${eur(mx)}`}</td></tr>`;
        })}</tbody></table>` : html`<p class="muted">Še ni opravljenih del.</p>`}
    </section>

    <section class="card">
      <h2>Vsa dela <span class="muted">${jobs.length}</span></h2>
      ${jobs.length ? html`<ul class="hist">${jobs.map((j) => html`
        <li><a href="#delo-${j.id}">
          <span class="h-date">${fmtDate(j.scheduled_at)}</span>
          <span class="h-main"><b>${j.title}${(j.upsells || []).length ? ' + ' + j.upsells.map((u) => u.name).join(', ') : ''}</b><small>${vehLabel(veh(j.vehicle_id)) || ''}${j.work_notes ? ' · ' + j.work_notes : ''}</small></span>
          <span class="h-side"><b>${eur(j.price)}</b>${j.status === 'done' ? (j.paid ? html`<small class="ok">plačano</small>` : html`<small class="warn">neplačano</small>`) : html`<small>${STATUS[j.status]?.label}</small>`}</span>
        </a></li>`)}</ul>` : html`<p class="muted">Ni del.</p>`}
    </section>

    <section class="card">
      <div class="card-h"><h2>Pogodbe <span class="muted">${contracts.length || ''}</span></h2>
</div>
      <div class="pgrid">${contracts.map((p) => html`<button class="thumb doc" data-act="view-cphoto" data-customer="${c.id}" data-kind="pogodba" data-pid="${p.id}"><img loading="lazy" src="${urls[p.thumb_path || p.path] || ''}" alt="Pogodba"><small>${p.caption || fmtDate(p.created_at)}</small></button>`)}
        ${addTiles('pogodba', { customer: c.id })}</div>
      ${contracts.length ? '' : html`<p class="muted small">Pogodbo lahko poslikaš tudi na strani dela. PDF pogodbe dodaj spodaj med dokumente.</p>`}
    </section>

    <section class="card">
      <div class="card-h"><h2>Dokumenti <span class="muted">${docs.length || ''}</span></h2><button class="btn small" data-act="new-doc" data-customer="${c.id}">${icon('upload')} Dodaj</button></div>
      ${docs.length ? html`<ul class="doclist flat">${docs.map((d) => docRow(d, urls))}</ul>` : html`<p class="muted">Ni dokumentov. Dodaš lahko PDF pogodbe, ponudbe, pooblastila …</p>`}
    </section>

    ${gallery.length ? html`<section class="card"><h2>Zadnje slike</h2><div class="pgrid">${gallery.map((p) => html`
      <button class="thumb" data-act="view-cphoto" data-customer="${c.id}" data-pid="${p.id}"><img loading="lazy" src="${urls[p.thumb_path || p.path] || ''}" alt="${p.kind}"><small>${p.kind === 'pred' ? 'Pred' : 'Po'}</small></button>`)}</div></section>` : ''}

    ${S.admin ? html`<section class="row-actions"><button class="btn ghost danger" data-act="delete-customer" data-id="${c.id}">${icon('trash')} Izbriši stranko</button></section>` : ''}
  `, { top: topbar('Profil stranke', '#stranke') }));
}

function customerForm(c = {}) {
  const isNew = !c.id;
  openSheet({
    title: isNew ? 'Nova stranka' : 'Uredi stranko',
    body: html`
      <div class="seg" role="radiogroup">
        <label><input type="radio" name="type" value="fizicna" ${c.type !== 'podjetje' ? raw('checked') : ''}><span>Fizična oseba</span></label>
        <label><input type="radio" name="type" value="podjetje" ${c.type === 'podjetje' ? raw('checked') : ''}><span>Podjetje</span></label>
      </div>
      <label>Ime in priimek / naziv<input name="name" value="${c.name || ''}" required></label>
      <div class="two"><label>Telefon<input name="phone" type="tel" inputmode="tel" value="${c.phone || ''}"></label>
      <label>E-pošta<input name="email" type="email" value="${c.email || ''}"></label></div>
      <label>Naslov<input name="address" value="${c.address || ''}"></label>
      <div class="two" data-company><label>Podjetje<input name="company" value="${c.company || ''}"></label><label>Davčna št.<input name="tax_id" value="${c.tax_id || ''}"></label></div>
      <label class="alert-label">Posebnosti (vidne Maxu na vsakem delu)<textarea name="alerts" rows="2" placeholder="npr. pes v hiši, ključ pri sosedu, samo pH nevtralna čistila">${c.alerts || ''}</textarea></label>
      <label>Opombe<textarea name="notes" rows="2">${c.notes || ''}</textarea></label>
      <label class="check"><input type="checkbox" name="no_sms" ${c.no_sms ? raw('checked') : ''}> Stranka ne želi SMS sporočil</label>`,
    onOpen(f) {
      const t = () => { f.querySelector('[data-company]').hidden = f.querySelector('[name=type]:checked').value !== 'podjetje'; };
      f.querySelectorAll('[name=type]').forEach((r) => r.addEventListener('change', t)); t();
    },
    async onSubmit(fd) {
      const row = Object.fromEntries(['type', 'name', 'phone', 'email', 'address', 'company', 'tax_id', 'alerts', 'notes'].map((k) => [k, String(fd.get(k) || '').trim()]));
      row.no_sms = !!fd.get('no_sms');
      if (isNew) { const n = await db.insert('customers', row); toast('Stranka dodana.'); location.hash = 'stranka-' + n.id; }
      else { await db.update('customers', c.id, row); toast('Shranjeno.'); route(); }
    },
  });
}

function vehicleForm(customer_id, v = {}) {
  const isNew = !v.id;
  openSheet({
    title: isNew ? 'Novo vozilo' : 'Uredi vozilo',
    danger: isNew ? null : { label: 'Izbriši', onClick: async () => { if (await confirmSheet('Izbrišem vozilo?', 'Pretekla dela ostanejo shranjena.')) { await db.remove('vehicles', v.id); toast('Vozilo izbrisano.'); route(); } } },
    body: html`
      <div class="two"><label>Znamka<input name="make" value="${v.make || ''}" required></label><label>Model<input name="model" value="${v.model || ''}"></label></div>
      <div class="two"><label>Registrska<input name="plate" value="${v.plate || ''}" autocapitalize="characters"></label><label>Barva<input name="color" value="${v.color || ''}"></label></div>
      <label>Letnik<input name="year" inputmode="numeric" value="${v.year || ''}"></label>
      <label>Opombe o vozilu<textarea name="notes" rows="2" placeholder="npr. praske na desnih vratih že pred čiščenjem">${v.notes || ''}</textarea></label>`,
    async onSubmit(fd) {
      const row = { customer_id, make: fd.get('make').trim(), model: fd.get('model').trim(), plate: fd.get('plate').trim().toUpperCase(), color: fd.get('color').trim(), year: fd.get('year').trim(), notes: fd.get('notes').trim() };
      if (isNew) await db.insert('vehicles', row); else await db.update('vehicles', v.id, row);
      toast('Vozilo shranjeno.'); route();
    },
  });
}

// ---------------- CENIK ----------------
async function priceListView() {
  await loadRefs();
  const all = S.packages.filter((p) => S.admin || p.active !== false);
  const row = (p) => {
      const inner = html`<span><b>${p.name}</b><small>${p.description || ''}${p.duration_min ? ` · ${fmtDur(p.duration_min)}` : ''}${p.active === false ? ' · skrito' : ''}</small></span>
          <span class="pprice">${eur(p.price)}</span>`;
      return html`<li class="${p.active === false ? 'off' : ''}">${S.admin
        ? html`<button class="prow" data-act="package" data-id="${p.id}">${inner}</button>`
        : html`<div class="prow">${inner}</div>`}</li>`;
  };
  const pk = all.filter((p) => !p.is_addon), ad = all.filter((p) => p.is_addon);
  render(shell('vec', html`
    <section class="hero slim"><h1>Cenik</h1><p class="hero-sub">${S.admin ? 'Cena se pri delu vpiše sama, a jo lahko vedno ročno spremeniš.' : 'Osnovne cene – pri posamezni stranki je cena lahko drugačna.'}</p></section>
    <div class="card-h pad"><h2>Paketi</h2>${S.admin ? html`<button class="btn small" data-act="package">${icon('plus')} Paket</button>` : ''}</div>
    <ul class="plist">${pk.map(row)}</ul>
    <div class="card-h pad"><h2>Dodatki (upsells)</h2>${S.admin ? html`<button class="btn small" data-act="package" data-addon="1">${icon('plus')} Dodatek</button>` : ''}</div>
    ${ad.length ? html`<ul class="plist">${ad.map(row)}</ul>` : html`<p class="muted">Še ni dodatkov. Dodatke Max obkljuka ob zaključku dela.</p>`}
  `, { top: topbar('Cenik', '#vec') }));
}
function packageForm(p = {}) {
  const isNew = !p.id;
  const addon = !!p.is_addon;
  openSheet({
    title: isNew ? (addon ? 'Nov dodatek' : 'Nov paket') : (addon ? 'Uredi dodatek' : 'Uredi paket'),
    body: html`
      <label>${addon ? 'Ime dodatka' : 'Ime paketa'}<input name="name" value="${p.name || ''}" required></label>
      <div class="two"><label>Cena (€)<input name="price" inputmode="decimal" value="${p.price ?? ''}" required></label>
      <label>Trajanje (min)<input name="duration_min" inputmode="numeric" value="${p.duration_min ?? ''}"></label></div>
      <label>Opis<input name="description" value="${p.description || ''}"></label>
      <label class="check"><input type="checkbox" name="active" ${p.active !== false ? raw('checked') : ''}> Prikaži pri izbiri</label>`,
    async onSubmit(fd) {
      const row = { name: fd.get('name').trim(), price: num(fd.get('price')), duration_min: Math.round(num(fd.get('duration_min'))) || null, description: fd.get('description').trim(), active: !!fd.get('active'), is_addon: addon };
      if (isNew) await db.insert('packages', { ...row, sort: S.packages.length + 1 }); else await db.update('packages', p.id, row);
      toast('Cenik posodobljen.'); route();
    },
  });
}

// ---------------- DOKUMENTI ----------------
const DOC_CATS = ['Navodila', 'Varnostni listi', 'Obrazci', 'Ceniki in ponudbe', 'Drugo'];
const CUST_DOC_CATS = ['Pogodba', 'Ponudba', 'Račun', 'Pooblastilo', 'Drugo'];
const JOB_DOC_CATS = ['Navodila', 'Načrt / skica', 'Pogodba', 'Ponudba', 'Drugo'];
const MAX_MB = 25;
const fmtSize = (b) => (!b ? '' : b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB');
const isImg = (d) => (d.mime || '').startsWith('image/');
const docIcon = (d) => (isImg(d) ? 'gallery' : (d.mime || '').includes('pdf') ? 'pdf' : 'doc');
const safeName = (n) => (n || 'datoteka').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-80);

function docRow(d, urls, { linked = false } = {}) {
  const url = urls[d.path];
  const inner = html`
    <span class="doc-ic ${docIcon(d)}">${isImg(d) && urls[d.thumb_path] ? html`<img src="${urls[d.thumb_path]}" alt="">` : icon(docIcon(d))}</span>
    <span class="doc-main"><b>${d.title}</b><small>${[linked ? 'iz Dokumentov' : '', d.category, fmtSize(d.size), fmtDate(d.created_at)].filter(Boolean).join(' · ')}</small>${d.notes ? html`<small class="doc-note">${d.notes}</small>` : ''}</span>`;
  const open = isImg(d) && url ? html`<button class="doc-open" data-act="doc-img" data-path="${d.path}" data-title="${d.title}">${inner}</button>`
    : url ? html`<a class="doc-open" href="${url}" target="_blank" rel="noopener">${inner}</a>`
      : html`<button class="doc-open" data-act="doc-missing">${inner}</button>`;
  const canEdit = !linked && (S.admin || d.uploaded_by === S.session.user.id);
  return html`<li class="docrow">${open}${canEdit ? html`<button class="icon-btn" data-act="edit-doc" data-id="${d.id}" aria-label="Uredi dokument">${icon('edit')}</button>` : ''}</li>`;
}

let docQuery = '', docCat = '';
async function docsView() {
  const docs = (await db.list('documents', { order: ['created_at', 'desc'] })).filter((d) => !d.customer_id);
  const urls = await db.urls(docs.flatMap((d) => [d.path, d.thumb_path]).filter(Boolean));
  const cats = DOC_CATS.filter((c) => docs.some((d) => d.category === c));
  if (docCat && !cats.includes(docCat)) docCat = '';
  render(shell('dokumenti', html`
    <section class="hero slim"><h1>Dokumenti</h1><p class="hero-sub">Navodila in vse, kar rabiš na terenu · ${docs.length}</p></section>
    <div class="searchbar">${icon('search')}<input id="dq" type="search" placeholder="Išči po naslovu ali opisu" value="${docQuery}" autocomplete="off"></div>
    ${cats.length > 1 ? html`<div class="chips">${['', ...cats].map((c) => html`<button class="chip ${docCat === c ? 'on' : ''}" data-act="doc-cat" data-cat="${c}">${c || 'Vse'}</button>`)}</div>` : ''}
    <ul class="doclist" id="dlist"></ul>
    <button class="btn primary wide" data-act="new-doc">${icon('upload')} Naloži dokument</button>
    <p class="muted small center">Dokumente za posamezno stranko dodaš v njenem profilu.</p>
  `));
  const draw = () => {
    const q = docQuery.trim().toLowerCase();
    const rows = docs.filter((d) => (!docCat || d.category === docCat) && (!q || [d.title, d.notes, d.file_name, d.category].join(' ').toLowerCase().includes(q)));
    $('#dlist').innerHTML = rows.length ? rows.map((d) => docRow(d, urls).s).join('')
      : html`<li class="empty"><p>${docs.length ? 'Ni zadetkov.' : 'Še ni dokumentov. Naloži prva navodila.'}</p></li>`.s;
  };
  draw();
  $('#dq').addEventListener('input', debounce((e) => { docQuery = e.target.value; draw(); }, 120));
}

function docForm(d = {}, customer_id = null, job_id = null) {
  const isNew = !d.id;
  const cid = d.customer_id || customer_id || null;
  const jid = d.job_id || job_id || null;
  const cats = jid ? JOB_DOC_CATS : cid ? CUST_DOC_CATS : DOC_CATS;
  openSheet({
    title: isNew ? (jid ? 'Dokument za to delo' : cid ? 'Dokument za stranko' : 'Nov dokument') : 'Uredi dokument',
    submit: isNew ? 'Naloži' : 'Shrani',
    danger: isNew ? null : { label: 'Izbriši', onClick: async () => {
      if (!(await confirmSheet('Izbrišem dokument?', 'Dokument bo trajno izbrisan.'))) return;
      await db.remove('documents', d.id); await db.removeFiles([d.path, d.thumb_path].filter(Boolean));
      toast('Dokument izbrisan.'); route();
    } },
    body: html`
      ${isNew ? html`
        <div class="two">
          <label class="filebox">${icon('upload')}<span>Izberi datoteko</span><input type="file" name="f_file" hidden></label>
          <button type="button" class="filebox" data-snap>${icon('camera')}<span>Slikaj dokument</span></button>
        </div>
        <p class="muted small" data-fname>PDF, Word, Excel, slike … do ${MAX_MB} MB.</p>` : html`<p class="muted small">${d.file_name || ''} · ${fmtSize(d.size)} · naložil/a ${d.uploaded_by_name || '–'}</p>`}
      <label>Naslov<input name="title" value="${d.title || ''}" required></label>
      <label>Kategorija<select name="category">${cats.map((c) => html`<option ${c === (d.category || cats[0]) ? raw('selected') : ''}>${c}</option>`)}</select></label>
      <label>Opis<textarea name="notes" rows="2" placeholder="Neobvezno">${d.notes || ''}</textarea></label>`,
    onOpen(f) {
      if (!isNew) return;
      let chosen = null;
      const pick = (file) => {
        if (!file) return;
        chosen = file;
        f.querySelector('[data-fname]').textContent = `✓ ${file.name || 'slika'} (${fmtSize(file.size)})`;
        if (!f.title.value.trim()) f.title.value = (file.name || 'Dokument').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      };
      f.f_file.addEventListener('change', () => pick(f.f_file.files[0]));
      f.querySelector('[data-snap]').addEventListener('click', async () => {
        const shots = await snapPhotos({ single: true, title: 'Slikaj dokument' });
        if (shots && shots[0]) pick(new File([shots[0]], `dokument-${ymd(new Date())}.jpg`, { type: 'image/jpeg' }));
      });
      f._file = () => chosen;
    },
    async onSubmit(fd, f) {
      const row = { title: fd.get('title').trim(), category: fd.get('category'), notes: fd.get('notes').trim() };
      if (isNew) {
        const file = f._file();
        if (!file) { toast('Izberi datoteko ali slikaj dokument.', 'err'); return false; }
        if (file.size > MAX_MB * 1048576) { toast(`Datoteka je prevelika (največ ${MAX_MB} MB).`, 'err'); return false; }
        const base = `${jid ? 'dela/' + jid : cid ? 'stranke/' + cid : 'dokumenti'}/${uid()}`;
        let blob = file, thumb = null, name = file.name || 'slika.jpg', mime = file.type || 'application/octet-stream';
        if (mime.startsWith('image/')) {
          const c = await compressImage(file, { max: 2200, q: 0.82 });
          blob = c.full; thumb = c.thumb; mime = 'image/jpeg'; name = name.replace(/\.[^.]+$/, '') + '.jpg';
        }
        row.path = await db.upload(`${base}-${safeName(name)}`, blob);
        row.thumb_path = thumb ? await db.upload(`${base}_t.jpg`, thumb) : null;
        Object.assign(row, { customer_id: cid, job_id: jid, file_name: name, mime, size: blob.size, uploaded_by: S.session.user.id, uploaded_by_name: S.profile.name });
        await db.insert('documents', row);
        toast('Dokument naložen.');
      } else {
        await db.update('documents', d.id, row); toast('Shranjeno.');
      }
      route();
    },
  });
}

// ---------------- VEČ ----------------
async function moreView() {
  render(shell('vec', html`
    <section class="hero slim"><h1>Več</h1><p class="hero-sub">${S.profile.name} · ${S.admin ? 'lastnica (vse pravice)' : 'teren'}</p></section>
    <ul class="menu">
      <li><a href="#cenik">${icon('tag')}<span>Cenik paketov</span>${icon('chevR')}</a></li>
      <li><a href="#zaloga">${icon('box')}<span>Zaloga čistil in opreme</span>${icon('chevR')}</a></li>
      ${S.admin ? html`<li><a href="#sms">${icon('mail')}<span>SMS obvestila</span>${icon('chevR')}</a></li>` : ''}
      ${S.admin ? html`<li><a href="#finance">${icon('chart')}<span>Finance in analiza</span>${icon('chevR')}</a></li>` : ''}
      <li><button data-act="edit-name">${icon('edit')}<span>Moje ime</span>${icon('chevR')}</button></li>
      <li><button data-act="logout">${icon('logout')}<span>Odjava</span>${icon('chevR')}</button></li>
    </ul>
    <section class="card">
      <h2>Namesti na telefon</h2>
      <p><b>iPhone:</b> v Safariju tapni Deli → »Dodaj na začetni zaslon«.</p>
      <p><b>Android:</b> v Chromu tapni ⋮ → »Namesti aplikacijo« ali »Dodaj na začetni zaslon«.</p>
    </section>
    ${isDemo ? html`<section class="card"><h2>Demo način</h2><p class="muted">Podatki so vzorčni in shranjeni samo v tem brskalniku.</p><button class="btn" data-act="demo-reset">Ponastavi vzorčne podatke</button></section>` : ''}
  `));
}

// ---------------- Dejanja (en poslušalec za vse) ----------------
const actions = {
  'reload': () => route(),
  'back': (el) => { if (navCount > 1) history.back(); else location.hash = el.dataset.fallback; },
  'demo-login': async (el) => { setSession(await db.signIn(el.dataset.role)); await start(); },
  'logout': async () => { await db.signOut(); setSession(null); location.hash = ''; route(); },
  'demo-reset': async () => { if (await confirmSheet('Ponastavim demo?', 'Vse spremembe v demo načinu bodo izgubljene.', 'Ponastavi')) { db.reset(); await loadRefs(); toast('Ponastavljeno.'); location.hash = 'danes'; route(); } },
  'week': (el) => { S.day = ymd(addDays(parseYmd(S.day), +el.dataset.d)); todayView(); },
  'day': (el) => { S.day = el.dataset.day; todayView(); },
  'new-job': (el) => jobForm({}, { customer_id: el.dataset.customer }),
  'edit-job': async (el) => jobForm(await db.get('jobs', el.dataset.id)),
  'start-job': async (el) => { await db.update('jobs', el.dataset.id, { status: 'in_progress', started_at: new Date().toISOString() }); toast('Delo začeto. Ne pozabi slik »pred«.'); route(); },
  'restore-job': async (el) => { await db.update('jobs', el.dataset.id, { status: 'planned' }); route(); },
  'cancel-job': async (el) => { if (await confirmSheet('Prekličem delo?', 'Delo ostane v zgodovini kot preklicano.', 'Prekliči delo')) { await db.update('jobs', el.dataset.id, { status: 'cancelled' }); toast('Delo preklicano.'); route(); } },
  'delete-job': async (el) => {
    if (!(await confirmSheet('Izbrišem delo?', 'Delo in njegove slike bodo trajno izbrisani.'))) return;
    const ph = await db.list('photos', { eq: { job_id: el.dataset.id } });
    for (const p of ph) await db.remove('photos', p.id);
    await db.removeFiles(ph.flatMap((p) => [p.path, p.thumb_path]).filter(Boolean));
    const dd = await db.list('documents', { eq: { job_id: el.dataset.id } });
    for (const d of dd) await db.remove('documents', d.id);
    await db.removeFiles(dd.flatMap((d) => [d.path, d.thumb_path]).filter(Boolean));
    await db.remove('jobs', el.dataset.id); toast('Delo izbrisano.'); location.hash = 'danes';
  },
  'finish-job': async (el) => {
    const j = await db.get('jobs', el.dataset.id);
    await loadRefs();
    const pk = S.packages.filter((p) => !p.is_addon && (p.active !== false || p.id === j.package_id));
    const ad = S.packages.filter((p) => p.is_addon && p.active !== false);
    const prevUp = j.upsells || [];
    openSheet({
      title: 'Zaključi delo', submit: 'Zaključi delo',
      body: html`
        <label>Opravljeni paket
          <select name="package_id">
            ${pk.map((p) => html`<option value="${p.id}" data-price="${p.id === j.package_id ? j.price : p.price}" ${p.id === j.package_id ? raw('selected') : ''}>${p.name} – ${eur(p.id === j.package_id ? j.price : p.price)}</option>`)}
            <option value="" data-price="${j.package_id ? '' : j.price}" ${j.package_id ? '' : raw('selected')}>Po meri${j.package_id ? '' : ' – ' + eur(j.price)}</option>
          </select>
        </label>
        <p class="lbl">Dodatki (upsells)</p>
        ${ad.length ? html`<div class="upsells">${ad.map((p) => html`
          <label class="up"><input type="checkbox" name="up" value="${p.id}" data-name="${p.name}" data-price="${p.price}" ${prevUp.some((u) => u.id === p.id) ? raw('checked') : ''}><span>${p.name}<b>+${eur(p.price)}</b></span></label>`)}</div>` : ''}
        <div class="custom-ups" data-custom></div>
        <button type="button" class="link-btn" data-add-up>+ Drug dodatek</button>
        <label>Opis opravljenega dela<textarea name="work_notes" rows="3" placeholder="npr. Premium + ozonacija, dodatno očiščene dlake v prtljažniku">${j.work_notes || ''}</textarea></label>
        <div class="total-box"><span>Skupaj za plačilo</span><label class="sr-only" for="fin-price">Skupaj (€)</label><input id="fin-price" name="price" inputmode="decimal" required><small data-calc></small></div>
        <p class="lbl">Način plačila</p>
        <div class="seg four">
          <label><input type="radio" name="pay" value="gotovina" checked><span>Gotovina</span></label>
          <label><input type="radio" name="pay" value="kartica"><span>Kartica</span></label>
          <label><input type="radio" name="pay" value="nakazilo"><span>Nakazilo</span></label>
          <label><input type="radio" name="pay" value=""><span>Še ne</span></label>
        </div>
        <p class="muted small">Preden zaključiš, poslikaj avto »po«.</p>`,
      onOpen(f) {
        let manual = false;
        const box = f.querySelector('[data-custom]');
        const addCustom = (name = '', price = '') => {
          const r = document.createElement('div'); r.className = 'cu-row';
          r.innerHTML = html`<input name="cu_name" placeholder="Dodatek" value="${name}"><input name="cu_price" inputmode="decimal" placeholder="€" value="${price}"><button type="button" class="icon-btn" aria-label="Odstrani">${icon('x')}</button>`.s;
          r.querySelector('button').onclick = () => { r.remove(); calc(); };
          box.append(r);
        };
        prevUp.filter((u) => !u.id).forEach((u) => addCustom(u.name, u.price));
        const calc = () => {
          const base = num(f.package_id.selectedOptions[0]?.dataset.price || 0);
          const ups = [...f.querySelectorAll('[name=up]:checked')].reduce((a, c) => a + num(c.dataset.price), 0)
            + [...box.querySelectorAll('[name=cu_price]')].reduce((a, c) => a + num(c.value), 0);
          f.querySelector('[data-calc]').textContent = ups ? `paket ${eur(base)} + dodatki ${eur(ups)}` : `paket ${eur(base)}`;
          if (!manual) f.price.value = String(Math.round((base + ups) * 100) / 100).replace('.', ',');
        };
        f.querySelector('[data-add-up]').onclick = () => { addCustom(); box.lastChild.querySelector('input').focus(); };
        f.addEventListener('input', (e) => { if (e.target.name === 'price') manual = true; else if (['up', 'cu_price', 'package_id'].includes(e.target.name)) calc(); });
        f.addEventListener('change', (e) => { if (['up', 'package_id'].includes(e.target.name)) calc(); });
        calc();
      },
      async onSubmit(fd, f) {
        const pay = fd.get('pay');
        const p = S.packages.find((x) => x.id === fd.get('package_id'));
        const upsells = [
          ...[...f.querySelectorAll('[name=up]:checked')].map((c) => ({ id: c.value, name: c.dataset.name, price: num(c.dataset.price) })),
          ...[...f.querySelectorAll('.cu-row')].map((r) => ({ name: r.querySelector('[name=cu_name]').value.trim(), price: num(r.querySelector('[name=cu_price]').value) })).filter((u) => u.name || u.price),
        ].map((u) => ({ ...u, name: u.name || 'Dodatek' }));
        await db.update('jobs', j.id, {
          status: 'done', finished_at: new Date().toISOString(), work_notes: fd.get('work_notes').trim(),
          package_id: p?.id || null, title: p ? p.name : j.title, upsells, price: num(fd.get('price')),
          paid: !!pay, payment_method: pay || null, paid_at: pay ? new Date().toISOString() : null,
        });
        toast('Delo zaključeno.'); route();
      },
    });
  },
  'mark-paid': (el) => {
    openSheet({
      title: 'Plačilo', submit: 'Potrdi plačilo',
      body: html`<div class="seg three">
        <label><input type="radio" name="pay" value="gotovina" checked><span>Gotovina</span></label>
        <label><input type="radio" name="pay" value="kartica"><span>Kartica</span></label>
        <label><input type="radio" name="pay" value="nakazilo"><span>Nakazilo</span></label></div>`,
      async onSubmit(fd) { await db.update('jobs', el.dataset.id, { paid: true, payment_method: fd.get('pay'), paid_at: new Date().toISOString() }); toast('Označeno kot plačano.'); route(); },
    });
  },
  'work-notes': async (el) => {
    const j = await db.get('jobs', el.dataset.id);
    openSheet({ title: 'Opombe po delu', body: html`<label>Opombe<textarea name="w" rows="4">${j.work_notes || ''}</textarea></label>`, async onSubmit(fd) { await db.update('jobs', j.id, { work_notes: fd.get('w').trim() }); route(); } });
  },
  'view-photo': (el) => viewPhotos({ job_id: el.dataset.job, kind: el.dataset.kind }, el.dataset.pid),
  'view-cphoto': (el) => viewPhotos(el.dataset.kind ? { customer_id: el.dataset.customer, kind: el.dataset.kind } : { customer_id: el.dataset.customer }, el.dataset.pid),
  'new-customer': () => customerForm(),
  'camera': async (el) => {
    const shots = await snapPhotos({ title: el.dataset.kind === 'pred' ? 'Slike pred' : el.dataset.kind === 'po' ? 'Slike po' : 'Pogodba' });
    if (shots && shots.length) await uploadFiles(shots, { kind: el.dataset.kind, job: el.dataset.job, customer: el.dataset.customer }, el);
  },
  'new-doc': (el) => docForm({}, el.dataset.customer || null, el.dataset.job || null),
  'link-docs': async (el) => {
    const j = await db.get('jobs', el.dataset.id);
    const lib = (await db.list('documents', { order: ['title', 'asc'] })).filter((d) => !d.customer_id);
    const cur = new Set(j.linked_docs || []);
    openSheet({
      title: 'Pripni iz Dokumentov', submit: 'Shrani',
      body: lib.length ? html`<p class="muted small">Izberi navodila ali druge dokumente, ki jih Max rabi pri tem delu.</p>
        <div class="checklist">${lib.map((d) => html`<label class="check-row"><input type="checkbox" name="doc" value="${d.id}" ${cur.has(d.id) ? raw('checked') : ''}><span><b>${d.title}</b><small>${d.category || ''}</small></span></label>`)}</div>`
        : html`<p class="muted">V zavihku Dokumenti še ni dokumentov.</p>`,
      async onSubmit(fd) { await db.update('jobs', j.id, { linked_docs: fd.getAll('doc') }); toast('Dokumenti posodobljeni.'); route(); },
    });
  },
  'edit-doc': async (el) => docForm(await db.get('documents', el.dataset.id)),
  'doc-cat': (el) => { docCat = el.dataset.cat; docsView(); },
  'doc-img': async (el) => { const u = await db.urls([el.dataset.path]); openViewer([{ url: u[el.dataset.path], caption: el.dataset.title }]); },
  'doc-missing': () => toast('Vzorčni dokument v demo načinu nima vsebine – naloži svojega.'),
  'edit-customer': (el) => customerForm(cust(el.dataset.id)),
  'delete-customer': async (el) => {
    const n = (await db.list('jobs', { eq: { customer_id: el.dataset.id } })).length;
    if (n) { toast(`Stranka ima ${n} del – najprej jih izbriši.`, 'err'); return; }
    if (await confirmSheet('Izbrišem stranko?', 'Stranka in njena vozila bodo izbrisani.')) {
      for (const v of custVehicles(el.dataset.id)) await db.remove('vehicles', v.id);
      await db.remove('customers', el.dataset.id); toast('Stranka izbrisana.'); location.hash = 'stranke';
    }
  },
  'vehicle': (el) => vehicleForm(el.dataset.customer, el.dataset.id ? veh(el.dataset.id) : {}),
  'package': (el) => packageForm(el.dataset.id ? S.packages.find((p) => p.id === el.dataset.id) : { is_addon: !!el.dataset.addon }),
  'edit-name': () => openSheet({
    title: 'Moje ime', body: html`<label>Ime<input name="n" value="${S.profile.name}" required></label>`,
    async onSubmit(fd) { const n = fd.get('n').trim(); await db.update('profiles', S.profile.id, { name: n }); S.profile.name = n; route(); },
  }),
};
export function registerActions(o) { Object.assign(actions, o); }

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !actions[el.dataset.act]) return;
  e.preventDefault();
  try { await actions[el.dataset.act](el, e); } catch (err) { console.error(err); toast('Napaka: ' + err.message, 'err'); }
});
document.addEventListener('change', (e) => {
  const inp = e.target.closest('input[data-upload]');
  if (inp) uploadPhotos(inp);
});

// ---------------- Zagon ----------------
async function start() {
  await loadRefs();
  if (!location.hash || location.hash === '#') { location.hash = 'danes'; return; } // hashchange sam pokliče route()
  route();
}
(async () => {
  try { setSession(await db.session()); } catch (e) { setSession(null); }
  if (S.session) await start(); else route();
  document.documentElement.classList.add('ready');
})();

try {
  // Samo na pravi objavi (Netlify, GitHub Pages), ne v predogledu znotraj Claude.
  if ('serviceWorker' in navigator && location.protocol === 'https:' && window.self === window.top) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
} catch (e) { /* ni podprto */ }
