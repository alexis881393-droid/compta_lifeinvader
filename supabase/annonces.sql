-- Etape 10 : page d'accueil de la tablette (annonces des nouveautes avec bouton)
-- A lancer APRES categories.sql. Supabase > SQL Editor > Run. Peut etre relance sans risque.

create table if not exists public.announcements (
  id bigint generated always as identity primary key,
  title text not null,
  body text not null default '',
  image_url text,
  button_label text not null default '',
  button_kind text not null default 'none' check (button_kind in ('none', 'magazine', 'link', 'tab')),
  button_target text,
  pinned boolean not null default false,
  active boolean not null default true,
  author_id bigint references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;

-- Gestion interne
create or replace function public.announcement_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  return coalesce((select json_agg(x order by x.pinned desc, x.created_at desc) from (
    select n.*, coalesce(nullif(m.full_name, ''), m.username) as author
    from announcements n left join members m on m.id = n.author_id) x), '[]'::json);
end $$;

create or replace function public.announcement_save(p_token uuid, p_id bigint, p_title text, p_body text, p_image text,
  p_label text, p_kind text, p_target text, p_pinned boolean, p_active boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'titre_requis'; end if;
  if p_id is null then
    insert into announcements (title, body, image_url, button_label, button_kind, button_target, pinned, active, author_id)
    values (trim(p_title), coalesce(p_body, ''), p_image, coalesce(trim(p_label), ''), coalesce(p_kind, 'none'), p_target,
            coalesce(p_pinned, false), coalesce(p_active, true), a.id)
    returning id into rid;
  else
    update announcements set title = trim(p_title), body = coalesce(p_body, ''), image_url = p_image,
      button_label = coalesce(trim(p_label), ''), button_kind = coalesce(p_kind, 'none'), button_target = p_target,
      pinned = coalesce(p_pinned, false), active = coalesce(p_active, true), updated_at = now()
    where id = p_id returning id into rid;
  end if;
  return rid;
end $$;

create or replace function public.announcement_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  delete from announcements where id = p_id;
end $$;

-- Tablette : annonces actives (epinglees d'abord)
create or replace function public.pub_announcements(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  if u.suspended or u.sub_until is null or u.sub_until <= now() then raise exception 'abonnement_requis'; end if;
  return coalesce((select json_agg(x order by x.pinned desc, x.created_at desc) from (
    select id, title, body, image_url, button_label, button_kind, button_target, pinned, created_at
    from announcements where active) x), '[]'::json);
end $$;

grant execute on function public.announcement_list(uuid),
  public.announcement_save(uuid, bigint, text, text, text, text, text, text, boolean, boolean),
  public.announcement_delete(uuid, bigint), public.pub_announcements(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
