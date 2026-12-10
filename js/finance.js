// Finance – vidi in ureja samo lastnica (admin). Prihodki se računajo sami iz zaključenih del.
import { db } from './db.js';
import { html, raw, $, uid, ymd, hm, fmtDateShort, parseYmd, addDays, startOfWeek, DAYS, MONTHS, MONTHS_SHORT, fmtDate, eur, eur0, num, compressImage, fmtDur, basePrice, upSum } from './util.js';
import { icon, toast, openSheet, confirmSheet, openViewer, snapPhotos, PAY } from './ui.js';

export const CATEGORIES = ['Material in čistila', 'Gorivo', 'Oprema', 'Vozilo – vzdrževanje', 'Prispevki', 'Najemnina', 'Telefon in internet', 'Zavarovanje', 'Računovodstvo', 'Oglaševanje', 'Drugo'];

const now = new Date();
const F = { kind: 'month', y: now.getFullYear(), m: now.getMonth(), tab: 'projekcija' };
export const setFinTab = (t) => { F.tab = t; };
let ctx;

function range(kind, y, m) {
  return kind === 'month' ? [new Date(y, m, 1), new Date(y, m + 1, 1)] : [new Date(y, 0, 1), new Date(y + 1, 0, 1)];
}
function prevPeriod() { return F.kind === 'month' ? (F.m === 0 ? [F.y - 1, 11] : [F.y, F.m - 1]) : [F.y - 1, 0]; }
const inR = (d, [a, b]) => d >= a && d < b;
const compact = (n) => { const a = Math.abs(n); const s = n < 0 ? '−' : ''; return a >= 1000 ? s + (a / 1000).toFixed(a >= 10000 ? 0 : 1).replace('.', ',') + 'k' : s + Math.round(a); };
const jobDate = (j) => new Date(j.scheduled_at);

