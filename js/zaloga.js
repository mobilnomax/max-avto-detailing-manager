// Zaloga čistil in opreme. Max označi stanje z enim tapom, Anja dobi seznam za nakup.
import { db } from './db.js';
import { html, raw, ymd, eur, num, fmtDate } from './util.js';
import { icon, toast, openSheet, confirmSheet } from './ui.js';

export const CATS = ['Čistila', 'Zaščita in nega', 'Krpe, gobe in rokavice', 'Krtače in pribor'];
// Stanja: tekočine 4, pripomočki 3 (shranjeno v isti stolpec)
const LEVELS = {
  liquid: [['polno', 'Polno'], ['pol', 'Pol'], ['malo', 'Malo'], ['prazno', 'Prazno']],
  item: [['polno', 'V redu'], ['pol', 'Obrabljeno'], ['prazno', 'Zamenjaj']],
};
export const needsBuy = (s) => s.active !== false && (s.level === 'prazno' || (s.kind === 'liquid' && s.level === 'malo'));

let ctx, filter = 'vse';

export async function zalogaView(c) {
  ctx = c;
  const { S, shell, topbar } = c;
  const all = (await db.list('supplies', { order: ['name', 'asc'] })).filter((s) => s.active !== false);
  const buy = all.filter(needsBuy);
  if (filter !== 'vse' && filter !== 'nakup' && !CATS.includes(filter)) filter = 'vse';
  const list = filter === 'nakup' ? buy : filter === 'vse' ? all : all.filter((s) => s.category === filter);
  const groups = CATS.map((cat) => [cat, list.filter((s) => s.category === cat)]).filter(([, l]) => l.length);
  const other = list.filter((s) => !CATS.includes(s.category));
  if (other.length) groups.push(['Drugo', other]);
  const buySum = buy.reduce((a, s) => a + num(s.price), 0);

  const row = (s) => html`
    <li class="sup ${needsBuy(s) ? 'low' : ''}">
      <button class="sup-main" data-z="edit" data-id="${s.id}">
        <b>${s.name}</b>
        <small>${[s.product, s.size, s.qty > 1 ? s.qty + ' kos' : ''].filter(Boolean).join(' · ')}</small>
      </button>
      <div class="lvl" role="radiogroup" aria-label="Stanje: ${s.name}">
        ${LEVELS[s.kind === 'item' ? 'item' : 'liquid'].map(([v, l]) => html`<button role="radio" aria-checked="${s.level === v}" class="lv lv-${v} ${s.level === v ? 'on' : ''}" data-z="level" data-id="${s.id}" data-v="${v}">${l}</button>`)}
      </div>
    </li>`;

  ctx.app.innerHTML = shell('vec', html`
    <section class="hero slim"><h1>Zaloga</h1><p class="hero-sub">Tapni stanje, ko se kaj prazni. ${S.admin ? 'Seznam za nakup se sestavi sam.' : 'Anja bo videla, kaj je treba kupiti.'}</p></section>
    ${buy.length ? html`<button class="buybox" data-z="filter" data-f="nakup">
      <span>${icon('alert')}</span><span><b>Za nakup: ${buy.length}</b><small>${buy.slice(0, 3).map((s) => s.name).join(', ')}${buy.length > 3 ? ' …' : ''}</small></span><span class="price">~${eur(buySum)}</span></button>` : ''}
    <div class="chips">${[['vse', 'Vse'], ['nakup', `Za nakup${buy.length ? ' (' + buy.length + ')' : ''}`], ...CATS.map((c2) => [c2, c2])].map(([k, l]) => html`<button class="chip ${filter === k ? 'on' : ''}" data-z="filter" data-f="${k}">${l}</button>`)}</div>
    ${filter === 'nakup' && buy.length ? html`
      <section class="card">
        <div class="card-h"><h2>Seznam za nakup</h2><span class="price">~${eur(buySum)}</span></div>
        <ul class="mini-list">${buy.map((s) => html`<li><div class="ml-row buyrow"><span>${s.ref || ''}</span><span>${s.name}<br><small class="muted">${s.product}${s.supplier ? ' · ' + s.supplier : ''}</small></span><b>${eur(s.price)}</b></div>
          <button class="btn small" data-z="bought" data-id="${s.id}">${icon('check')} Kupljeno</button></li>`)}</ul>
        <button class="btn small" data-z="copy">Kopiraj seznam</button>
      </section>` : ''}
    ${groups.length ? groups.map(([cat, l]) => html`<h2 class="grp">${cat}</h2><ul class="suplist">${l.map(row)}</ul>`)
      : html`<div class="empty"><p>${filter === 'nakup' ? 'Ničesar ni treba kupiti.' : 'Zaloga je prazna.'}</p></div>`}
    <button class="btn primary wide" data-z="edit">${icon('plus')} Dodaj izdelek</button>
  `, { top: topbar('Zaloga', '#vec') }).s;
}

function rerender() { zalogaView(ctx); }

