-- Etape 12 : LTV+ (series de videos YouTube facon plateforme de streaming)
-- A lancer APRES univers.sql. Supabase > SQL Editor > Run. Peut etre relance sans risque.

create table if not exists public.ltv_series (
  id bigint generated always as identity primary key,
  title text not null,
  description text not null default '',
  category text not null check (category in ('sport', 'cinema', 'plus', 'kids')),
  cover_url text,
  episodes jsonb not null default '[]'::jsonb, -- [{ "title": "...", "youtube": "ID11caracteres" }]
  featured boolean not null default false,
  active boolean not null default true,
  position integer not null default 0,
  author_id bigint references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ltv_series enable row level security;
revoke all on public.ltv_series from anon, authenticated;

-- Gestion interne
create or replace function public.ltv_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  return coalesce((select json_agg(s order by s.featured desc, s.position, s.created_at desc) from ltv_series s), '[]'::json);
end $$;

create or replace function public.ltv_save(p_token uuid, p_id bigint, p_title text, p_description text, p_category text,
  p_cover text, p_episodes jsonb, p_featured boolean, p_active boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'titre_requis'; end if;
  if jsonb_typeof(coalesce(p_episodes, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_episodes, '[]'::jsonb)) = 0 then
    raise exception 'episode_requis';
  end if;
  if p_id is null then
    insert into ltv_series (title, description, category, cover_url, episodes, featured, active, author_id)
    values (trim(p_title), coalesce(p_description, ''), p_category, nullif(p_cover, ''), p_episodes,
            coalesce(p_featured, false), coalesce(p_active, true), a.id)
    returning id into rid;
  else
    update ltv_series set title = trim(p_title), description = coalesce(p_description, ''), category = p_category,
      cover_url = nullif(p_cover, ''), episodes = p_episodes, featured = coalesce(p_featured, false),
      active = coalesce(p_active, true), updated_at = now()
    where id = p_id returning id into rid;
  end if;
  -- une seule serie en vedette
  if coalesce(p_featured, false) then update ltv_series set featured = false where id <> rid and featured; end if;
  return rid;
end $$;

create or replace function public.ltv_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  delete from ltv_series where id = p_id;
end $$;

-- Tablette : series visibles
create or replace function public.pub_ltv(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  if u.suspended or u.sub_until is null or u.sub_until <= now() then raise exception 'abonnement_requis'; end if;
  return coalesce((select json_agg(x order by x.featured desc, x.position, x.created_at desc) from (
    select id, title, description, category, cover_url, episodes, featured, position, created_at
    from ltv_series where active) x), '[]'::json);
end $$;

grant execute on function public.ltv_list(uuid),
  public.ltv_save(uuid, bigint, text, text, text, text, jsonb, boolean, boolean),
  public.ltv_delete(uuid, bigint), public.pub_ltv(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
