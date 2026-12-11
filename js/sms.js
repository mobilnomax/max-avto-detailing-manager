// SMS obvestila (samo lastnica): nastavitve, ključ ponudnika, testno sporočilo, dnevnik.
// Pošiljanje samo poteka v Supabase (časovnik vsakih 5 min), aplikacija tu le nastavlja.
import { db, isDemo } from './db.js';
import { html, raw, $, num, fmtDate, hm } from './util.js';
import { icon, toast } from './ui.js';

let ctx;
const SAMPLE = { ime: 'Ana', datum: 'jutri', ura: '09:00', naslov: 'Pristaniška ulica 12, Koper' };
const ascii = (t) => t.replace(/[čćšžđČĆŠŽĐ]/g, (c) => ({ č: 'c', ć: 'c', š: 's', ž: 'z', đ: 'd', Č: 'C', Ć: 'C', Š: 'S', Ž: 'Z', Đ: 'D' }[c]));
const GSM = /^[A-Za-z0-9 @£$¥èéùìòÇ\n\rØøÅå_ÆæßÉ!"#%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;
function render(tpl, link, useAscii) {
  let t = tpl.replace(/\{ime\}/g, SAMPLE.ime).replace(/\{datum\}/g, SAMPLE.datum).replace(/\{ura\}/g, SAMPLE.ura)
    .replace(/\{naslov\}/g, SAMPLE.naslov).replace(/\{povezava\}/g, link || 'https://g.page/…');
  return useAscii ? ascii(t) : t;
}
function parts(t) {
  const gsm = GSM.test(t); const n = t.length;
  const per1 = gsm ? 160 : 70, perN = gsm ? 153 : 67;
  return { n, gsm, parts: n <= per1 ? 1 : Math.ceil(n / perN) };
}
const ST = { v_vrsti: ['V vrsti', 'warn'], poslano: ['Poslano', 'ok'], napaka: ['Napaka', 'neg'] };
const KIND = { opomnik: 'Opomnik', zahvala: 'Zahvala', test: 'Test' };

export async function smsView(c) {
  ctx = c;
  const { shell, topbar } = c;
  if (isDemo) { ctx.app.innerHTML = shell('vec', html`<section class="hero slim"><h1>SMS obvestila</h1></section><div class="empty"><p>SMS deluje samo s pravo bazo (Supabase).</p></div>`, { top: topbar('SMS', '#vec') }).s; return; }
  const [s, hasKey, log] = await Promise.all([
    db.get('app_settings', 1),
    db.rpc('sms_has_key').catch(() => false),
    db.list('sms_log', { order: ['created_at', 'desc'], limit: 40 }),
  ]);
  if (!s) { ctx.app.innerHTML = shell('vec', html`<div class="empty"><p>Manjka tabela nastavitev. V Supabase poženi datoteko <b>supabase/02-sms-in-zaloga.sql</b>.</p></div>`, { top: topbar('SMS', '#vec') }).s; return; }
  const cnt = (k) => log.filter((l) => l.kind === k && l.status === 'poslano').length;

  ctx.app.innerHTML = shell('vec', html`
    <section class="hero slim"><h1>SMS obvestila</h1><p class="hero-sub">Pošiljajo se sama: opomnik ${s.reminder_hours} h pred terminom, zahvala ${s.thanks_minutes} min po zaključku. Ponoči (21–8 h) ne.</p></section>

    <form id="smsForm" class="stack">
      <section class="card">
        <label class="switch"><input type="checkbox" name="sms_enabled" ${s.sms_enabled ? raw('checked') : ''}><span></span><b>Samodejno pošiljanje vklopljeno</b></label>
        <p class="muted small">${s.sms_enabled ? 'Sporočila se pošiljajo.' : 'Izklopljeno – nič se ne pošlje.'} ${hasKey ? '' : html`<b class="neg">Najprej vpiši API ključ spodaj.</b>`}</p>
      </section>

      <section class="card">
        <h2>Opomnik pred terminom</h2>
        <label>Koliko ur prej<input name="reminder_hours" inputmode="numeric" value="${s.reminder_hours}"></label>
        <label>Besedilo<textarea name="tpl_reminder" rows="4">${s.tpl_reminder}</textarea></label>
        <div class="smsprev" data-prev="tpl_reminder"></div>
      </section>

      <section class="card">
        <h2>Zahvala in prošnja za oceno</h2>
        <label>Koliko minut po zaključku<input name="thanks_minutes" inputmode="numeric" value="${s.thanks_minutes}"></label>
        <label>Povezava do Google ocene<input name="review_link" type="url" value="${s.review_link || ''}" placeholder="https://g.page/r/…/review"></label>
        ${s.review_link ? '' : html`<p class="small neg">Dokler povezave ni, se zahvale ne pošiljajo.</p>`}
        <label>Besedilo<textarea name="tpl_thanks" rows="4">${s.tpl_thanks}</textarea></label>
        <div class="smsprev" data-prev="tpl_thanks"></div>
      </section>

      <section class="card">
        <h2>Ponudnik SMS</h2>
        <label>Ponudnik<select name="sms_provider">
          <option value="smsto" ${s.sms_provider === 'smsto' ? raw('selected') : ''}>SMS.to</option>
          <option value="budgetsms" ${s.sms_provider === 'budgetsms' ? raw('selected') : ''}>BudgetSMS</option></select></label>
        <div class="two" data-bsms ${s.sms_provider === 'budgetsms' ? '' : raw('hidden')}>
          <label>BudgetSMS uporabnik<input name="budgetsms_username" value="${s.budgetsms_username || ''}"></label>
          <label>BudgetSMS userid<input name="budgetsms_userid" value="${s.budgetsms_userid || ''}"></label>
        </div>
        <label>Ime pošiljatelja (do 11 znakov)<input name="sms_sender" maxlength="11" value="${s.sms_sender}"></label>
        <label class="check"><input type="checkbox" name="sms_ascii" ${s.sms_ascii ? raw('checked') : ''}> Brez šumnikov (č→c) – SMS je do 2× cenejši</label>
      </section>
      <button class="btn primary wide" type="submit">Shrani nastavitve</button>
    </form>

    <section class="card">
      <h2>API ključ ${hasKey ? html`<span class="pill st-done">shranjen</span>` : html`<span class="pill st-cancel">ni vpisan</span>`}</h2>
      <p class="muted small">Ključ dobiš v računu pri ponudniku (pri BudgetSMS je to »handle«). Shrani se šifrirano v Supabase in ga aplikacija ne prikaže več.</p>
      <div class="row-input"><input id="smsKey" type="password" autocomplete="off" placeholder="Prilepi ključ"><button class="btn" data-s="key">Shrani</button></div>
    </section>

    <section class="card">
      <h2>Testno sporočilo</h2>
      <div class="row-input"><input id="smsTestPhone" type="tel" inputmode="tel" placeholder="Tvoja številka, npr. 041 …"><button class="btn" data-s="test">Pošlji</button></div>
    </section>

    <section class="card">
      <div class="card-h"><h2>Dnevnik</h2><button class="btn small" data-s="refresh">Osveži</button></div>
      <p class="muted small">Zadnjih 40 · poslanih opomnikov: ${cnt('opomnik')}, zahval: ${cnt('zahvala')}</p>
      ${log.length ? html`<ul class="smslog">${log.map((l) => html`<li>
        <div><b>${KIND[l.kind]}</b> · ${l.phone}<small>${fmtDate(l.created_at)} ${hm(new Date(l.created_at))}</small></div>
        <span class="${ST[l.status][1]}">${ST[l.status][0]}</span>
        <p>${l.body}</p>${l.status === 'napaka' && l.response ? html`<p class="neg small">${l.response}</p>` : ''}</li>`)}</ul>`
      : html`<p class="muted">Še ni poslanih sporočil.</p>`}
    </section>
  `, { top: topbar('SMS', '#vec') }).s;

  const f = $('#smsForm');
  const upd = () => {
    for (const box of f.querySelectorAll('[data-prev]')) {
      const t = render(f[box.dataset.prev].value, f.review_link.value.trim(), f.sms_ascii.checked); const p = parts(t);
      box.innerHTML = html`<p>${t}</p><small class="${p.parts > 1 ? 'warn' : 'muted'}">${p.n} znakov · ${p.parts} SMS${p.parts > 1 ? ' – skrajšaj za ceneje' : ''}${p.gsm ? '' : ' · šumniki podvojijo ceno'}</small>`.s;
    }
    f.querySelector('[data-bsms]').hidden = f.sms_provider.value !== 'budgetsms';
  };
  f.addEventListener('input', upd); f.addEventListener('change', upd); upd();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const row = {
      sms_enabled: f.sms_enabled.checked, sms_ascii: f.sms_ascii.checked, sms_provider: f.sms_provider.value,
      sms_sender: f.sms_sender.value.trim().slice(0, 11) || 'MaxDetail', review_link: f.review_link.value.trim(),
      reminder_hours: Math.max(1, Math.round(num(f.reminder_hours.value)) || 24), thanks_minutes: Math.max(5, Math.round(num(f.thanks_minutes.value)) || 45),
      tpl_reminder: f.tpl_reminder.value.trim(), tpl_thanks: f.tpl_thanks.value.trim(),
      budgetsms_username: f.budgetsms_username.value.trim(), budgetsms_userid: f.budgetsms_userid.value.trim(), updated_at: new Date().toISOString(),
    };
    try { await db.update('app_settings', 1, row); toast('Nastavitve shranjene.'); smsView(ctx); } catch (err) { toast('Napaka: ' + err.message, 'err'); }
  });
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-s]'); if (!el || !ctx) return;
  e.preventDefault();
  try {
    if (el.dataset.s === 'key') {
      const k = $('#smsKey').value.trim(); if (!k) { toast('Prilepi ključ.', 'err'); return; }
      await db.rpc('sms_set_key', { p_key: k }); toast('Ključ shranjen.'); smsView(ctx);
    } else if (el.dataset.s === 'test') {
      const ph = $('#smsTestPhone').value.trim(); if (!ph) { toast('Vpiši številko.', 'err'); return; }
      await db.rpc('sms_test', { p_phone: ph, p_body: 'Test: SMS obvestila Max Avto Detailing delujejo.' });
      toast('Poslano v vrsto. Čez minuto tapni Osveži.'); setTimeout(() => smsView(ctx), 1500);
    } else if (el.dataset.s === 'refresh') {
      await db.rpc('sms_refresh'); smsView(ctx);
    }
  } catch (err) { console.error(err); toast('Napaka: ' + err.message, 'err'); }
});