function supplyForm(s = {}) {
  const isNew = !s.id;
  openSheet({
    title: isNew ? 'Nov izdelek' : 'Uredi izdelek',
    danger: !isNew && ctx.S.admin ? { label: 'Izbriši', onClick: async () => { if (await confirmSheet('Izbrišem izdelek?', 'Izdelek bo odstranjen iz zaloge.')) { await db.remove('supplies', s.id); toast('Izbrisano.'); rerender(); } } } : null,
    body: html`
      <label>Ime<input name="name" value="${s.name || ''}" required placeholder="npr. Aktivna pena"></label>
      <label>Izdelek<input name="product" value="${s.product || ''}" placeholder="npr. ADBL Yeti Cherry Foam"></label>
      <div class="two">
        <label>Kategorija<select name="category">${CATS.map((c) => html`<option ${c === (s.category || CATS[0]) ? raw('selected') : ''}>${c}</option>`)}</select></label>
        <label>Vrsta<select name="kind"><option value="liquid" ${s.kind !== 'item' ? raw('selected') : ''}>Tekočina / sredstvo</option><option value="item" ${s.kind === 'item' ? raw('selected') : ''}>Pripomoček</option></select></label>
      </div>
      <div class="two">
        <label>Velikost<input name="size" value="${s.size || ''}" placeholder="1 L"></label>
        <label>Količina<input name="qty" inputmode="numeric" value="${s.qty ?? 1}"></label>
      </div>
      <div class="two">
        <label>Cena za kos (€)<input name="price" inputmode="decimal" value="${s.price ?? ''}"></label>
        <label>Šifra<input name="ref" value="${s.ref || ''}"></label>
      </div>
      <label>Dobavitelj<input name="supplier" value="${s.supplier || ''}" placeholder="npr. Operi Avto"></label>
      <label>Opombe<input name="notes" value="${s.notes || ''}"></label>
      ${s.updated_by_name ? html`<p class="muted small">Zadnja sprememba: ${s.updated_by_name}, ${fmtDate(s.updated_at)}</p>` : ''}`,
    async onSubmit(fd) {
      const row = { name: fd.get('name').trim(), product: fd.get('product').trim(), category: fd.get('category'), kind: fd.get('kind'), size: fd.get('size').trim(), qty: Math.round(num(fd.get('qty'))) || 1, price: num(fd.get('price')), ref: fd.get('ref').trim(), supplier: fd.get('supplier').trim(), notes: fd.get('notes').trim(), updated_at: new Date().toISOString(), updated_by_name: ctx.S.profile.name };
      if (isNew) await db.insert('supplies', { ...row, level: 'polno' }); else await db.update('supplies', s.id, row);
      toast('Shranjeno.'); rerender();
    },
  });
}

function boughtForm(s) {
  openSheet({
    title: 'Kupljeno: ' + s.name, submit: 'Potrdi',
    body: html`
      <p class="muted">Izdelek bo spet označen kot poln.</p>
      ${ctx.S.admin ? html`
        <label class="check"><input type="checkbox" name="exp" checked> Dodaj med stroške (Material in čistila)</label>
        <div class="two"><label>Znesek (€)<input name="amount" inputmode="decimal" value="${s.price || ''}"></label><label>Datum<input type="date" name="date" value="${ymd(new Date())}"></label></div>` : ''}`,
    async onSubmit(fd) {
      await db.update('supplies', s.id, { level: 'polno', updated_at: new Date().toISOString(), updated_by_name: ctx.S.profile.name });
      if (ctx.S.admin && fd.get('exp') && num(fd.get('amount')) > 0) {
        await db.insert('expenses', { date: fd.get('date'), category: 'Material in čistila', amount: num(fd.get('amount')), supplier: s.supplier || '', description: s.name + (s.product ? ' – ' + s.product : '') });
      }
      toast('Označeno kot kupljeno.'); rerender();
    },
  });
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-z]'); if (!el || !ctx) return;
  e.preventDefault();
  try {
    const a = el.dataset.z;
    if (a === 'filter') { filter = el.dataset.f; rerender(); }
    else if (a === 'edit') supplyForm(el.dataset.id ? await db.get('supplies', el.dataset.id) : {});
    else if (a === 'bought') boughtForm(await db.get('supplies', el.dataset.id));
    else if (a === 'level') {
      const box = el.parentElement; box.querySelectorAll('.lv').forEach((b) => { b.classList.toggle('on', b === el); b.setAttribute('aria-checked', b === el); });
      await db.update('supplies', el.dataset.id, { level: el.dataset.v, updated_at: new Date().toISOString(), updated_by_name: ctx.S.profile.name });
      const li = el.closest('.sup'); const s = { level: el.dataset.v, kind: el.closest('.lvl').children.length === 3 ? 'item' : 'liquid' };
      li.classList.toggle('low', needsBuy(s));
      if (needsBuy(s)) toast('Dodano na seznam za nakup.');
    } else if (a === 'copy') {
      const buy = (await db.list('supplies', {})).filter(needsBuy);
      const txt = buy.map((s) => `- ${s.name}${s.product ? ' (' + s.product + ')' : ''}${s.ref ? ' [' + s.ref + ']' : ''}`).join('\n');
      try { await navigator.clipboard.writeText('Za nakup:\n' + txt); toast('Seznam kopiran.'); } catch (err) { toast('Kopiranje ni uspelo.', 'err'); }
    }
  } catch (err) { console.error(err); toast('Napaka: ' + err.message, 'err'); }
});
