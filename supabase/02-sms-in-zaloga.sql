-- =============================================================
-- Max Avto Detailing – SMS obvestila in zaloga čistil
-- Poženi v Supabase → SQL Editor → New query → Run (po schema.sql).
-- Skripto lahko poženeš večkrat.
-- =============================================================

-- ---------- Razširitve: časovnik (pg_cron) in klici na splet (pg_net) ----------
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- ---------- Stranka lahko zavrne SMS ----------
alter table public.customers add column if not exists no_sms boolean not null default false;

-- ---------- Nastavitve (ena vrstica) ----------
create table if not exists public.app_settings (
  id int primary key default 1 check (id = 1),
  sms_enabled boolean not null default false,
  sms_provider text not null default 'smsto' check (sms_provider in ('smsto', 'budgetsms')),
  sms_sender text not null default 'MaxDetail',          -- ime pošiljatelja (do 11 znakov)
  sms_ascii boolean not null default true,               -- brez šumnikov = cenejši SMS
  budgetsms_username text default '',
  budgetsms_userid text default '',
  review_link text default '',
  reminder_hours int not null default 24,
  thanks_minutes int not null default 45,
  tpl_reminder text not null default 'Pozdravljeni {ime}, {datum} ob {ura} pridemo na {naslov}. Za spremembo poklicite 041 667 630. Max Avto Detailing',
  tpl_thanks text not null default 'Hvala {ime} za zaupanje! Bomo zelo veseli vase ocene: {povezava} Max Avto Detailing',
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;

-- ---------- Dnevnik poslanih SMS ----------
create table if not exists public.sms_log (
  id bigint generated always as identity primary key,
  job_id uuid references public.jobs(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  kind text not null check (kind in ('opomnik', 'zahvala', 'test')),
  phone text not null,
  body text not null,
  status text not null default 'v_vrsti' check (status in ('v_vrsti', 'poslano', 'napaka')),
  request_id bigint,
  response text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create unique index if not exists sms_log_job_kind on public.sms_log (job_id, kind) where job_id is not null;
create index if not exists sms_log_created on public.sms_log (created_at desc);

-- ---------- Zaloga čistil in opreme ----------
create table if not exists public.supplies (
  id uuid primary key default gen_random_uuid(),
  name text not null,                 -- kratko ime, npr. "Aktivna pena"
  product text default '',            -- polno ime izdelka
  ref text default '',                -- šifra pri dobavitelju
  category text not null default 'Čistila',
  kind text not null default 'liquid' check (kind in ('liquid', 'item')),
  size text default '',
  qty int not null default 1,
  price numeric(10,2) default 0,      -- cena za kos z DDV
  supplier text default '',
  level text not null default 'polno' check (level in ('polno', 'pol', 'malo', 'prazno')),
  notes text default '',
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by_name text default '',
  created_at timestamptz not null default now()
);
create unique index if not exists supplies_ref on public.supplies (ref) where ref <> '';

-- ---------- Varnost ----------
alter table public.app_settings enable row level security;
alter table public.sms_log      enable row level security;
alter table public.supplies     enable row level security;

do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('app_settings', 'sms_log', 'supplies')
  loop execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename); end loop;
end $$;

create policy settings_admin on public.app_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy smslog_read on public.sms_log for select to authenticated using (true);
create policy supplies_read   on public.supplies for select to authenticated using (true);
create policy supplies_insert on public.supplies for insert to authenticated with check (true);
create policy supplies_update on public.supplies for update to authenticated using (true);
create policy supplies_delete on public.supplies for delete to authenticated using (public.is_admin());

grant select, insert, update, delete on public.app_settings, public.supplies to authenticated;
grant select on public.sms_log to authenticated;

-- ---------- SMS: pomožne funkcije ----------
-- Telefonska v mednarodni obliki: "041 234 567" -> "+38641234567"
create or replace function public.sms_phone(p text) returns text
language sql immutable as $$
  select case
    when d is null or d = '' then null
    when p ~ '^\s*\+' then '+' || d
    when d like '00%' then '+' || substr(d, 3)
    when d like '0%' then '+386' || substr(d, 2)
    when d like '386%' then '+' || d
    else '+386' || d
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;

-- Sestavi besedilo iz predloge
create or replace function public.sms_render(tpl text, j public.jobs, c public.customers, s public.app_settings) returns text
language plpgsql stable as $$
declare
  local_ts timestamp := j.scheduled_at at time zone 'Europe/Ljubljana';
  today date := (now() at time zone 'Europe/Ljubljana')::date;
  ime text := case when c.type = 'podjetje' then c.name else split_part(trim(c.name), ' ', 1) end;
  datum text := case local_ts::date - today when 0 then 'danes' when 1 then 'jutri'
                 else to_char(local_ts, 'DD. MM.') end;
  out text;
begin
  out := replace(tpl, '{ime}', coalesce(ime, ''));
  out := replace(out, '{datum}', datum);
  out := replace(out, '{ura}', to_char(local_ts, 'HH24:MI'));
  out := replace(out, '{naslov}', coalesce(nullif(j.address, ''), c.address, ''));
  out := replace(out, '{povezava}', coalesce(s.review_link, ''));
  if s.sms_ascii then out := translate(out, 'čćšžđČĆŠŽĐ', 'ccszdCCSZD'); end if;
  return out;
end $$;

-- Pošlje eno vrstico iz sms_log prek izbranega ponudnika
create or replace function public.sms_send(p_id bigint) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  s public.app_settings;
  m public.sms_log;
  k text;
  rid bigint;
begin
  select * into s from public.app_settings where id = 1;
  select * into m from public.sms_log where id = p_id;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'sms_api_key' limit 1;
  if k is null or k = '' then
    update public.sms_log set status = 'napaka', response = 'Ni vpisanega API ključa' where id = p_id; return;
  end if;
  if s.sms_provider = 'budgetsms' then
    rid := net.http_get(
      url := 'https://api.budgetsms.net/sendsms/',
      params := jsonb_build_object('username', s.budgetsms_username, 'userid', s.budgetsms_userid, 'handle', k,
                                   'msg', m.body, 'from', s.sms_sender, 'to', ltrim(m.phone, '+'))
    );
  else
    rid := net.http_post(
      url := 'https://api.sms.to/sms/send',
      headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
      body := jsonb_build_object('message', m.body, 'to', m.phone, 'sender_id', s.sms_sender)
    );
  end if;
  update public.sms_log set request_id = rid, sent_at = now() where id = p_id;
end $$;

-- Glavna funkcija: kliče jo časovnik vsakih 5 minut
create or replace function public.sms_process() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  s public.app_settings;
  r record;
  new_id bigint;
  local_now time := (now() at time zone 'Europe/Ljubljana')::time;
begin
  -- 1) posodobi stanje že poslanih (odgovori ponudnika)
  update public.sms_log l set
    status = case when h.status_code between 200 and 299
                   and coalesce(h.content, '') not like 'ERR%'
                   and coalesce(h.content, '') not like '%"success":false%'
                  then 'poslano' else 'napaka' end,
    response = left(coalesce(h.content, h.error_msg, ''), 500)
  from net._http_response h
  where l.status = 'v_vrsti' and l.request_id = h.id;
  -- brez odgovora po 30 min = napaka
  update public.sms_log set status = 'napaka', response = coalesce(response, 'Ni odgovora ponudnika')
  where status = 'v_vrsti' and sent_at < now() - interval '30 minutes';

  select * into s from public.app_settings where id = 1;
  if not s.sms_enabled then return; end if;
  -- ponoči ne pošiljamo (21:00–08:00)
  if local_now < time '08:00' or local_now >= time '21:00' then return; end if;

  -- 2) opomniki: termin v naslednjih X urah (vsaj 2 uri vnaprej)
  for r in
    select j, c from public.jobs j join public.customers c on c.id = j.customer_id
    where j.status = 'planned'
      and j.scheduled_at <= now() + make_interval(hours => s.reminder_hours)
      and j.scheduled_at > now() + interval '2 hours'
      and not c.no_sms and public.sms_phone(c.phone) is not null
      and not exists (select 1 from public.sms_log l where l.job_id = j.id and l.kind = 'opomnik')
  loop
    insert into public.sms_log (job_id, customer_id, kind, phone, body)
    values ((r.j).id, (r.c).id, 'opomnik', public.sms_phone((r.c).phone), public.sms_render(s.tpl_reminder, r.j, r.c, s))
    on conflict do nothing returning id into new_id;
    if new_id is not null then perform public.sms_send(new_id); end if;
  end loop;

  -- 3) zahvale: X minut po zaključku (največ 2 dni nazaj), samo če je povezava za oceno vpisana
  if coalesce(s.review_link, '') <> '' then
    for r in
      select j, c from public.jobs j join public.customers c on c.id = j.customer_id
      where j.status = 'done' and j.finished_at is not null
        and j.finished_at <= now() - make_interval(mins => s.thanks_minutes)
        and j.finished_at > now() - interval '2 days'
        and not c.no_sms and public.sms_phone(c.phone) is not null
        and not exists (select 1 from public.sms_log l where l.job_id = j.id and l.kind = 'zahvala')
    loop
      insert into public.sms_log (job_id, customer_id, kind, phone, body)
      values ((r.j).id, (r.c).id, 'zahvala', public.sms_phone((r.c).phone), public.sms_render(s.tpl_thanks, r.j, r.c, s))
      on conflict do nothing returning id into new_id;
      if new_id is not null then perform public.sms_send(new_id); end if;
    end loop;
  end if;