export async function financeView(c) {
  ctx = c;
  const { S, shell, topbar } = c;
  // Naloži prejšnje + tekoče leto (za primerjavo in letni graf)
  const from = new Date(F.y - 1, 0, 1), to = new Date(F.y + 1, 0, 1);
  const [jobs, expenses, incomes, unpaidAll] = await Promise.all([
    db.list('jobs', { eq: { status: 'done' }, gte: { scheduled_at: from.toISOString() }, lt: { scheduled_at: to.toISOString() }, order: ['scheduled_at', 'desc'] }),
    db.list('expenses', { gte: { date: ymd(from) }, lt: { date: ymd(to) }, order: ['date', 'desc'] }),
    db.list('incomes', { gte: { date: ymd(from) }, lt: { date: ymd(to) }, order: ['date', 'desc'] }),
    db.list('jobs', { eq: { status: 'done', paid: false }, order: ['scheduled_at', 'asc'] }),
  ]);
  const R = range(F.kind, F.y, F.m);
  const [py, pm] = prevPeriod(); const PR = range(F.kind, py, pm);
  const pick = (r) => ({
    jobs: jobs.filter((j) => inR(jobDate(j), r)),
    exp: expenses.filter((e) => inR(parseYmd(e.date), r)),
    inc: incomes.filter((i) => inR(parseYmd(i.date), r)),
  });
  const cur = pick(R), prev = pick(PR);
  const sum = (p) => {
    const rev = p.jobs.reduce((a, j) => a + num(j.price), 0) + p.inc.reduce((a, i) => a + num(i.amount), 0);
    const ex = p.exp.reduce((a, e) => a + num(e.amount), 0);
    return { rev, ex, profit: rev - ex };
  };
  const T = sum(cur), PT = sum(prev);
  const unpaid = unpaidAll.reduce((a, j) => a + num(j.price), 0);
  const label = F.kind === 'month' ? `${MONTHS[F.m]} ${F.y}` : `leto ${F.y}`;
  const prevLabel = F.kind === 'month' ? MONTHS[pm] : String(py);

  const delta = (a, b, invert) => {
    if (!b) return html`<small class="muted">prej ${eur0(b)}</small>`;
    const p = Math.round(((a - b) / Math.abs(b)) * 100);
    const good = invert ? p <= 0 : p >= 0;
    return html`<small class="${good ? 'ok' : 'warn'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)} % glede na ${prevLabel}</small>`;
  };

  const head = html`
    <section class="hero slim fin-hero">
      <h1>Finance</h1>
      <div class="period" ${F.tab === 'projekcija' ? raw('hidden') : ''}>
        <div class="seg small-seg">
          <label><input type="radio" name="pk" value="month" data-fin="kind" ${F.kind === 'month' ? raw('checked') : ''}><span>Mesec</span></label>
          <label><input type="radio" name="pk" value="year" data-fin="kind" ${F.kind === 'year' ? raw('checked') : ''}><span>Leto</span></label>
        </div>
        <div class="period-nav">
          <button class="icon-btn" data-fin="prev" aria-label="Prejšnje obdobje">${icon('chevL')}</button>
          <b>${label}</b>
          <button class="icon-btn" data-fin="next" aria-label="Naslednje obdobje">${icon('chevR')}</button>
        </div>
      </div>
      <div class="ftabs" role="tablist">
        ${[['projekcija', 'Projekcija'], ['pregled', 'Pregled'], ['stroski', 'Stroški'], ['prihodki', 'Prihodki']].map(([k, l]) => html`<button role="tab" aria-selected="${F.tab === k}" class="${F.tab === k ? 'on' : ''}" data-fin="tab" data-tab="${k}">${l}</button>`)}
      </div>
    </section>`;

  let body;
  if (F.tab === 'pregled') body = overview();
  else if (F.tab === 'projekcija') body = await projectionTab();
  else if (F.tab === 'stroski') body = await expensesTab();
  else body = incomesTab();

  ctx.app.innerHTML = shell('finance', html`${head}${body}`, { top: '' }).s;

  // ---------- Pregled ----------
  function overview() {
    // Letni graf po mesecih
    const months = [...Array(12)].map((_, i) => {
      const r = range('month', F.y, i); const s = sum(pick(r));
      return { i, ...s };
    });
    const max = Math.max(1, ...months.map((x) => Math.max(x.rev, x.ex)));
    const byCat = {}; cur.exp.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + num(e.amount); });
    const byPkg = {}; cur.jobs.forEach((j) => { const k = j.title || 'Drugo'; byPkg[k] = byPkg[k] || { n: 0, v: 0 }; byPkg[k].n++; byPkg[k].v += basePrice(j); });
    const byUp = {}; cur.jobs.forEach((j) => (j.upsells || []).forEach((u) => { const k = u.name || 'Dodatek'; byUp[k] = byUp[k] || { n: 0, v: 0 }; byUp[k].n++; byUp[k].v += num(u.price); }));
    const upTotal = cur.jobs.reduce((a, j) => a + upSum(j), 0);
    const upJobs = cur.jobs.filter((j) => (j.upsells || []).length).length;
    const byCust = {}; cur.jobs.forEach((j) => { byCust[j.customer_id] = (byCust[j.customer_id] || 0) + num(j.price); });
    const byPay = {}; cur.jobs.forEach((j) => { const k = j.paid ? (j.payment_method || 'drugo') : 'neplačano'; byPay[k] = (byPay[k] || 0) + num(j.price); });
    const durs = cur.jobs.filter((j) => j.started_at && j.finished_at).map((j) => (new Date(j.finished_at) - new Date(j.started_at)) / 60000);
    const avgDur = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : null;
    const hours = durs.reduce((a, b) => a + b, 0) / 60;
    const bars = (obj, total, fmt = eur) => {
      const rows = Object.entries(obj).sort((a, b) => (b[1].v ?? b[1]) - (a[1].v ?? a[1]));
      const mx = Math.max(1, ...rows.map(([, v]) => v.v ?? v));
      return rows.length ? html`<ul class="hbars">${rows.map(([k, v]) => {
        const val = v.v ?? v;
        return html`<li><span class="hb-l">${k}${v.n ? html` <small class="muted">${v.n}×</small>` : ''}</span><span class="hb-t"><i style="width:${(val / mx * 100).toFixed(1)}%"></i></span><span class="hb-v">${fmt(val)}${total ? html` <small class="muted">${Math.round(val / total * 100)} %</small>` : ''}</span></li>`;
      })}</ul>` : html`<p class="muted">Ni podatkov v tem obdobju.</p>`;
    };
    const custName = (id) => ctx.S.customers.find((c) => c.id === id)?.name || 'Neznana';
    const margin = T.rev ? Math.round(T.profit / T.rev * 100) : 0;

    return html`
      <section class="kpis">
        <div class="kpi kpi-main"><span>Dobiček · ${label}</span><b class="${T.profit < 0 ? 'neg' : ''}">${eur(T.profit)}</b>${delta(T.profit, PT.profit)}<small class="muted">marža ${margin} %</small></div>
        <div class="kpi"><span>Prihodki</span><b>${eur(T.rev)}</b>${delta(T.rev, PT.rev)}</div>
        <div class="kpi"><span>Stroški</span><b>${eur(T.ex)}</b>${delta(T.ex, PT.ex, true)}</div>
        <button class="kpi warnbox" data-fin="tab" data-tab="prihodki" data-unpaid="1"><span>Neplačano (vse)</span><b>${eur(unpaid)}</b><small>${unpaidAll.length} del čaka plačilo</small></button>
      </section>

      <section class="card">
        <div class="card-h"><h2>Leto ${F.y} po mesecih</h2><span class="legend"><i class="lg-rev"></i>prihodki <i class="lg-ex"></i>stroški</span></div>
        <div class="ychart" role="img" aria-label="Prihodki in stroški po mesecih">
          ${months.map((m) => html`<button class="ym ${F.kind === 'month' && m.i === F.m ? 'sel' : ''}" data-fin="month" data-m="${m.i}" title="${MONTHS[m.i]}: prihodki ${eur(m.rev)}, stroški ${eur(m.ex)}, dobiček ${eur(m.profit)}">
            <span class="ym-bars"><i class="rev" style="height:${(m.rev / max * 100).toFixed(1)}%"></i><i class="ex" style="height:${(m.ex / max * 100).toFixed(1)}%"></i></span>
            <span class="ym-l">${MONTHS_SHORT[m.i]}</span>
            <span class="ym-p ${m.profit < 0 ? 'neg' : ''}">${m.rev || m.ex ? compact(m.profit) : ''}</span>
          </button>`)}
        </div>
        <p class="muted small">Številka pod mesecem je dobiček v € (k = tisoč). Tapni mesec za podrobnosti.</p>
      </section>

      <section class="statrow">
        <div><b>${cur.jobs.length}</b><span>opravljenih del</span></div>
        <div><b>${cur.jobs.length ? eur(cur.jobs.reduce((a, j) => a + num(j.price), 0) / cur.jobs.length) : '–'}</b><span>povprečno delo</span></div>
        <div><b>${avgDur ? fmtDur(avgDur) : '–'}</b><span>povprečno trajanje</span></div>
        <div><b>${hours ? eur(cur.jobs.filter((j) => j.started_at && j.finished_at).reduce((a, j) => a + num(j.price), 0) / hours) : '–'}</b><span>zaslužek na uro dela</span></div>
      </section>

      <section class="card"><h2>Prihodki po paketih</h2>${bars(byPkg, cur.jobs.reduce((a, j) => a + basePrice(j), 0))}</section>
      <section class="card">
        <div class="card-h"><h2>Dodatki (upsells)</h2><b class="price">${eur(upTotal)}</b></div>
        <p class="muted small">${cur.jobs.length ? `Pri ${upJobs} od ${cur.jobs.length} del (${Math.round(upJobs / cur.jobs.length * 100)} %) je bil prodan vsaj en dodatek.` : ''}</p>
        ${bars(byUp, upTotal)}
      </section>
      <section class="card"><h2>Stroški po kategorijah</h2>${bars(byCat, T.ex)}</section>
      <section class="card"><h2>Najboljše stranke</h2>${bars(Object.fromEntries(Object.entries(byCust).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => [custName(k), v])), 0)}</section>
      <section class="card"><h2>Način plačila</h2>${bars(Object.fromEntries(Object.entries(byPay).map(([k, v]) => [PAY[k] || (k === 'neplačano' ? 'Neplačano' : 'Drugo'), v])), 0)}</section>

      <section class="card">
        <h2>Izvoz</h2>
        <p class="muted">Vsi prihodki in stroški za ${label} v CSV datoteki – za Excel ali računovodjo.</p>
        <button class="btn" data-fin="csv">${icon('download')} Prenesi CSV</button>
      </section>`;
  }

  // ---------- Stroški ----------
  async function expensesTab() {
    const list = cur.exp;
    const urls = await db.urls(list.map((e) => e.receipt_thumb).filter(Boolean));
    return html`
      <section class="sumbar"><span>Stroški · ${label}</span><b>${eur(T.ex)}</b></section>
      <button class="btn primary wide" data-fin="expense">${icon('plus')} Dodaj strošek</button>
      ${list.length ? html`<ul class="ledger">${list.map((e) => html`
        <li><button data-fin="expense" data-id="${e.id}">
          ${e.receipt_thumb && urls[e.receipt_thumb] ? html`<img class="rcpt" src="${urls[e.receipt_thumb]}" alt="Račun">` : html`<span class="rcpt none">${icon('doc')}</span>`}
          <span class="lg-main"><b>${e.category}</b><small>${fmtDate(e.date)}${e.supplier ? ' · ' + e.supplier : ''}${e.description ? ' · ' + e.description : ''}</small></span>
          <span class="lg-amt neg">−${eur(e.amount)}</span>
        </button></li>`)}</ul>` : html`<div class="empty"><p>V tem obdobju ni stroškov.</p></div>`}`;
  }

  // ---------- Prihodki ----------
  function incomesTab() {
    const onlyUnpaid = F.unpaid;
    const list = onlyUnpaid ? unpaidAll.slice().reverse() : cur.jobs;
    const custName = (id) => ctx.S.customers.find((c) => c.id === id)?.name || 'Neznana';
    return html`
      <section class="sumbar"><span>${onlyUnpaid ? 'Neplačano (vse)' : 'Prihodki · ' + label}</span><b>${eur(onlyUnpaid ? unpaid : T.rev)}</b></section>
      <div class="seg filter">
        <label><input type="radio" name="uf" data-fin="unpaid" value="" ${!onlyUnpaid ? raw('checked') : ''}><span>Vsi v obdobju</span></label>
        <label><input type="radio" name="uf" data-fin="unpaid" value="1" ${onlyUnpaid ? raw('checked') : ''}><span>Samo neplačani</span></label>
      </div>
      <p class="muted small">Prihodki se vpišejo sami, ko je delo zaključeno. Tapni znesek za spremembo plačila.</p>
      ${list.length ? html`<ul class="ledger">${list.map((j) => html`
        <li><div class="lg-row">
          <a class="lg-main" href="#delo-${j.id}"><b>${custName(j.customer_id)}</b><small>${fmtDate(j.scheduled_at)} · ${j.title}</small></a>
          <button class="lg-pay ${j.paid ? 'ok' : 'warn'}" data-fin="pay" data-id="${j.id}" data-paid="${j.paid ? 1 : ''}"><b>${eur(j.price)}</b><small>${j.paid ? PAY[j.payment_method] || 'plačano' : 'neplačano'}</small></button>
        </div></li>`)}</ul>` : html`<div class="empty"><p>${onlyUnpaid ? 'Vse je plačano.' : 'V tem obdobju ni zaključenih del.'}</p></div>`}
      ${!onlyUnpaid ? html`
        <div class="card-h pad"><h2>Drugi prihodki</h2><button class="btn small" data-fin="income">${icon('plus')} Dodaj</button></div>
        ${cur.inc.length ? html`<ul class="ledger">${cur.inc.map((i) => html`
          <li><button data-fin="income" data-id="${i.id}"><span class="lg-main"><b>${i.description || 'Prihodek'}</b><small>${fmtDate(i.date)}</small></span><span class="lg-amt">${eur(i.amount)}</span></button></li>`)}</ul>`
        : html`<p class="muted pad">Npr. prodaja bona ali storitev brez dela v urniku.</p>`}` : ''}`;
  }

  // shrani za izvoz
  F._export = { cur, label };
  F._data = { expenses, incomes, jobs, unpaidAll };
}

