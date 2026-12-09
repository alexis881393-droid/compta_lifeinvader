-- Etape 13 : abonnements par bouquets (Life Magazine, Life TV+, Life News, Life Music, Bouquet complet)
-- A lancer APRES ltv.sql. Supabase > SQL Editor > Run. Peut etre relance sans risque.
-- La tablette devient accessible a tous les comptes : sans bouquet, le contenu reste visible
-- mais verrouille (une pub d'abonnement s'ouvre a la place).

-- ---------- Reglages ----------
insert into public.app_settings (key, value) values
  ('bouquet_prices', '{"mag": 300, "tv": 500, "news": 200, "music": 200, "full": 800}'::jsonb),
  ('free_magazines', '3'::jsonb)
on conflict (key) do nothing;

-- ---------- Bouquets souscrits ----------
create table if not exists public.pub_subscriptions (
  user_id bigint not null references public.public_users(id) on delete cascade,
  bouquet text not null check (bouquet in ('mag', 'tv', 'news', 'music', 'full')),
  until timestamptz not null,
  primary key (user_id, bouquet)
);
alter table public.pub_subscriptions enable row level security;
revoke all on public.pub_subscriptions from anon, authenticated;

-- Bouquets demandes par le client (a l'inscription ou depuis son profil)
alter table public.public_users add column if not exists wanted text[] not null default '{}';

-- Paiements par bouquet et par mois
alter table public.sub_payments add column if not exists bouquet text;
alter table public.sub_payments add column if not exists months int;
alter table public.sub_payments alter column weeks drop not null;
alter table public.sub_payments alter column weeks set default 0;

-- Les abonnements en cours (ancien systeme a la semaine) deviennent un bouquet complet jusqu'a la meme date
insert into public.pub_subscriptions (user_id, bouquet, until)
select id, 'full', sub_until from public.public_users where sub_until > now()
on conflict (user_id, bouquet) do nothing;

-- ---------- Droits d'acces ----------
create or replace function public.pub_access(p_user bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select bouquet from pub_subscriptions where user_id = p_user and until > now())
  select jsonb_build_object(
    'mag', exists (select 1 from s where bouquet in ('mag', 'full')),
    'tv', exists (select 1 from s where bouquet in ('tv', 'full')),
    'news', exists (select 1 from s where bouquet in ('news', 'full')),
    'music', exists (select 1 from s where bouquet in ('music', 'full'))
  )
$$;

-- Magazines lisibles sans abonnement : les N premiers publies
create or replace function public.free_magazine_ids() returns bigint[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from (
    select id from publications where status = 'published' and kind = 'magazine'
    order by published_at asc, id asc
    limit greatest(0, coalesce((setting('free_magazines') #>> '{}')::int, 3))) x
$$;

revoke execute on function public.pub_access(bigint), public.free_magazine_ids() from public, anon, authenticated;

-- Compte connecte : la tablette est ouverte a tous les comptes non suspendus
create or replace function public.pub_json(u public.public_users) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', u.id, 'username', u.username, 'display_name', u.display_name, 'phone', u.phone, 'avatar_url', u.avatar_url,
    'sub_until', u.sub_until, 'suspended', u.suspended, 'created_at', u.created_at,
    'active', not u.suspended,
    'access', pub_access(u.id),
    'subs', coalesce((select json_agg(json_build_object('bouquet', bouquet, 'until', until) order by until desc)
                      from pub_subscriptions where user_id = u.id and until > now()), '[]'::json),
    'wanted', to_json(u.wanted),
    'prices', setting('bouquet_prices'), 'free_magazines', setting('free_magazines'),
    'price', setting('sub_week_price'), 'contact', setting('sub_contact')
  )
$$;

create or replace function public.pub_info() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('prices', setting('bouquet_prices'), 'free_magazines', setting('free_magazines'), 'contact', setting('sub_contact'))
$$;

-- Le client choisit les bouquets qu'il veut (la compta encaisse ensuite)
create or replace function public.pub_set_wanted(p_token uuid, p_wanted text[]) returns json
language plpgsql security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  update public_users
     set wanted = coalesce((select array_agg(distinct w) from unnest(p_wanted) w where w in ('mag', 'tv', 'news', 'music', 'full')), '{}')
   where id = u.id returning * into u;
  return pub_json(u);
end $$;

-- ---------- Contenus (verrouilles selon les bouquets) ----------
create or replace function public.pub_feed(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users; acc jsonb; free bigint[];
begin
  u := pub_actor(p_token);
  if u.suspended then raise exception 'suspendu'; end if;
  acc := pub_access(u.id);
  free := free_magazine_ids();
  return coalesce((select json_agg(x order by x.published_at desc) from (
    select p.id, p.kind, p.title, p.summary, p.cover_url, p.published_at, jsonb_array_length(p.pages) as page_count,
           (select coalesce(jsonb_agg(v), '[]'::jsonb) from (select v from jsonb_array_elements(p.pages) v limit 4) t) as preview,
           coalesce(array_length(regexp_split_to_array(nullif(trim(p.body), ''), '\s+'), 1), 0) as words,
           exists (select 1 from public_favorites f where f.user_id = u.id and f.publication_id = p.id) as fav,
           reaction_counts(p.id) as reactions,
           (select r.emoji from public_reactions r where r.user_id = u.id and r.publication_id = p.id) as my_reaction,
           p.universe,
           not ((acc ->> 'mag')::boolean or p.id = any(free)) as locked,
           p.id = any(free) and not (acc ->> 'mag')::boolean as free,
           coalesce(nullif(m.full_name, ''), m.username) as author
    from publications p
    left join members m on m.id = p.author_id
    where p.status = 'published') x), '[]'::json);
end $$;

create or replace function public.pub_read(p_token uuid, p_id bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users; r json;
begin
  u := pub_actor(p_token);
  if u.suspended then raise exception 'suspendu'; end if;
  if not (pub_access(u.id) ->> 'mag')::boolean and not (p_id = any(free_magazine_ids())) then raise exception 'bouquet_requis'; end if;
  select json_build_object('id', p.id, 'kind', p.kind, 'title', p.title, 'summary', p.summary, 'cover_url', p.cover_url,
    'body', p.body, 'pages', p.pages, 'published_at', p.published_at,
    'author', coalesce(nullif(m.full_name, ''), m.username)) into r
  from publications p left join members m on m.id = p.author_id
  where p.id = p_id and p.status = 'published';
  if r is null then raise exception 'introuvable'; end if;
  return r;
end $$;

create or replace function public.pub_react(p_token uuid, p_id bigint, p_emoji text) returns json
language plpgsql security definer set search_path = public as $$
declare u public.public_users; cur text;
begin
  u := pub_actor(p_token);
  if u.suspended then raise exception 'suspendu'; end if;
  if not exists (select 1 from publications where id = p_id and status = 'published') then raise exception 'introuvable'; end if;
  select emoji into cur from public_reactions where user_id = u.id and publication_id = p_id;
  if p_emoji is null or p_emoji = cur then
    delete from public_reactions where user_id = u.id and publication_id = p_id;
    cur := null;
  else
    insert into public_reactions (user_id, publication_id, emoji) values (u.id, p_id, p_emoji)
    on conflict (user_id, publication_id) do update set emoji = excluded.emoji, created_at = now();
    cur := p_emoji;
  end if;
  return json_build_object('reactions', reaction_counts(p_id), 'my_reaction', cur);
end $$;

create or replace function public.pub_sidebar(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  if u.suspended then raise exception 'suspendu'; end if;
  return json_build_object(
    'ads', coalesce((select json_agg(json_build_object('id', id, 'brand', brand, 'image_url', image_url,
              'caption', caption, 'stalkers', stalkers) order by position, id) from ads where active), '[]'::json),
    'influencers', coalesce((select json_agg(x) from (
              select id, name, handle, avatar_url, bio, followers, link from influencers
              where featured order by followers desc limit 12) x), '[]'::json)
  );
end $$;

create or replace function public.pub_announcements(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  if u.suspended then raise exception 'suspendu'; end if;
  return coalesce((select json_agg(x order by x.pinned desc, x.created_at desc) from (
    select id, title, body, image_url, button_label, button_kind, button_target, pinned, created_at
    from announcements where active) x), '[]'::json);
end $$;

-- LTV+ : catalogue visible par tous, lecture reservee au bouquet Life TV+
create or replace function public.pub_ltv(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users; tv boolean;
begin
  u := pub_actor(p_token);
  if u.suspended then raise exception 'suspendu'; end if;
  tv := (pub_access(u.id) ->> 'tv')::boolean;
  return coalesce((select json_agg(x order by x.featured desc, x.position, x.created_at desc) from (
    select id, title, description, category, cover_url, episodes, featured, position, created_at, not tv as locked
    from ltv_series where active) x), '[]'::json);
end $$;

create or replace function public.pub_payments(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  return coalesce((select json_agg(json_build_object('id', p.id, 'weeks', p.weeks, 'months', p.months, 'bouquet', p.bouquet,
           'amount', p.amount, 'created_at', p.created_at,
           'by', coalesce(nullif(m.full_name, ''), m.username)) order by p.created_at desc)
    from sub_payments p left join members m on m.id = p.member_id where p.user_id = u.id), '[]'::json);
end $$;

-- ---------- Compta : abonnes et encaissement par bouquet ----------
create or replace function public.sub_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  return json_build_object(
    'users', coalesce((select json_agg(json_build_object(
        'id', u.id, 'username', u.username, 'display_name', u.display_name, 'phone', u.phone,
        'sub_until', u.sub_until, 'suspended', u.suspended, 'created_at', u.created_at, 'wanted', to_json(u.wanted),
        'subs', coalesce((select json_agg(json_build_object('bouquet', s.bouquet, 'until', s.until)) from pub_subscriptions s
                          where s.user_id = u.id and s.until > now()), '[]'::json),
        'paid', (select coalesce(sum(amount), 0) from sub_payments p where p.user_id = u.id)
      ) order by u.created_at desc) from public_users u), '[]'::json),
    'week_revenue', (select coalesce(sum(amount), 0) from sub_payments where created_at >= date_trunc('week', now())),
    'total_revenue', (select coalesce(sum(amount), 0) from sub_payments),
    'prices', setting('bouquet_prices'),
    'price', setting('sub_week_price')
  );
end $$;

create or replace function public.sub_activate_bouquet(p_token uuid, p_user bigint, p_bouquet text, p_months int) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; price numeric; new_until timestamptz;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if p_bouquet not in ('mag', 'tv', 'news', 'music', 'full') then raise exception 'bouquet_invalide'; end if;
  if p_months < 1 or p_months > 12 then raise exception 'duree_invalide'; end if;
  if not exists (select 1 from public_users where id = p_user) then raise exception 'introuvable'; end if;
  price := coalesce((setting('bouquet_prices') ->> p_bouquet)::numeric, 0);
  insert into pub_subscriptions (user_id, bouquet, until) values (p_user, p_bouquet, now() + make_interval(days => 30 * p_months))
  on conflict (user_id, bouquet) do update
    set until = greatest(pub_subscriptions.until, now()) + make_interval(days => 30 * p_months)
  returning until into new_until;
  -- le bouquet paye sort de la liste des demandes ; sub_until garde la date la plus lointaine (stats)
  update public_users
     set suspended = false,
         wanted = array_remove(wanted, p_bouquet),
         sub_until = greatest(coalesce(sub_until, now()), new_until)
   where id = p_user;
  insert into sub_payments (user_id, member_id, weeks, months, bouquet, amount) values (p_user, a.id, 0, p_months, p_bouquet, price * p_months);
end $$;

create or replace function public.sub_cancel_bouquet(p_token uuid, p_user bigint, p_bouquet text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  delete from pub_subscriptions where user_id = p_user and bouquet = p_bouquet;
  update public_users set sub_until = (select max(until) from pub_subscriptions where user_id = p_user) where id = p_user;
end $$;

grant execute on function public.pub_set_wanted(uuid, text[]),
  public.sub_activate_bouquet(uuid, bigint, text, int), public.sub_cancel_bouquet(uuid, bigint, text)
  to anon, authenticated;

notify pgrst, 'reload schema';
