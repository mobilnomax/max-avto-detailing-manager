-- =============================================================
-- Max Detailing – podatkovna baza za Supabase
-- Prilepi celotno vsebino v Supabase → SQL Editor → New query → Run.
-- Skripto lahko poženeš večkrat (ne podvaja stvari).
-- =============================================================

-- ---------- Profili (vloga: admin = lastnica, worker = teren) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  email text,
  role text not null default 'worker' check (role in ('admin','worker')),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Ob novem uporabniku ustvari profil. Prvi uporabnik postane admin.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    new.email,
    case when exists (select 1 from public.profiles where role = 'admin') then 'worker' else 'admin' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Šifranti in delo ----------
create table if not exists public.packages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price numeric(10,2) not null default 0,
  duration_min int,
  description text default '',
  active boolean not null default true,
  sort int default 0,
  created_at timestamptz not null default now()
);

alter table public.packages add column if not exists is_addon boolean not null default false;  -- true = dodatek (upsell)

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'fizicna',
  name text not null,
  company text default '',
  tax_id text default '',
  phone text default '',
  email text default '',
  address text default '',
  alerts text default '',   -- posebnosti (vidne na vsakem delu)
  notes text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  make text default '', model text default '', plate text default '',
  color text default '', year text default '', notes text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete restrict,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  package_id uuid references public.packages(id) on delete set null,
  title text not null default '',
  price numeric(10,2) not null default 0,
  scheduled_at timestamptz not null,
  duration_min int,
  address text default '',
  status text not null default 'planned' check (status in ('planned','in_progress','done','cancelled')),
  started_at timestamptz,
  finished_at timestamptz,
  paid boolean not null default false,
  paid_at timestamptz,
  payment_method text,
  notes text default '',
  work_notes text default '',
  created_by uuid default auth.uid(),
  created_by_name text default '',
  created_at timestamptz not null default now()
);
create index if not exists jobs_scheduled_idx on public.jobs (scheduled_at);
create index if not exists jobs_customer_idx on public.jobs (customer_id);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.jobs(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  kind text not null check (kind in ('pred','po','pogodba')),
  path text not null,
  thumb_path text,
  caption text default '',
  created_at timestamptz not null default now()
);
create index if not exists photos_job_idx on public.photos (job_id);
create index if not exists photos_customer_idx on public.photos (customer_id);

-- ---------- Dokumenti (navodila za teren in dokumenti strank) ----------
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,  -- prazno = splošni dokument
  job_id uuid references public.jobs(id) on delete cascade,             -- dokument za točno določeno delo
  title text not null,
  category text default '',
  notes text default '',
  path text not null,
  thumb_path text,
  file_name text default '',
  mime text default '',
  size bigint default 0,
  uploaded_by uuid default auth.uid(),
  uploaded_by_name text default '',
  created_at timestamptz not null default now()
);
create index if not exists documents_customer_idx on public.documents (customer_id);
alter table public.documents add column if not exists job_id uuid references public.jobs(id) on delete cascade;
create index if not exists documents_job_idx on public.documents (job_id);
-- dodatki (upsells), opravljeni pri delu: [{id, name, price}]
alter table public.jobs add column if not exists upsells jsonb not null default '[]';
-- splošni dokumenti (npr. navodila), pripeti k delu
alter table public.jobs add column if not exists linked_docs uuid[] not null default '{}';

-- ---------- Finance (samo admin) ----------
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  category text not null,
  amount numeric(10,2) not null,
  supplier text default '',
  description text default '',
  receipt_path text,
  receipt_thumb text,
  created_at timestamptz not null default now()
);
create table if not exists public.incomes (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  amount numeric(10,2) not null,
  description text default '',
  customer_id uuid references public.customers(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- Varnost (Row Level Security) ----------
alter table public.profiles  enable row level security;
alter table public.packages  enable row level security;
alter table public.customers enable row level security;
alter table public.vehicles  enable row level security;
alter table public.jobs      enable row level security;
alter table public.photos    enable row level security;
alter table public.expenses  enable row level security;
alter table public.incomes   enable row level security;
alter table public.documents enable row level security;

do $$
declare r record;
begin
  -- izbriši stare politike, da se skripta lahko požene večkrat
  for r in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('profiles','packages','customers','vehicles','jobs','photos','expenses','incomes','documents')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- profili: vsi prijavljeni berejo, vsak ureja svoje ime, admin vse
create policy profiles_read on public.profiles for select to authenticated using (true);
create policy profiles_self on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (public.is_admin() or (id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid())));

-- cenik: vsi berejo, ureja samo admin
create policy packages_read on public.packages for select to authenticated using (true);
create policy packages_admin on public.packages for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- stranke, vozila, dela, slike: vsi prijavljeni (ti in Max)
create policy customers_all on public.customers for all to authenticated using (true) with check (true);
create policy vehicles_all  on public.vehicles  for all to authenticated using (true) with check (true);
create policy jobs_all      on public.jobs      for all to authenticated using (true) with check (true);
create policy photos_all    on public.photos    for all to authenticated using (true) with check (true);

-- dokumenti: vsi berejo in nalagajo; urejata/brišeta tisti, ki je naložil, ali admin
create policy documents_read   on public.documents for select to authenticated using (true);
create policy documents_insert on public.documents for insert to authenticated with check (true);
create policy documents_update on public.documents for update to authenticated using (uploaded_by = auth.uid() or public.is_admin());
create policy documents_delete on public.documents for delete to authenticated using (uploaded_by = auth.uid() or public.is_admin());

-- finance: samo admin
create policy expenses_admin on public.expenses for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy incomes_admin  on public.incomes  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Dostop za aplikacijo (Data API) ----------
-- Novi Supabase projekti tabel ne odprejo samodejno, zato dostop dodelimo izrecno.
-- Kaj kdo vidi, še vedno določajo zgornja pravila (RLS).
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_admin() to authenticated;

-- ---------- Shramba slik ----------
insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;

drop policy if exists media_read on storage.objects;
drop policy if exists media_insert on storage.objects;
drop policy if exists media_delete on storage.objects;
-- mapa finance/ (računi stroškov) je samo za admina
create policy media_read on storage.objects for select to authenticated
  using (bucket_id = 'media' and ((storage.foldername(name))[1] <> 'finance' or public.is_admin()));
create policy media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and ((storage.foldername(name))[1] <> 'finance' or public.is_admin()));
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and ((storage.foldername(name))[1] <> 'finance' or public.is_admin()));

-- ---------- Začetni cenik (popravi v aplikaciji: Več → Cenik) ----------
insert into public.packages (name, price, duration_min, description, sort)
select * from (values
  ('Interior', 60, 120, 'Sesanje notranjosti in prtljažnika, čiščenje površin, rež in zračnikov, notranja stekla', 1),
  ('Basic', 100, 180, 'Interior + globinsko čiščenje tepihov, aktivna pena zunaj, platišča, pnevmatike, hitra keramična zaščita, hidrofobna stekla', 2),
  ('Premium', 180, 300, 'Basic + motorni prostor, dekontaminacija laka, težje dostopni deli', 3)
) v(name, price, duration_min, description, sort)
where not exists (select 1 from public.packages);
