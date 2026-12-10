// Vzorčni podatki za demo način. Imena, cene in stranke so izmišljeni.
import { uid, addDays, ymd } from './util.js';

export function demoSeed() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const at = (dayOffset, h = 9, m = 0) => { const d = addDays(today, dayOffset); d.setHours(h, m, 0, 0); return d.toISOString(); };

  const profiles = [
    { id: 'u-admin', name: 'Lastnica', email: 'admin@demo', role: 'admin' },
    { id: 'u-max', name: 'Max', email: 'max@demo', role: 'worker' },
  ];

  const packages = [
    { id: 'p1', name: 'Interior', price: 60, duration_min: 120, description: 'Sesanje notranjosti in prtljažnika, čiščenje površin, rež in zračnikov, notranja stekla', active: true, sort: 1 },
    { id: 'p2', name: 'Basic', price: 100, duration_min: 180, description: 'Interior + globinsko čiščenje tepihov, aktivna pena zunaj, platišča, pnevmatike, hitra keramična zaščita, hidrofobna stekla', active: true, sort: 2 },
    { id: 'p3', name: 'Premium', price: 180, duration_min: 300, description: 'Basic + motorni prostor, dekontaminacija laka, težje dostopni deli', active: true, sort: 3 },
    // vzorčni dodatki (upsells) – izmišljene cene
    { id: 'a1', name: 'Odstranjevanje živalskih dlak', price: 20, duration_min: 30, description: '', active: true, sort: 10, is_addon: true },
    { id: 'a2', name: 'Ozonacija', price: 30, duration_min: 30, description: 'Odstranitev neprijetnih vonjav', active: true, sort: 11, is_addon: true },
    { id: 'a3', name: 'Poliranje žarometov', price: 35, duration_min: 40, description: '', active: true, sort: 12, is_addon: true },
    { id: 'a4', name: 'Keramična zaščita platišč', price: 40, duration_min: 45, description: '', active: true, sort: 13, is_addon: true },
  ];
  const UP = { a1: 20, a2: 30, a3: 35, a4: 40 };
  const upName = { a1: 'Odstranjevanje živalskih dlak', a2: 'Ozonacija', a3: 'Poliranje žarometov', a4: 'Keramična zaščita platišč' };

  const C = (id, o) => ({ id, created_at: at(-200), type: 'fizicna', company: '', tax_id: '', email: '', ...o });
  const customers = [
    C('c1', { name: 'Ana Kovač', phone: '041 234 567', email: 'ana.kovac@example.com', address: 'Pristaniška ulica 12, Koper', alerts: 'Pes v hiši – pozvoni in počakaj.', notes: 'Plača vedno z nakazilom.' }),
    C('c2', { name: 'Marko Novak', phone: '031 555 210', address: 'Ljubljanska cesta 7, Koper', alerts: 'Usnjeni sedeži – samo pH nevtralno čistilo.', notes: '' }),
    C('c3', { name: 'Avto Hiša Breznik d.o.o.', type: 'podjetje', company: 'Avto Hiša Breznik d.o.o.', tax_id: 'SI12345678', phone: '01 520 30 40', email: 'servis@example.com', address: 'Ankaranska cesta 5, Koper', alerts: '', notes: 'Pogodbena stranka – mesečni račun, 10 % popust.' }),
    C('c4', { name: 'Petra Zupan', phone: '040 818 333', address: 'Cankarjeva ulica 4, Izola', alerts: 'Ključ pri sosedu (hiša št. 14).', notes: 'Rada ima vonj "vanilija".' }),
    C('c5', { name: 'Luka Horvat', phone: '051 600 700', address: 'Šmarska cesta 21, Koper', alerts: '', notes: '' }),
    C('c6', { name: 'Maja Golob', phone: '068 123 456', address: 'Obala 30, Portorož', alerts: 'Otroški sedež – ne odstranjuj.', notes: '' }),
    C('c7', { name: 'Tomaž Kranjc', phone: '041 777 888', address: 'Dolinska cesta 3, Ankaran', alerts: '', notes: 'Športni avto, nizek – pazi na rampo.' }),
  ];

  const V = (id, customer_id, make, model, plate, color) => ({ id, customer_id, make, model, plate, color, year: '', notes: '', created_at: at(-200) });
  const vehicles = [
    V('v1', 'c1', 'Volkswagen', 'Golf 8', 'KP AB-123', 'bela'),
    V('v2', 'c2', 'BMW', 'X3', 'KP MN-552', 'črna'),
    V('v3', 'c3', 'Škoda', 'Octavia', 'KP HB-101', 'siva'),
    V('v4', 'c3', 'Škoda', 'Superb', 'KP HB-102', 'modra'),
    V('v5', 'c4', 'Renault', 'Clio', 'KP ZP-404', 'rdeča'),
    V('v6', 'c5', 'Toyota', 'RAV4', 'KP LH-900', 'zelena'),
    V('v7', 'c6', 'Dacia', 'Duster', 'KP MG-216', 'oranžna'),
    V('v8', 'c7', 'Porsche', 'Cayman', 'KP TK-911', 'rumena'),
    V('v9', 'c1', 'Fiat', '500', 'KP AK-500', 'mint'),
  ];

  const jobs = []; const photos = [];
  const addJob = (d, h, cust, veh, pkg, o = {}) => {
    const p = packages.find((x) => x.id === pkg); const c = customers.find((x) => x.id === cust);
    const scheduled_at = at(d, h, o.min || 0);
    const done = d < 0 || o.done;
    const id = uid();
    const job = {
      id, customer_id: cust, vehicle_id: veh, package_id: pkg, title: p.name,
      price: (o.price ?? p.price) + (o.ups || []).reduce((a, u) => a + UP[u], 0), scheduled_at, duration_min: p.duration_min, address: c.address,
      status: done ? 'done' : (o.status || 'planned'), notes: o.notes || '', work_notes: done ? (o.work || '') : '',
      started_at: done ? scheduled_at : null,
      finished_at: done ? new Date(new Date(scheduled_at).getTime() + (p.duration_min + (o.extra || 0)) * 60000).toISOString() : null,
      paid: done ? (o.paid ?? true) : false, payment_method: done ? (o.pay || 'gotovina') : null,
      upsells: (o.ups || []).map((u) => ({ id: u, name: upName[u], price: UP[u] })),
      created_by: o.by || 'u-admin', created_by_name: o.by === 'u-max' ? 'Max' : 'Lastnica', created_at: at(d - 5),
    };
    jobs.push(job);
    if (done && o.pics !== false) {
      photos.push({ id: uid(), job_id: id, customer_id: cust, kind: 'pred', path: `demo:${id}:pred`, thumb_path: `demo:${id}:pred`, caption: '', created_at: scheduled_at });
      photos.push({ id: uid(), job_id: id, customer_id: cust, kind: 'po', path: `demo:${id}:po`, thumb_path: `demo:${id}:po`, caption: '', created_at: job.finished_at });
    }
    return job;
  };

  // Zgodovina zadnjih ~5 mesecev
  const plan = [
    ['c1', 'v1', 'p2'], ['c2', 'v2', 'p3'], ['c3', 'v3', 'p1'], ['c3', 'v4', 'p1'], ['c4', 'v5', 'p1'],
    ['c5', 'v6', 'p2'], ['c6', 'v7', 'p1'], ['c7', 'v8', 'p3'], ['c1', 'v9', 'p1'], ['c2', 'v2', 'p2'],
  ];
  let k = 0;
  for (let d = -150; d < 0; d += 2) {
    const [c, v, p] = plan[k % plan.length];
    const disc = c === 'c3' ? 0.9 : 1;
    const base = packages.find((x) => x.id === p).price;
    addJob(d, 8 + (k % 3) * 3, c, v, p, {
      price: Math.round(base * disc), pay: c === 'c3' || c === 'c1' ? 'nakazilo' : (k % 4 ? 'gotovina' : 'kartica'),
      paid: !(d > -12 && k % 5 === 0), pics: k % 3 === 0, extra: (k % 4) * 10,
      work: k % 6 === 0 ? 'Madež na zadnjem sedežu ni šel povsem dol.' : '', by: k % 4 === 0 ? 'u-max' : 'u-admin',
      ups: k % 5 === 1 ? ['a2'] : k % 7 === 2 ? ['a1'] : k % 9 === 3 ? ['a3', 'a4'] : [],
    });
    k++;
  }
  // Ta teden in naprej
  addJob(0, 8, 'c4', 'v5', 'p1', { notes: 'Stranka želi, da je avto gotov do 11h.' });
  addJob(0, 11, 'c3', 'v3', 'p2', { price: 90 });
  const jMarko = addJob(0, 14, 'c2', 'v2', 'p3', { price: 160, notes: 'Dogovorjena cena 160 € (redna stranka).' });
  jMarko.linked_docs = ['d1'];
  addJob(1, 9, 'c6', 'v7', 'p2');
  addJob(1, 13, 'c5', 'v6', 'p1', { by: 'u-max' });
  addJob(2, 8, 'c7', 'v8', 'p3');
  addJob(3, 10, 'c1', 'v1', 'p1');
  addJob(4, 9, 'c3', 'v4', 'p2', { price: 90 });
  addJob(5, 9, 'c4', 'v5', 'p1');

  // Pogodba (slika) pri podjetju
  photos.push({ id: uid(), job_id: null, customer_id: 'c3', kind: 'pogodba', path: 'demo:pogodba-c3', thumb_path: 'demo:pogodba-c3', caption: 'Okvirna pogodba 2026', created_at: at(-120) });

  const expenses = []; const cats = [
    ['Material in čistila', 45, 140], ['Gorivo', 40, 90], ['Oprema', 0, 380], ['Prispevki', 0, 0], ['Telefon in internet', 25, 25], ['Zavarovanje', 0, 0],
  ];
  for (let m = 5; m >= 0; m--) {
    const base = new Date(today.getFullYear(), today.getMonth() - m, 1);
    for (const [cat, min, max] of cats) {
      let amount;
      if (cat === 'Prispevki') amount = 482.6;
      else if (cat === 'Zavarovanje') { if (m !== 3) continue; amount = 310; }
      else if (cat === 'Oprema') { if (m % 3) continue; amount = 120 + m * 40; }
      else amount = Math.round(min + ((m * 37 + cat.length * 13) % (max - min + 1)));
      const day = 1 + (cat.length % 9);
      const dt = new Date(base.getFullYear(), base.getMonth(), day);
      if (dt > today) continue;
      expenses.push({ id: uid(), date: ymd(dt), category: cat, amount, supplier: { 'Material in čistila': 'Koch-Chemie trgovina', 'Gorivo': 'Petrol', 'Oprema': 'Mirka', 'Prispevki': 'FURS', 'Telefon in internet': 'A1', 'Zavarovanje': 'Triglav' }[cat], description: '', receipt_path: null, receipt_thumb: null, created_at: dt.toISOString() });
    }
  }
  const incomes = [
    { id: uid(), date: ymd(addDays(today, -40)), amount: 60, description: 'Prodaja darilnega bona', customer_id: null, created_at: at(-40) },
  ];

  const D = (o) => ({ id: uid(), customer_id: null, notes: '', thumb_path: null, uploaded_by: 'u-admin', uploaded_by_name: 'Lastnica', created_at: at(-30), ...o });
  const documents = [
    D({ id: 'd1', title: 'Navodila – čiščenje usnjenih sedežev', category: 'Navodila', file_name: 'ciscenje-usnja.pdf', mime: 'application/pdf', size: 482000, path: 'demo:doc1', notes: 'Vrstni red sredstev in razredčitve.' }),
    D({ id: 'd2', title: 'Kontrolni seznam pred odhodom', category: 'Navodila', file_name: 'kontrolni-seznam.pdf', mime: 'application/pdf', size: 96000, path: 'demo:doc2', notes: 'Kaj mora biti v kombiju.' }),
    D({ title: 'Varnostni list – aktivna pena', category: 'Varnostni listi', file_name: 'VL-aktivna-pena.pdf', mime: 'application/pdf', size: 1250000, path: 'demo:doc3' }),
    D({ title: 'Prevzemni zapisnik vozila', category: 'Obrazci', file_name: 'prevzemni-zapisnik.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 41000, path: 'demo:doc4' }),
    D({ title: 'Okvirna pogodba 2026', category: 'Pogodba', customer_id: 'c3', file_name: 'okvirna-pogodba-2026.pdf', mime: 'application/pdf', size: 310000, path: 'demo:doc5', notes: '10 % popust, mesečni račun.' }),
    D({ title: 'Ponudba za flotno čiščenje', category: 'Ponudba', customer_id: 'c3', file_name: 'ponudba-flota.pdf', mime: 'application/pdf', size: 180000, path: 'demo:doc6' }),
    D({ title: 'Skica – kje so poškodbe usnja', category: 'Načrt / skica', customer_id: 'c2', job_id: jMarko.id, file_name: 'skica-sedezi.pdf', mime: 'application/pdf', size: 120000, path: 'demo:doc7', notes: 'Zadnja klop levo – razpoka, ne drgni.' }),
  ];

  return { profiles, packages, customers, vehicles, jobs, photos, expenses, incomes, documents };
}
