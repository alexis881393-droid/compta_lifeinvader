-- Etape 5 : kiosque public facon Lifeinvader (influenceurs en vedette + encarts pub)
-- A lancer APRES tablette.sql. Supabase > SQL Editor > Run. Peut etre relance sans risque.

-- Influenceurs : profil complet
alter table public.influencers add column if not exists handle text not null default '';
alter table public.influencers add column if not exists avatar_url text;
alter table public.influencers add column if not exists bio text not null default '';
alter table public.influencers add column if not exists featured boolean not null default true;
alter table public.influencers add column if not exists link text;
-- lecture libre (tableau de bord), ecriture uniquement via les fonctions ci-dessous
revoke insert, update, delete on public.influencers from anon, authenticated;

-- Encarts publicitaires
create table if not exists public.ads (
  id bigint generated always as identity primary key,
  brand text not null,
  image_url text,
  caption text not null default '',
  stalkers integer not null default 0,
  active boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.ads enable row level security;
revoke all on public.ads from anon, authenticated;

-- Colonnes laterales du kiosque (abonnes actifs uniquement)
create or replace function public.pub_sidebar(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  if u.suspended or u.sub_until is null or u.sub_until <= now() then raise exception 'abonnement_requis'; end if;
  return json_build_object(
    'ads', coalesce((select json_agg(json_build_object('id', id, 'brand', brand, 'image_url', image_url,
              'caption', caption, 'stalkers', stalkers) order by position, id) from ads where active), '[]'::json),
    'influencers', coalesce((select json_agg(x) from (
              select id, name, handle, avatar_url, bio, followers, link from influencers
              where featured order by followers desc limit 12) x), '[]'::json)
  );
end $$;

-- Gestion interne des pubs
create or replace function public.ad_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  return coalesce((select json_agg(x order by x.position, x.id) from ads x), '[]'::json);
end $$;

create or replace function public.ad_save(p_token uuid, p_id bigint, p_brand text, p_image text, p_caption text,
  p_stalkers int, p_active boolean, p_position int) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if coalesce(trim(p_brand), '') = '' then raise exception 'nom_requis'; end if;
  if p_id is null then
    insert into ads (brand, image_url, caption, stalkers, active, position)
    values (trim(p_brand), p_image, coalesce(p_caption, ''), coalesce(p_stalkers, 0), coalesce(p_active, true), coalesce(p_position, 0))
    returning id into rid;
  else
    update ads set brand = trim(p_brand), image_url = p_image, caption = coalesce(p_caption, ''),
      stalkers = coalesce(p_stalkers, 0), active = coalesce(p_active, true), position = coalesce(p_position, position)
    where id = p_id returning id into rid;
  end if;
  return rid;
end $$;

create or replace function public.ad_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  delete from ads where id = p_id;
end $$;

-- Gestion interne des influenceurs
create or replace function public.influencer_save(p_token uuid, p_id bigint, p_name text, p_handle text, p_avatar text,
  p_bio text, p_followers int, p_featured boolean, p_link text) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'nom_requis'; end if;
  if p_id is null then
    insert into influencers (name, handle, avatar_url, bio, followers, featured, link)
    values (trim(p_name), coalesce(trim(p_handle), ''), p_avatar, coalesce(p_bio, ''), coalesce(p_followers, 0), coalesce(p_featured, true), p_link)
    returning id into rid;
  else
    update influencers set name = trim(p_name), handle = coalesce(trim(p_handle), ''), avatar_url = p_avatar,
      bio = coalesce(p_bio, ''), followers = coalesce(p_followers, 0), featured = coalesce(p_featured, true), link = p_link
    where id = p_id returning id into rid;
  end if;
  return rid;
end $$;

create or replace function public.influencer_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  delete from influencers where id = p_id;
end $$;

grant execute on function
  public.pub_sidebar(uuid), public.ad_list(uuid),
  public.ad_save(uuid, bigint, text, text, text, int, boolean, int), public.ad_delete(uuid, bigint),
  public.influencer_save(uuid, bigint, text, text, text, text, int, boolean, text), public.influencer_delete(uuid, bigint)
to anon, authenticated;

-- Fil : ajoute un apercu des 4 premieres pages des magazines
create or replace function public.pub_feed(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  if u.suspended or u.sub_until is null or u.sub_until <= now() then raise exception 'abonnement_requis'; end if;
  return coalesce((select json_agg(x order by x.published_at desc) from (
    select p.id, p.kind, p.title, p.summary, p.cover_url, p.published_at, jsonb_array_length(p.pages) as page_count,
           (select coalesce(jsonb_agg(v), '[]'::jsonb) from (select v from jsonb_array_elements(p.pages) v limit 4) t) as preview,
           coalesce(nullif(m.full_name, ''), m.username) as author
    from publications p left join members m on m.id = p.author_id
    where p.status = 'published') x), '[]'::json);
end $$;