// ---------- Projekcija: kaj prinese urnik ta teden in ta mesec ----------
async function projectionTab() {
  const n = new Date();
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  const mS = new Date(today.getFullYear(), today.getMonth(), 1), mE = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  const pS = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const wS = startOfWeek(today), wE = addDays(wS, 7);
  const from = new Date(Math.min(mS, wS, pS)), to = new Date(Math.max(mE, wE));
  const [jobs, exp, inc] = await Promise.all([
    db.list('jobs', { gte: { scheduled_at: from.toISOString() }, lt: { scheduled_at: to.toISOString() }, order: ['scheduled_at', 'asc'] }),
    db.list('expenses', { gte: { date: ymd(mS) }, lt: { date: ymd(mE) } }),
    db.list('incomes', { gte: { date: ymd(mS) }, lt: { date: ymd(mE) } }),
  ]);
  const live = jobs.filter((j) => j.status !== 'cancelled');
  const total = (l) => l.reduce((a, j) => a + num(j.price), 0);
  const calc = (a, b) => {
    const l = live.filter((j) => inR(jobDate(j), [a, b]));
    const done = l.filter((j) => j.status === 'done'), open = l.filter((j) => j.status !== 'done');
    return { l, done, open, sum: total(l), doneSum: total(done), openSum: total(open), paid: total(done.filter((j) => j.paid)) };
  };
  const W = calc(wS, wE), M = calc(mS, mE);
  const prevDone = total(live.filter((j) => j.status === 'done' && inR(jobDate(j), [pS, mS])));
  const exSum = exp.reduce((a, e) => a + num(e.amount), 0), incSum = inc.reduce((a, i) => a + num(i.amount), 0);
  const profit = M.sum + incSum - exSum;
  const cname = (id) => ctx.S.customers.find((c) => c.id === id)?.name || 'Neznana';
  const word = (k) => (k === 1 ? 'delo' : k === 2 ? 'deli' : k < 5 ? 'dela' : 'del');

  const block = (title, sub, P) => html`
    <section class="card proj">
      <div class="card-h"><h2>${title}</h2><span class="muted small">${sub}</span></div>
      <div class="proj-big"><b>${eur(P.sum)}</b><span>${P.l.length} ${word(P.l.length)} v urniku</span></div>
      <div class="proj-bar" role="img" aria-label="Opravljeno ${eur(P.doneSum)} od ${eur(P.sum)}"><i style="width:${P.sum ? (P.doneSum / P.sum * 100).toFixed(1) : 0}%"></i></div>
      <dl class="proj-rows">
        <dt><i class="dot d"></i>Že opravljeno <small>${P.done.length} ${word(P.done.length)}</small></dt><dd>${eur(P.doneSum)}</dd>
        <dt><i class="dot o"></i>Še v urniku <small>${P.open.length} ${word(P.open.length)}</small></dt><dd>${eur(P.openSum)}</dd>
        <dt class="sub">od opravljenega že plačano</dt><dd class="sub">${eur(P.paid)}</dd>
      </dl>
    </section>`;

  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const a = addDays(wS, i), b = addDays(wS, i + 1);
    const l = live.filter((j) => inR(jobDate(j), [a, b]));
    return { d: a, n: l.length, sum: total(l), done: total(l.filter((j) => j.status === 'done')) };
  });
  const dmax = Math.max(1, ...days.map((x) => x.sum));
  const tKey = ymd(today);

  return html`
    <p class="muted small" style="margin-top:0">Upošteva vsa dela v urniku po dogovorjeni ceni (brez preklicanih).</p>
    ${block('Ta teden', `${wS.getDate()}. ${wS.getMonth() + 1}. – ${addDays(wS, 6).getDate()}. ${addDays(wS, 6).getMonth() + 1}.`, W)}

    <section class="card">
      <h2>Teden po dnevih</h2>
      <ul class="hbars days">${days.map((x) => html`
        <li class="${ymd(x.d) === tKey ? 'is-today' : ''}"><span class="hb-l">${DAYS[x.d.getDay()]} ${x.d.getDate()}. <small class="muted">${x.n ? x.n + '×' : ''}</small></span>
          <span class="hb-t"><i style="width:${(x.sum / dmax * 100).toFixed(1)}%"></i><i class="done" style="width:${(x.done / dmax * 100).toFixed(1)}%"></i></span>
          <span class="hb-v">${x.sum ? eur(x.sum) : '–'}</span></li>`)}</ul>
    </section>

    ${block('Ta mesec', `${MONTHS[today.getMonth()]} ${today.getFullYear()}`, M)}

    <section class="card">
      <h2>Pričakovan dobiček ${MONTHS[today.getMonth()]}</h2>
      <dl class="proj-rows calc">
        <dt>Prihodki iz urnika</dt><dd>${eur(M.sum)}</dd>
        ${incSum ? html`<dt>Drugi prihodki</dt><dd>+ ${eur(incSum)}</dd>` : ''}
        <dt>Stroški do danes</dt><dd>− ${eur(exSum)}</dd>
        <dt class="tot">Pričakovan dobiček</dt><dd class="tot ${profit < 0 ? 'neg' : ''}">${eur(profit)}</dd>
      </dl>
      <p class="muted small">${MONTHS[pS.getMonth()].replace(/^./, (c) => c.toUpperCase())} je prinesel ${eur(prevDone)} iz opravljenih del${prevDone ? html` – urnik za ${MONTHS[today.getMonth()]} je trenutno ${M.sum >= prevDone ? 'višji za' : 'nižji za'} ${eur(Math.abs(M.sum - prevDone))}` : ''}. Stroški, ki jih še nisi vnesla (npr. prispevki), niso upoštevani.</p>
    </section>

    <section class="card">
      <h2>Še v urniku ta mesec <span class="muted">${M.open.length}</span></h2>
      ${M.open.length ? html`<ul class="mini-list">${M.open.map((j) => html`
        <li><a href="#delo-${j.id}"><span>${DAYS[new Date(j.scheduled_at).getDay()]} ${fmtDateShort(j.scheduled_at)}<br><small class="muted">${hm(new Date(j.scheduled_at))}</small></span><span>${cname(j.customer_id)}<br><small class="muted">${j.title}</small></span><b>${eur(j.price)}</b></a></li>`)}</ul>`
      : html`<p class="muted">Za ta mesec ni več načrtovanih del.</p>`}
    </section>`;
}

