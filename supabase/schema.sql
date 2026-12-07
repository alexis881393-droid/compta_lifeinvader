-- Life Invader MDT : schema de base (etape 1)
-- A coller dans Supabase > SQL Editor > Run

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  username text,
  full_name text not null default '',
  role text not null default 'employee' check (role in ('boss','employee')),
  active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.influencers (
  id bigint generated always as identity primary key,
  name text not null,
  followers integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.subscribers (
  id bigint generated always as identity primary key,
  name text not null,
  active boolean not null default false,
  created_at timestamptz not null default now()
);

-- Fonctions d'aide (security definer = pas de boucle RLS)
create or replace function public.is_active() returns boolean
language sql security definer stable set search_path = public as $$
  select coalesce((select active from profiles where id = auth.uid()), false)
$$;

create or replace function public.is_boss() returns boolean
language sql security definer stable set search_path = public as $$
  select coalesce((select role = 'boss' and active from profiles where id = auth.uid()), false)
$$;

-- Le tout premier compte cree devient patron et est actif d'office
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists (select 1 from profiles) into first_user;
  insert into profiles (id, email, username, full_name, role, active)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when first_user then 'boss' else 'employee' end,
    first_user
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Securite (RLS)
alter table public.profiles    enable row level security;
alter table public.influencers enable row level security;
alter table public.subscribers enable row level security;

create policy "profiles: lire soi-meme ou tout si actif" on public.profiles
  for select using (id = auth.uid() or public.is_active());
create policy "profiles: patron modifie" on public.profiles
  for update using (public.is_boss());
create policy "profiles: patron supprime" on public.profiles
  for delete using (public.is_boss());

create policy "influencers: lecture equipe" on public.influencers
  for select using (public.is_active());
create policy "influencers: patron ecrit" on public.influencers
  for all using (public.is_boss()) with check (public.is_boss());

create policy "subscribers: lecture equipe" on public.subscribers
  for select using (public.is_active());
create policy "subscribers: equipe ecrit" on public.subscribers
  for all using (public.is_active()) with check (public.is_active());

-- Droits d'acces API (la securite reelle reste geree par les policies RLS)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.influencers, public.subscribers to authenticated;
grant usage, select on all sequences in schema public to authenticated;

create unique index if not exists profiles_username_key on public.profiles (lower(username));
