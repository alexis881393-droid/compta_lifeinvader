-- Etape 6 : application tablette (profil abonne, favoris, historique de paiement)
-- A lancer APRES tablette2.sql. Supabase > SQL Editor > Run. Peut etre relance sans risque.

alter table public.public_users add column if not exists avatar_url text;

create table if not exists public.public_favorites (
  user_id bigint not null references public.public_users(id) on delete cascade,
  publication_id bigint not null references public.publications(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, publication_id)
);
alter table public.public_favorites enable row level security;
revoke all on public.public_favorites from anon, authenticated;

create or replace function public.pub_json(u public.public_users) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', u.id, 'username', u.username, 'display_name', u.display_name, 'phone', u.phone, 'avatar_url', u.avatar_url,
    'sub_until', u.sub_until, 'suspended', u.suspended, 'created_at', u.created_at,
    'active', (not u.suspended and u.sub_until is not null and u.sub_until > now()),
    'price', setting('sub_week_price'), 'contact', setting('sub_contact')
  )
$$;

-- Fil avec favoris et temps de lecture
create or replace function public.pub_feed(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  if u.suspended or u.sub_until is null or u.sub_until <= now() then raise exception 'abonnement_requis'; end if;
  return coalesce((select json_agg(x order by x.published_at desc) from (
    select p.id, p.kind, p.title, p.summary, p.cover_url, p.published_at, jsonb_array_length(p.pages) as page_count,
           (select coalesce(jsonb_agg(v), '[]'::jsonb) from (select v from jsonb_array_elements(p.pages) v limit 4) t) as preview,
           coalesce(array_length(regexp_split_to_array(nullif(trim(p.body), ''), '\s+'), 1), 0) as words,
           exists (select 1 from public_favorites f where f.user_id = u.id and f.publication_id = p.id) as fav,
           coalesce(nullif(m.full_name, ''), m.username) as author
    from publications p left join members m on m.id = p.author_id
    where p.status = 'published') x), '[]'::json);
end $$;

create or replace function public.pub_fav_toggle(p_token uuid, p_id bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  if exists (select 1 from public_favorites where user_id = u.id and publication_id = p_id) then
    delete from public_favorites where user_id = u.id and publication_id = p_id;
    return false;
  end if;
  insert into public_favorites (user_id, publication_id) values (u.id, p_id);
  return true;
end $$;

create or replace function public.pub_update_profile(p_token uuid, p_display text, p_phone text, p_avatar text) returns json
language plpgsql security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  update public_users set display_name = coalesce(trim(p_display), ''), phone = coalesce(trim(p_phone), ''), avatar_url = p_avatar
   where id = u.id returning * into u;
  return pub_json(u);
end $$;

create or replace function public.pub_change_password(p_token uuid, p_old text, p_new text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  if u.password_hash <> crypt(p_old, u.password_hash) then raise exception 'ancien_mdp_faux'; end if;
  if length(coalesce(p_new, '')) < 4 then raise exception 'mdp_court'; end if;
  update public_users set password_hash = crypt(p_new, gen_salt('bf')) where id = u.id;
  -- deconnecte les autres appareils
  delete from public_sessions where user_id = u.id and token <> p_token;
end $$;

create or replace function public.pub_payments(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  return coalesce((select json_agg(json_build_object('id', p.id, 'weeks', p.weeks, 'amount', p.amount, 'created_at', p.created_at,
           'by', coalesce(nullif(m.full_name, ''), m.username)) order by p.created_at desc)
    from sub_payments p left join members m on m.id = p.member_id where p.user_id = u.id), '[]'::json);
end $$;

grant execute on function public.pub_fav_toggle(uuid, bigint), public.pub_update_profile(uuid, text, text, text),
  public.pub_change_password(uuid, text, text), public.pub_payments(uuid) to anon, authenticated;