function rerender() { financeView(ctx); }

function expenseForm(e = {}) {
  const isNew = !e.id;
  openSheet({
    title: isNew ? 'Nov strošek' : 'Uredi strošek',
    danger: isNew ? null : { label: 'Izbriši', onClick: async () => { if (await confirmSheet('Izbrišem strošek?', 'Strošek bo trajno izbrisan.')) { await db.remove('expenses', e.id); if (e.receipt_path) await db.removeFiles([e.receipt_path, e.receipt_thumb]); toast('Izbrisano.'); rerender(); } } },
    body: html`
      <div class="two"><label>Datum<input type="date" name="date" value="${e.date || ymd(new Date())}" required></label>
      <label>Znesek (€)<input name="amount" inputmode="decimal" value="${e.amount ?? ''}" required></label></div>
      <label>Kategorija<select name="category">${CATEGORIES.map((c) => html`<option ${c === (e.category || CATEGORIES[0]) ? raw('selected') : ''}>${c}</option>`)}</select></label>
      <label>Dobavitelj<input name="supplier" value="${e.supplier || ''}" placeholder="npr. Petrol"></label>
      <label>Opis<input name="description" value="${e.description || ''}"></label>
      <p class="lbl" data-fname>${e.receipt_path ? 'Račun je priložen – lahko ga zamenjaš' : 'Račun (neobvezno)'}</p>
      <div class="two">
        <button type="button" class="filebox" data-snap>${icon('camera')}<span>Slikaj račun</span></button>
        <label class="filebox">${icon('gallery')}<span>Iz galerije</span><input type="file" name="receipt" accept="image/*" hidden></label>
      </div>
      ${e.receipt_path ? html`<button type="button" class="link-btn" data-fin="receipt" data-path="${e.receipt_path}">Poglej priložen račun</button>` : ''}`,
    onOpen(f) {
      let chosen = null;
      const pick = (file, label) => { if (!file) return; chosen = file; f.querySelector('[data-fname]').textContent = '✓ ' + label; };
      f.receipt.addEventListener('change', () => pick(f.receipt.files[0], 'Račun izbran: ' + (f.receipt.files[0]?.name || 'slika')));
      f.querySelector('[data-snap]').addEventListener('click', async () => {
        const shots = await snapPhotos({ single: true, title: 'Slikaj račun' });
        if (shots && shots[0]) pick(shots[0], 'Račun poslikan');
      });
      f._receipt = () => chosen;
    },
    async onSubmit(fd, form) {
      const row = { date: fd.get('date'), amount: num(fd.get('amount')), category: fd.get('category'), supplier: fd.get('supplier').trim(), description: fd.get('description').trim() };
      const file = form._receipt();
      if (file && file.size) {
        const { full, thumb } = await compressImage(file);
        const base = `finance/${uid()}`;
        row.receipt_path = await db.upload(base + '.jpg', full);
        row.receipt_thumb = await db.upload(base + '_t.jpg', thumb);
        if (e.receipt_path) await db.removeFiles([e.receipt_path, e.receipt_thumb]);
      }
      if (isNew) await db.insert('expenses', row); else await db.update('expenses', e.id, row);
      toast('Strošek shranjen.'); rerender();
    },
  });
}

