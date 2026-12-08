-- Etape 4 : tablette publique, publications, reglages, grades (a lancer APRES schema.sql et projects.sql)
-- Supabase > SQL Editor > Run. Peut etre relance sans risque.

-- ---------- Grades (acces par page) ----------
create table if not exists public.grades (
  id bigint generated always as identity primary key,
  name text not null,
  position int not null default 0,
  perms text[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.members add column if not exists grade_id bigint references public.grades(id) on delete set null;
grant select (grade_id) on public.members to anon, authenticated;

-- ---------- Reglages (tarifs, textes) ----------
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null
);
insert into public.app_settings (key, value) values
  ('sub_week_price', '5000'::jsonb),
  ('sub_contact', to_jsonb('Contacte un membre de Lifeinvader en ville pour régler ta semaine d''abonnement.'::text))
on conflict (key) do nothing;

-- ---------- Abonnes de la tablette publique ----------
create table if not exists public.public_users (
  id bigint generated always as identity primary key,
  username text not null,
  password_hash text not null,
  display_name text not null default '',
  phone text not null default '',
  sub_until timestamptz,
  suspended boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists public_users_username_key on public.public_users (lower(username));

create table if not exists public.public_sessions (
  token uuid primary key default gen_random_uuid(),
  user_id bigint not null references public.public_users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.sub_payments (
  id bigint generated always as identity primary key,
  user_id bigint references public.public_users(id) on delete set null,
  member_id bigint references public.members(id) on delete set null,
  weeks int not null,
  amount numeric(12,2) not null,
  created_at timestamptz not null default now()
);

-- ---------- Articles et magazines ----------
create table if not exists public.publications (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('article','magazine')),
  title text not null,
  summary text not null default '',
  cover_url text,
  body text not null default '',
  pages jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft','published')),
  author_id bigint references public.members(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.grades          enable row level security;
alter table public.app_settings    enable row level security;
alter table public.public_users    enable row level security;
alter table public.public_sessions enable row level security;
alter table public.sub_payments    enable row level security;
alter table public.publications    enable row level security;
revoke all on public.grades, public.app_settings, public.public_users, public.public_sessions,
  public.sub_payments, public.publications from anon, authenticated;

-- ---------- Aides internes ----------
create or replace function public.setting(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select value from app_settings where key = p_key
$$;

-- Sans grade : Accueil, Projets, Chat. Le patron a tout.
create or replace function public.has_perm(a public.members, p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select a.role = 'boss' or case
    when a.grade_id is null then p_key = any(array['accueil','projets','chat'])
    else exists (select 1 from grades g where g.id = a.grade_id and p_key = any(g.perms))
  end
$$;

create or replace function public.member_json(m public.members) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', m.id, 'username', m.username, 'full_name', m.full_name, 'role', m.role, 'active', m.active,
    'grade_id', m.grade_id,
    'grade', (select name from grades where id = m.grade_id),
    'perms', case
      when m.role = 'boss' then to_json(array['accueil','projets','tablette','chat','facturation','salaires','classement','comptabilite'])
      when m.grade_id is null then to_json(array['accueil','projets','chat'])
      else to_json(coalesce((select perms from grades where id = m.grade_id), '{}'::text[]))
    end
  )
$$;

create or replace function public.pub_json(u public.public_users) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', u.id, 'username', u.username, 'display_name', u.display_name, 'phone', u.phone,
    'sub_until', u.sub_until, 'suspended', u.suspended,
    'active', (not u.suspended and u.sub_until is not null and u.sub_until > now()),
    'price', setting('sub_week_price'), 'contact', setting('sub_contact')
  )
$$;

create or replace function public.pub_actor(p_token uuid) returns public.public_users
language plpgsql security definer set search_path = public as $$
declare u public.public_users;
begin
  select pu.* into u from public_sessions s join public_users pu on pu.id = s.user_id where s.token = p_token;
  if not found then raise exception 'session_invalide'; end if;
  return u;
end $$;

revoke execute on function public.setting(text), public.has_perm(public.members, text),
  public.pub_actor(uuid) from public, anon, authenticated;

-- ---------- API publique (tablette) ----------
create or replace function public.pub_info() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('price', setting('sub_week_price'), 'contact', setting('sub_contact'))
$$;

create or replace function public.pub_register(p_username text, p_password text, p_display text default '', p_phone text default '')
returns json language plpgsql security definer set search_path = public, extensions as $$
declare u public.public_users; t uuid;
begin
  if p_username !~ '^[A-Za-z0-9._-]{3,20}$' then raise exception 'pseudo_invalide'; end if;
  if length(coalesce(p_password, '')) < 4 then raise exception 'mdp_court'; end if;
  begin
    insert into public_users (username, password_hash, display_name, phone)
    values (trim(p_username), crypt(p_password, gen_salt('bf')), coalesce(trim(p_display), ''), coalesce(trim(p_phone), ''))
    returning * into u;
  exception when unique_violation then raise exception 'pseudo_pris';
  end;
  insert into public_sessions (user_id) values (u.id) returning token into t;
  return json_build_object('token', t, 'user', pub_json(u));
end $$;

create or replace function public.pub_login(p_username text, p_password text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare u public.public_users; t uuid;
begin
  select * into u from public_users
   where lower(username) = lower(trim(p_username)) and password_hash = crypt(p_password, password_hash);
  if not found then raise exception 'bad_credentials'; end if;
  insert into public_sessions (user_id) values (u.id) returning token into t;
  return json_build_object('token', t, 'user', pub_json(u));
end $$;

create or replace function public.pub_me(p_token uuid) returns json
language sql stable security definer set search_path = public as $$
  select pub_json(u) from public_sessions s join public_users u on u.id = s.user_id where s.token = p_token
$$;

create or replace function public.pub_logout(p_token uuid) returns void
language sql security definer set search_path = public as $$
  delete from public_sessions where token = p_token
$$;

create or replace function public.pub_feed(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  if u.suspended or u.sub_until is null or u.sub_until <= now() then raise exception 'abonnement_requis'; end if;
  return coalesce((select json_agg(x order by x.published_at desc) from (
    select p.id, p.kind, p.title, p.summary, p.cover_url, p.published_at, jsonb_array_length(p.pages) as page_count,
           coalesce(nullif(m.full_name, ''), m.username) as author
    from publications p left join members m on m.id = p.author_id
    where p.status = 'published') x), '[]'::json);
end $$;

create or replace function public.pub_read(p_token uuid, p_id bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users; r json;
begin
  u := pub_actor(p_token);
  if u.suspended or u.sub_until is null or u.sub_until <= now() then raise exception 'abonnement_requis'; end if;
  select json_build_object('id', p.id, 'kind', p.kind, 'title', p.title, 'summary', p.summary, 'cover_url', p.cover_url,
    'body', p.body, 'pages', p.pages, 'published_at', p.published_at,
    'author', coalesce(nullif(m.full_name, ''), m.username)) into r
  from publications p left join members m on m.id = p.author_id
  where p.id = p_id and p.status = 'published';
  if r is null then raise exception 'introuvable'; end if;
  return r;
end $$;

-- ---------- API interne : abonnes ----------
create or replace function public.sub_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  return json_build_object(
    'users', coalesce((select json_agg(json_build_object(
        'id', u.id, 'username', u.username, 'display_name', u.display_name, 'phone', u.phone,
        'sub_until', u.sub_until, 'suspended', u.suspended, 'created_at', u.created_at,
        'paid', (select coalesce(sum(amount), 0) from sub_payments p where p.user_id = u.id)
      ) order by u.created_at desc) from public_users u), '[]'::json),
    'week_revenue', (select coalesce(sum(amount), 0) from sub_payments where created_at >= date_trunc('week', now())),
    'total_revenue', (select coalesce(sum(amount), 0) from sub_payments),
    'price', setting('sub_week_price')
  );
end $$;

create or replace function public.sub_activate(p_token uuid, p_user bigint, p_weeks int) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; price numeric;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if p_weeks < 1 or p_weeks > 52 then raise exception 'duree_invalide'; end if;
  price := coalesce((setting('sub_week_price') #>> '{}')::numeric, 0);
  update public_users
     set sub_until = greatest(coalesce(sub_until, now()), now()) + make_interval(days => 7 * p_weeks),
         suspended = false
   where id = p_user;
  if not found then raise exception 'introuvable'; end if;
  insert into sub_payments (user_id, member_id, weeks, amount) values (p_user, a.id, p_weeks, price * p_weeks);
end $$;

create or replace function public.sub_set_suspended(p_token uuid, p_user bigint, p_suspended boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  update public_users set suspended = p_suspended where id = p_user;
end $$;

create or replace function public.sub_delete(p_token uuid, p_user bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  delete from public_users where id = p_user;
end $$;

-- ---------- API interne : publications ----------
create or replace function public.publication_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  return coalesce((select json_agg(x order by x.updated_at desc) from (
    select p.*, coalesce(nullif(m.full_name, ''), m.username) as author
    from publications p left join members m on m.id = p.author_id) x), '[]'::json);
end $$;

create or replace function public.publication_save(p_token uuid, p_id bigint, p_kind text, p_title text, p_summary text,
  p_cover text, p_body text, p_pages jsonb, p_status text) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'titre_requis'; end if;
  if p_id is null then
    insert into publications (kind, title, summary, cover_url, body, pages, status, author_id, published_at)
    values (p_kind, trim(p_title), coalesce(p_summary, ''), p_cover, coalesce(p_body, ''), coalesce(p_pages, '[]'::jsonb),
            p_status, a.id, case when p_status = 'published' then now() end)
    returning id into rid;
  else
    update publications set
      title = trim(p_title), summary = coalesce(p_summary, ''), cover_url = p_cover, body = coalesce(p_body, ''),
      pages = coalesce(p_pages, '[]'::jsonb), status = p_status, updated_at = now(),
      published_at = case when p_status = 'published' then coalesce(published_at, now()) else published_at end
    where id = p_id returning id into rid;
    if rid is null then raise exception 'introuvable'; end if;
  end if;
  return rid;
end $$;

create or replace function public.publication_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  delete from publications where id = p_id;
end $$;

-- ---------- API interne : reglages, grades, tableau de bord ----------
create or replace function public.settings_get(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  return coalesce((select json_object_agg(key, value) from app_settings), '{}'::json);
end $$;

create or replace function public.settings_set(p_token uuid, p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  insert into app_settings (key, value) values (p_key, p_value)
  on conflict (key) do update set value = excluded.value;
end $$;

create or replace function public.grade_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  return coalesce((select json_agg(g order by g.position, g.id) from grades g), '[]'::json);
end $$;

create or replace function public.grade_save(p_token uuid, p_id bigint, p_name text, p_perms text[], p_position int) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'nom_requis'; end if;
  if p_id is null then
    insert into grades (name, perms, position) values (trim(p_name), coalesce(p_perms, '{}'), coalesce(p_position, 0)) returning id into rid;
  else
    update grades set name = trim(p_name), perms = coalesce(p_perms, '{}'), position = coalesce(p_position, position)
    where id = p_id returning id into rid;
  end if;
  return rid;
end $$;

create or replace function public.grade_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  delete from grades where id = p_id;
end $$;

create or replace function public.member_set_grade(p_token uuid, p_member bigint, p_grade bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  update members set grade_id = p_grade where id = p_member;
end $$;

create or replace function public.dashboard_stats(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  return json_build_object(
    'subs_total', (select count(*) from public_users),
    'subs_active', (select count(*) from public_users where not suspended and sub_until > now()),
    'subs_pending', (select count(*) from public_users where sub_until is null and not suspended),
    'week_revenue', (select coalesce(sum(amount), 0) from sub_payments where created_at >= date_trunc('week', now())),
    'publications', (select count(*) from publications where status = 'published')
  );
end $$;

grant execute on function
  public.pub_info(), public.pub_register(text, text, text, text), public.pub_login(text, text),
  public.pub_me(uuid), public.pub_logout(uuid), public.pub_feed(uuid), public.pub_read(uuid, bigint),
  public.sub_list(uuid), public.sub_activate(uuid, bigint, int), public.sub_set_suspended(uuid, bigint, boolean),
  public.sub_delete(uuid, bigint),
  public.publication_list(uuid), public.publication_save(uuid, bigint, text, text, text, text, text, jsonb, text),
  public.publication_delete(uuid, bigint),
  public.settings_get(uuid), public.settings_set(uuid, text, jsonb),
  public.grade_list(uuid), public.grade_save(uuid, bigint, text, text[], int), public.grade_delete(uuid, bigint),
  public.member_set_grade(uuid, bigint, bigint), public.dashboard_stats(uuid)
to anon, authenticated;