end $$;

-- ---------- Funkcije za aplikacijo (samo lastnica) ----------
create or replace function public.sms_set_key(p_key text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare sid uuid;
begin
  if not public.is_admin() then raise exception 'Samo lastnica'; end if;
  select id into sid from vault.secrets where name = 'sms_api_key';
  if sid is null then perform vault.create_secret(p_key, 'sms_api_key', 'SMS ponudnik');
  else perform vault.update_secret(sid, p_key); end if;
end $$;

create or replace function public.sms_has_key() returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then return false; end if;
  return exists (select 1 from vault.decrypted_secrets where name = 'sms_api_key' and coalesce(decrypted_secret, '') <> '');
end $$;

create or replace function public.sms_test(p_phone text, p_body text) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare new_id bigint; s public.app_settings;
begin
  if not public.is_admin() then raise exception 'Samo lastnica'; end if;
  select * into s from public.app_settings where id = 1;
  insert into public.sms_log (kind, phone, body)
  values ('test', public.sms_phone(p_phone), case when s.sms_ascii then translate(p_body, 'čćšžđČĆŠŽĐ', 'ccszdCCSZD') else p_body end)
  returning id into new_id;
  perform public.sms_send(new_id);
  return new_id;
end $$;

-- Ročno osveži stanje (gumb v aplikaciji)
create or replace function public.sms_refresh() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'Samo lastnica'; end if;
  perform public.sms_process();
end $$;

revoke all on function public.sms_send(bigint), public.sms_process() from public, anon, authenticated;
grant execute on function public.sms_set_key(text), public.sms_has_key(), public.sms_test(text, text), public.sms_refresh() to authenticated;

-- ---------- Časovnik: vsakih 5 minut ----------
select cron.schedule('max-sms', '*/5 * * * *', 'select public.sms_process()');

-- ---------- Začetna zaloga (naročilo Operi Avto #IN079901, 15. 9. 2026; cene z DDV) ----------
insert into public.supplies (name, product, ref, category, kind, size, qty, price, supplier)
select * from (values
  ('Aktivna pena', 'ADBL Yeti Cherry Ice Cream Foam', 'ADB000110', 'Čistila', 'liquid', '1 L', 2, 13.97, 'Operi Avto'),
  ('Šampon Wash & Clay', 'ADBL Wash & Clay Shampoo 3v1', 'ADB000552', 'Čistila', 'liquid', '5 L', 1, 34.97, 'Operi Avto'),
  ('Univerzalno čistilo APC', 'ADBL APC Typhoon', 'ADB000539', 'Čistila', 'liquid', '1 L', 1, 10.97, 'Operi Avto'),
  ('Čistilo platišč (gel)', 'ADBL Vampire Elixir', 'ADB000573', 'Čistila', 'liquid', '1 L', 2, 16.97, 'Operi Avto'),
  ('Čistilo pnevmatik in gume', 'ADBL Tire and Rubber Cleaner', 'ADB000027', 'Čistila', 'liquid', '1 L', 2, 14.97, 'Operi Avto'),
  ('Odstranjevalec katrana', 'ADBL Tar Remover Thixotropic', 'ADB000535', 'Čistila', 'liquid', '500 ml', 1, 11.97, 'Operi Avto'),
  ('Čistilo za notranjost', 'ADBL Interior Cleaner', 'ADB000171', 'Čistila', 'liquid', '1 L', 2, 10.97, 'Operi Avto'),
  ('Čistilo za notranjost pH nevtralno', 'P&S Double Black Xpress Interior Cleaner', 'PS-G1301', 'Čistila', 'liquid', '3,8 L', 1, 46.97, 'Operi Avto'),
  ('Predpršilo za tekstil', 'ADBL PRE SPRAY Carpet Cleaner', 'ADB000473', 'Čistila', 'liquid', '1 L', 1, 13.97, 'Operi Avto'),
  ('Komplet za usnje', 'ADBL Leather Kit (6 izdelkov)', 'ADB000317', 'Čistila', 'liquid', 'komplet', 1, 39.97, 'Operi Avto'),
  ('Čistilo za stekla', 'ADBL Hybrid Glass Cleaner', 'ADB000353', 'Čistila', 'liquid', '500 ml', 2, 11.97, 'Operi Avto'),
  ('Keramični quick detailer', 'ADBL Ceramic QD', 'ADB000350', 'Zaščita in nega', 'liquid', '500 ml', 1, 14.97, 'Operi Avto'),
  ('Premaz za pnevmatike', 'ADBL Black Water Tire Dressing', 'ADB000224', 'Zaščita in nega', 'liquid', '500 ml', 1, 10.97, 'Operi Avto'),
  ('Mikro krpe Pinky (10 kosov)', 'ADBL Pinky Microfiber Towel Set 10/1', 'ADB000373', 'Krpe, gobe in rokavice', 'item', '10 kosov', 1, 20.97, 'Operi Avto'),
  ('Mikro krpe Neon (10 kosov)', 'ADBL Neon Microfiber Towel Set 10/1', 'ADB000374', 'Krpe, gobe in rokavice', 'item', '10 kosov', 2, 14.97, 'Operi Avto'),
  ('Krpa za sušenje Twisted', 'ADBL Twisted Mini Cloth 50x50', 'ADB000613', 'Krpe, gobe in rokavice', 'item', '50×50 cm', 1, 13.97, 'Operi Avto'),
  ('Velika krpa za sušenje', 'Auto Finesse Silk Drying Towel 90x60', 'SDT3', 'Krpe, gobe in rokavice', 'item', '90×60 cm', 2, 24.97, 'Operi Avto'),
  ('PolyShave krpa (dekontaminacija)', 'CarPro PolyShave Microfibre', 'CP-20PSMF', 'Krpe, gobe in rokavice', 'item', '', 1, 20.28, 'Operi Avto'),
  ('Rokavica za pranje', 'K2 Wash Mitt Pro', 'M440', 'Krpe, gobe in rokavice', 'item', '', 1, 11.97, 'Operi Avto'),
  ('Goba za pranje Hygan', 'Hygan Ultimate Linear Sponge', 'CD190PH', 'Krpe, gobe in rokavice', 'item', '', 1, 5.97, 'Operi Avto'),
  ('Goba za pranje K2', 'K2 Goba za pranje vozil', 'M460', 'Krpe, gobe in rokavice', 'item', '', 2, 2.79, 'Operi Avto'),
  ('Blazinica Scrub Bar', 'ADBL Scrub Bar', 'ADB000614', 'Krpe, gobe in rokavice', 'item', '', 1, 6.97, 'Operi Avto'),
  ('Nitrilne rokavice M', 'Reflexx Black Grip Glove M', 'N85B-M', 'Krpe, gobe in rokavice', 'item', 'škatla', 1, 10.97, 'Operi Avto'),
  ('Razpršilka 1 L', 'K2 Mixer 1L', 'D7001', 'Krtače in pribor', 'item', '1 L', 8, 2.96, 'Operi Avto'),
  ('Menzura za doziranje', 'Maxshine Measuring Cup 100ml', '710101', 'Krtače in pribor', 'item', '100 ml', 2, 2.96, 'Operi Avto'),
  ('Aplikator za pnevmatike', 'Amio Tire Applicator 2-pack', '04019', 'Krtače in pribor', 'item', '2 kosa', 2, 5.97, 'Operi Avto'),
  ('Krtača za živalsko dlako', 'Carmotion Pet Hair Remover', '58413', 'Krtače in pribor', 'item', '', 1, 4.97, 'Operi Avto'),
  ('Krtačka za skrita mesta', 'ADBL Little Rascal Black Brush', 'ADB000226', 'Krtače in pribor', 'item', '', 2, 2.95, 'Operi Avto'),
  ('Krtača za tekstil', 'ADBL Textile Brush', 'ADB000316', 'Krtače in pribor', 'item', '', 2, 7.97, 'Operi Avto'),
  ('Mehak čopič', 'K2 Pino Ultra Soft Brush', 'M317', 'Krtače in pribor', 'item', '', 2, 4.97, 'Operi Avto'),
  ('Krtača za platišča', 'Martincox Pro 2in1 Flexi Wheel Brush', 'MOGG136', 'Krtače in pribor', 'item', '', 1, 10.97, 'Operi Avto'),
  ('Komplet detailing čopičev', 'SGCB Detail Brush Kit 5/1', 'SGGD046', 'Krtače in pribor', 'item', '5 kosov', 2, 13.27, 'Operi Avto')
) v(name, product, ref, category, kind, size, qty, price, supplier)
where not exists (select 1 from public.supplies s where s.ref = v.ref);
