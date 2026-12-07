-- Life Invader MDT : schema complet avec comptes maison (pseudo + mot de passe)
-- A coller dans Supabase > SQL Editor > Run. Peut etre relance sans risque.

create extension if not exists pgcrypto with schema extensions;

-- Nettoyage de l'ancien systeme (Supabase Auth)
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
drop policy if exists "influencers: lecture equipe" on public.influencers;
drop policy if exists "influencers: patron ecrit" on public.influencers;
drop policy if exists "subscribers: lecture equipe" on public.subscribers;
drop policy if exists "subscribers: equipe ecrit" on public.subscribers;
drop table if exists public.profiles cascade;
drop function if exists public.is_active();
drop function if exists public.is_boss();

-- Tables
create table if not exists public.members (
  id bigint generated always as identity primary key,
  username text not null,
  password_hash text not null,
  full_name text not null default '',
  role text not null default 'employee' check (role in ('boss','employee')),
  active boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists members_username_key on public.members (lower(username));

create table if not exists public.member_sessions (
  token uuid primary key default gen_random_uuid(),
  member_id bigint not null references public.members(id) on delete cascade,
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

-- Securite
alter table public.members         enable row level security;
alter table public.member_sessions enable row level security;
alter table public.influencers     enable row level security;
alter table public.subscribers     enable row level security;

drop policy if exists "members: lecture" on public.members;
create policy "members: lecture" on public.members for select to anon, authenticated using (true);
drop policy if exists "influencers: tout" on public.influencers;
create policy "influencers: tout" on public.influencers for all to anon, authenticated using (true) with check (true);
drop policy if exists "subscribers: tout" on public.subscribers;
create policy "subscribers: tout" on public.subscribers for all to anon, authenticated using (true) with check (true);

grant usage on schema public to anon, authenticated;
revoke all on public.members from anon, authenticated;
revoke all on public.member_sessions from anon, authenticated;
-- le hash du mot de passe n'est jamais lisible depuis le site
grant select (id, username, full_name, role, active, created_at) on public.members to anon, authenticated;
grant select, insert, update, delete on public.influencers, public.subscribers to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- Fonctions (seul moyen de creer un compte, se connecter, ou gerer l'equipe)
create or replace function public.member_json(m public.members) returns json
language sql immutable as $$
  select json_build_object('id', m.id, 'username', m.username, 'full_name', m.full_name, 'role', m.role, 'active', m.active)
$$;

create or replace function public.app_register(p_username text, p_password text, p_full_name text default '')
returns json language plpgsql security definer set search_path = public, extensions as $$
declare first_user boolean; m public.members; t uuid;
begin
  if p_username !~ '^[A-Za-z0-9._-]{3,20}$' then raise exception 'pseudo_invalide'; end if;
  if length(coalesce(p_password, '')) < 4 then raise exception 'mdp_court'; end if;
  select not exists (select 1 from members) into first_user;
  begin
    insert into members (username, password_hash, full_name, role, active)
    values (trim(p_username), crypt(p_password, gen_salt('bf')), coalesce(trim(p_full_name), ''),
            case when first_user then 'boss' else 'employee' end, first_user)
    returning * into m;
  exception when unique_violation then raise exception 'pseudo_pris';
  end;
  insert into member_sessions (member_id) values (m.id) returning token into t;
  return json_build_object('token', t, 'member', member_json(m));
end $$;

create or replace function public.app_login(p_username text, p_password text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare m public.members; t uuid;
begin
  select * into m from members
   where lower(username) = lower(trim(p_username)) and password_hash = crypt(p_password, password_hash);
  if not found then raise exception 'bad_credentials'; end if;
  insert into member_sessions (member_id) values (m.id) returning token into t;
  return json_build_object('token', t, 'member', member_json(m));
end $$;

create or replace function public.app_me(p_token uuid)
returns json language sql security definer set search_path = public as $$
  select member_json(m) from member_sessions s join members m on m.id = s.member_id where s.token = p_token
$$;

create or replace function public.app_logout(p_token uuid)
returns void language sql security definer set search_path = public as $$
  delete from member_sessions where token = p_token
$$;

-- Reserve au patron : activer/desactiver un compte, changer son role
create or replace function public.team_set(p_token uuid, p_member bigint, p_active boolean, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare actor public.members;
begin
  select m.* into actor from member_sessions s join members m on m.id = s.member_id where s.token = p_token;
  if not found or actor.role <> 'boss' or not actor.active then raise exception 'interdit'; end if;
  if actor.id = p_member then raise exception 'interdit'; end if;
  update members set active = p_active, role = p_role where id = p_member;
end $$;

grant execute on function public.app_register(text, text, text), public.app_login(text, text),
  public.app_me(uuid), public.app_logout(uuid), public.team_set(uuid, bigint, boolean, text) to anon, authenticated;