function incomeForm(i = {}) {
  const isNew = !i.id;
  openSheet({
    title: isNew ? 'Drug prihodek' : 'Uredi prihodek',
    danger: isNew ? null : { label: 'Izbriši', onClick: async () => { if (await confirmSheet('Izbrišem prihodek?', 'Vnos bo trajno izbrisan.')) { await db.remove('incomes', i.id); rerender(); } } },
    body: html`
      <div class="two"><label>Datum<input type="date" name="date" value="${i.date || ymd(new Date())}" required></label>
      <label>Znesek (€)<input name="amount" inputmode="decimal" value="${i.amount ?? ''}" required></label></div>
      <label>Opis<input name="description" value="${i.description || ''}" required></label>`,
    async onSubmit(fd) {
      const row = { date: fd.get('date'), amount: num(fd.get('amount')), description: fd.get('description').trim() };
      if (isNew) await db.insert('incomes', row); else await db.update('incomes', i.id, row);
      toast('Shranjeno.'); rerender();
    },
  });
}

function csvExport() {
  const { cur, label } = F._export;
  const name = (id) => ctx.S.customers.find((c) => c.id === id)?.name || '';
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Vrsta', 'Datum', 'Stranka / dobavitelj', 'Opis', 'Kategorija', 'Znesek', 'Plačano', 'Način plačila']];
  cur.jobs.forEach((j) => rows.push(['Prihodek', fmtDate(j.scheduled_at), name(j.customer_id), j.title, 'Storitev', num(j.price).toFixed(2).replace('.', ','), j.paid ? 'da' : 'ne', PAY[j.payment_method] || '']));
  cur.inc.forEach((i) => rows.push(['Prihodek', fmtDate(i.date), '', i.description, 'Drugo', num(i.amount).toFixed(2).replace('.', ','), 'da', '']));
  cur.exp.forEach((e) => rows.push(['Strošek', fmtDate(e.date), e.supplier, e.description, e.category, (-num(e.amount)).toFixed(2).replace('.', ','), '', '']));
  const csv = '﻿' + rows.map((r) => r.map(q).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `finance-${label.replace(/\s+/g, '-')}.csv`;
  document.body.append(a); a.click(); a.remove();
  toast('CSV pripravljen.');
}

// Lasten poslušalec za finance (data-fin)
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-fin]');
  if (!el || !ctx) return;
  const a = el.dataset.fin;
  if (['kind', 'unpaid'].includes(a)) return; // radii – obravnava change
  e.preventDefault();
  try {
    if (a === 'prev' || a === 'next') {
      const d = a === 'prev' ? -1 : 1;
      if (F.kind === 'month') { const t = new Date(F.y, F.m + d, 1); F.y = t.getFullYear(); F.m = t.getMonth(); } else F.y += d;
      rerender();
    } else if (a === 'tab') { F.tab = el.dataset.tab; F.unpaid = !!el.dataset.unpaid; rerender(); }
    else if (a === 'month') { F.kind = 'month'; F.m = +el.dataset.m; rerender(); }
    else if (a === 'expense') expenseForm(el.dataset.id ? F._data.expenses.find((x) => x.id === el.dataset.id) : {});
    else if (a === 'income') incomeForm(el.dataset.id ? F._data.incomes.find((x) => x.id === el.dataset.id) : {});
    else if (a === 'csv') csvExport();
    else if (a === 'receipt') { const u = await db.urls([el.dataset.path]); openViewer([{ url: u[el.dataset.path], caption: 'Račun' }]); }
    else if (a === 'pay') {
      const id = el.dataset.id;
      openSheet({
        title: 'Plačilo', submit: 'Shrani',
        body: html`<div class="seg four">
          <label><input type="radio" name="pay" value=""><span>Neplačano</span></label>
          <label><input type="radio" name="pay" value="gotovina" checked><span>Gotovina</span></label>
          <label><input type="radio" name="pay" value="kartica"><span>Kartica</span></label>
          <label><input type="radio" name="pay" value="nakazilo"><span>Nakazilo</span></label></div>`,
        async onSubmit(fd) { const p = fd.get('pay'); await db.update('jobs', id, { paid: !!p, payment_method: p || null, paid_at: p ? new Date().toISOString() : null }); toast('Shranjeno.'); rerender(); },
      });
    }
  } catch (err) { console.error(err); toast('Napaka: ' + err.message, 'err'); }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-fin]');
  if (!el || !ctx) return;
  if (el.dataset.fin === 'kind') { F.kind = el.value; rerender(); }
  if (el.dataset.fin === 'unpaid') { F.unpaid = !!el.value; rerender(); }
});
