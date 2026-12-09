-- Etape : preparer, programmer, depublier / republier (magazines, series LTV+, annonces)
-- Supabase > SQL Editor > Run (apres bouquets.sql). Peut etre relance sans risque.
-- Un magazine "publie" dont la date de publication est dans le futur reste invisible
-- sur la tablette publique jusqu'a cette date. Meme principe pour les series LTV+ (publish_at).

alter table public.ltv_series add column if not exists publish_at timestamptz;

-- ---------- Gestion interne ----------
-- Fixe la date de mise en ligne d'un magazine publie (null = maintenant)
create or replace function public.publication_schedule(p_token uuid, p_id bigint, p_at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  update publications set published_at = coalesce(p_at, now()), updated_at = now()
   where id = p_id and status = 'published';
  if not found then raise exception 'introuvable'; end if;
end $$;

-- Fixe la date de mise en ligne d'une serie LTV+ (null = des maintenant)
create or replace function public.ltv_schedule(p_token uuid, p_id bigint, p_at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  -- null = maintenant : une serie republiee remonte comme une nouveaute
  update ltv_series set publish_at = coalesce(p_at, now()), updated_at = now() where id = p_id;
  if not found then raise exception 'introuvable'; end if;
end $$;

grant execute on function public.publication_schedule(uuid, bigint, timestamptz), public.ltv_schedule(uuid, bigint, timestamptz) to anon, authenticated;

-- ---------- Tablette publique : seulement ce qui est en ligne ----------
create or replace function public.free_magazine_ids() returns bigint[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from (
    select id from publications where status = 'published' and kind = 'magazine' and published_at <= now()
    order by published_at asc, id asc
    limit greatest(0, coalesce((setting('free_magazines') #>> '{}')::int, 2))) x
$$;
revoke execute on function public.free_magazine_ids() from public, anon, authenticated;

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
    where p.status = 'published' and p.published_at <= now()) x), '[]'::json);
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
  where p.id = p_id and p.status = 'published' and p.published_at <= now();
  if r is null then raise exception 'introuvable'; end if;
  return r;
end $$;

create or replace function public.pub_react(p_token uuid, p_id bigint, p_emoji text) returns json
language plpgsql security definer set search_path = public as $$
declare u public.public_users; cur text;
begin
  u := pub_actor(p_token);
  if u.suspended then raise exception 'suspendu'; end if;
  if not exists (select 1 from publications where id = p_id and status = 'published' and published_at <= now()) then raise exception 'introuvable'; end if;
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

create or replace function public.pub_ltv(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users; tv boolean;
begin
  u := pub_actor(p_token);
  if u.suspended then raise exception 'suspendu'; end if;
  tv := (pub_access(u.id) ->> 'tv')::boolean;
  return coalesce((select json_agg(x order by x.featured desc, x.position, x.created_at desc) from (
    select id, title, description, category, cover_url, episodes, featured, position,
           coalesce(publish_at, created_at) as created_at, not tv as locked
    from ltv_series where active and (publish_at is null or publish_at <= now())) x), '[]'::json);
end $$;

-- ---------- Annonces : depublier / republier ----------
-- Depubliee = invisible sur la tablette, gardee cote entreprise.
-- Republiee = sa date repart a maintenant : elle remonte en haut comme une nouvelle annonce.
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
      pinned = coalesce(p_pinned, false),
      created_at = case when coalesce(p_active, true) and not active then now() else created_at end,
      active = coalesce(p_active, true), updated_at = now()
    where id = p_id returning id into rid;
    if rid is null then raise exception 'introuvable'; end if;
  end if;
  return rid;
end $$;

notify pgrst, 'reload schema';
