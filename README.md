# Max Detailing – aplikacija za s.p.

Mobilna spletna aplikacija za delo na terenu in vodenje s.p.:

- **Danes**: urnik za izbrani dan in tedenski trak, na katerem se vidi, koliko del je opravljenih.
- **Delo**: gumb *Začni / Zaključi delo* z merjenjem časa, slike pred in po, fotografija pogodbe, posebnosti stranke, klic in navigacija.
- **Stranke**: imenik z iskanjem po imenu, telefonu ali registrski. V profilu so vozila, vsa dela, cene preteklih paketov, pogodbe in slike.
- **Dokumenti pri delu**: k vsakemu delu lahko naložiš nov dokument ali pripneš navodila iz zavihka Dokumenti, da jih ima Max pri roki. V urniku sponka pokaže, koliko dokumentov ima delo.
- **Dokumenti**: navodila, varnostni listi, obrazci in podobno, kar rabiš na terenu. Datoteko izbereš ali dokument poslikaš, z iskanjem in kategorijami. Stranka ima v profilu še svoje dokumente, npr. PDF pogodbe in ponudbe.
- **Slike**: gumb *Slikaj* odpre kamero neposredno, z gumbom *Galerija* pa izbereš več slik naenkrat.
- **Zaključek dela**: Max izbere opravljeni paket, obkljuka dodatke (upsells) ali vpiše svojega s ceno, opiše opravljeno delo in izbere način plačila. Skupni znesek se izračuna sam, lahko pa ga popravi.
- **SMS obvestila**: opomnik stranki 24 ur pred terminom in zahvala s prošnjo za Google oceno 45 minut po zaključku dela. Pošilja Supabase sam (pg_cron vsakih 5 min, pg_net), ponoči (21–8 h) ne. Nastavitve: Več → SMS obvestila.
- **Zaloga čistil in opreme**: Max z enim tapom označi stanje (polno/pol/malo/prazno), Anja dobi seznam za nakup; »Kupljeno« lahko doda strošek.
- **Vreme**: napoved za Koper v tedenskem traku (MET Norway, CC BY 4.0) in opozorilo na dež.
- **Cenik**: fiksni paketi. Cena se pri delu vpiše sama, lahko pa jo vedno ročno spremeniš.
- **Finance** (samo lastnica): samodejni prihodki iz zaključenih del, analiza dodatkov (upsells), stroški s slikami računov, neplačana dela, analiza po mesecih, paketih, strankah in načinih plačila ter izvoz CSV.

Aplikacija nima koraka gradnje. To so navadne HTML, CSS in JS datoteke, ki jih GitHub Pages objavi neposredno.

## Demo način

Dokler sta polji v `js/config.js` prazni, aplikacija teče v demo načinu z vzorčnimi podatki, ki so shranjeni samo v brskalniku.

## Nastavitev (enkratno, približno 15 minut)

### 1. Supabase

1. Na [supabase.com](https://supabase.com) ustvari brezplačen račun in nov projekt (regija: *Central EU (Frankfurt)*).
2. Odpri **SQL Editor → New query**, prilepi celotno vsebino datoteke `supabase/schema.sql` in klikni **Run**.
3. V **Authentication → Sign In / Providers** izklopi *Allow new users to sign up*, da se ne more prijaviti nihče tuj.
4. V **Authentication → Users → Add user** najprej ustvari **sebe** (e-pošta, geslo, *Auto Confirm User*). Prvi uporabnik samodejno postane lastnica (admin).
5. Nato na enak način ustvari še **Maxa**. Ta dobi vlogo *teren*, zato financ ne vidi.
6. V **Project Settings → API** kopiraj *Project URL* in *anon public key* ter ju vpiši v `js/config.js`.

### 1b. SMS in zaloga

V SQL Editorju poženi še `supabase/02-sms-in-zaloga.sql`. Nato v aplikaciji (Več → SMS obvestila) izberi ponudnika, vpiši API ključ, povezavo do Google ocene in vklopi pošiljanje.

### 2. Objava na Netlify (repozitorij ostane zaseben)

1. Na [app.netlify.com](https://app.netlify.com) izberi **Add new project → Import an existing project → GitHub**.
2. Če repozitorija ni na seznamu, klikni **Configure the Netlify app on GitHub** in mu dovoli dostop do `max-avto-detailing-manager`.
3. Izberi repozitorij. Branch: `main`, Build command: prazno, Publish directory: `.` (to je že nastavljeno v `netlify.toml`). Klikni **Deploy**.
4. V **Project configuration → Change project name** nastavi lepši naslov, npr. `max-avto` → `https://max-avto.netlify.app`.

Vsaka nova sprememba na veji `main` se na Netlify objavi sama.

### 3. Na telefon

- **iPhone**: odpri povezavo v Safariju, tapni Deli in izberi *Dodaj na začetni zaslon*.
- **Android**: odpri povezavo v Chromu, tapni ⋮ in izberi *Namesti aplikacijo*.

## Varčevanje s prostorom v Supabase

- Slike se pred nalaganjem pomanjšajo na največ 1600 px (približno 200–350 KB) in dobijo še sličico (približno 20 KB). Seznami nalagajo samo sličice.
- Brezplačni paket ima 1 GB prostora za datoteke, kar zadošča za več tisoč slik.
- Brezplačen projekt se po 7 dneh brez uporabe zaustavi. Ker aplikacijo uporabljata vsak dan, se to ne bo zgodilo.

## Zamenjava vloge

Če želiš kateremu uporabniku spremeniti vlogo, v SQL Editorju poženi:

```sql
update public.profiles set role = 'admin' where email = 'ime@primer.si';
```

## Načrtovano

- Povezava z Minimaxom: izdaja računa iz zaključenega dela in pošiljanje na e-pošto stranke.

## Struktura

```
index.html            vstopna stran
css/app.css           videz
js/config.js          povezava s Supabase
js/app.js             urnik, delo, stranke, dokumenti, cenik
js/finance.js         finance in analiza (samo admin)
js/db.js              podatki (Supabase ali demo)
js/ui.js              obrazci, obvestila, pregledovalnik slik
js/util.js            pomožne funkcije, stiskanje slik
js/demo-data.js       vzorčni podatki za demo
supabase/schema.sql   tabele, pravice, shramba slik
sw.js, manifest.webmanifest, icons/   namestitev na telefon
```
