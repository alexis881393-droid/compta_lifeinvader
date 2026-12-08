-- Etape 9 : categories de magazines (filtres sur la tablette)
-- A lancer APRES tablette4.sql. Supabase > SQL Editor > Run. Peut etre relance sans risque.

create table if not exists public.magazine_categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  color text not null default '#e3121a',
  position integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.magazine_categories enable row level security;
revoke all on public.magazine_categories from anon, authenticated;

alter table public.publications add column if not exists category_id bigint references public.magazine_categories(id) on delete set null;

-- Gestion interne
create or replace function public.category_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  return coalesce((select json_agg(x order by x.position, x.name) from (
    select c.*, (select count(*) from publications p where p.category_id = c.id) as count
    from magazine_categories c) x), '[]'::json);
end $$;

create or replace function public.category_save(p_token uuid, p_id bigint, p_name text, p_color text, p_position int) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'nom_requis'; end if;
  if exists (select 1 from magazine_categories where lower(name) = lower(trim(p_name)) and id is distinct from p_id) then
    raise exception 'categorie_existe';
  end if;
  if p_id is null then
    insert into magazine_categories (name, color, position)
    values (trim(p_name), coalesce(nullif(p_color, ''), '#e3121a'), coalesce(p_position, (select coalesce(max(position), 0) + 1 from magazine_categories)))
    returning id into rid;
  else
    update magazine_categories set name = trim(p_name), color = coalesce(nullif(p_color, ''), color), position = coalesce(p_position, position)
    where id = p_id returning id into rid;
  end if;
  return rid;
end $$;

create or replace function public.category_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  delete from magazine_categories where id = p_id;
end $$;

create or replace function public.publication_set_category(p_token uuid, p_id bigint, p_category bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  update publications set category_id = p_category where id = p_id;
end $$;

-- Fil de la tablette : ajoute la categorie de chaque magazine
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
           reaction_counts(p.id) as reactions,
           (select r.emoji from public_reactions r where r.user_id = u.id and r.publication_id = p.id) as my_reaction,
           c.id as category_id, c.name as category, c.color as category_color, c.position as category_pos,
           coalesce(nullif(m.full_name, ''), m.username) as author
    from publications p
    left join members m on m.id = p.author_id
    left join magazine_categories c on c.id = p.category_id
    where p.status = 'published') x), '[]'::json);
end $$;

grant execute on function public.category_list(uuid), public.category_save(uuid, bigint, text, text, int),
  public.category_delete(uuid, bigint), public.publication_set_category(uuid, bigint, bigint) to anon, authenticated;

notify pgrst, 'reload schema';
