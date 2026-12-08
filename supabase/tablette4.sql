-- Etape 7 : reactions emoji des abonnes sur les articles et magazines
-- A lancer APRES tablette3.sql. Supabase > SQL Editor > Run. Peut etre relance sans risque.

create table if not exists public.public_reactions (
  user_id bigint not null references public.public_users(id) on delete cascade,
  publication_id bigint not null references public.publications(id) on delete cascade,
  emoji text not null check (emoji in ('like', 'love', 'haha', 'wow', 'sad', 'angry', 'fire')),
  created_at timestamptz not null default now(),
  primary key (user_id, publication_id)
);
create index if not exists public_reactions_pub_idx on public.public_reactions (publication_id);
alter table public.public_reactions enable row level security;
revoke all on public.public_reactions from anon, authenticated;

-- Compteurs d'une publication : {"like": 3, "love": 1}
create or replace function public.reaction_counts(p_id bigint) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_object_agg(emoji, c), '{}'::json)
  from (select emoji, count(*) c from public_reactions where publication_id = p_id group by emoji) t
$$;
revoke execute on function public.reaction_counts(bigint) from public, anon, authenticated;

-- Fil : ajoute les reactions et la reaction de l'abonne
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
           coalesce(nullif(m.full_name, ''), m.username) as author
    from publications p left join members m on m.id = p.author_id
    where p.status = 'published') x), '[]'::json);
end $$;

-- Reagir : meme emoji = retirer, autre emoji = changer, null = retirer
create or replace function public.pub_react(p_token uuid, p_id bigint, p_emoji text) returns json
language plpgsql security definer set search_path = public as $$
declare u public.public_users; cur text;
begin
  u := pub_actor(p_token);
  if u.suspended or u.sub_until is null or u.sub_until <= now() then raise exception 'abonnement_requis'; end if;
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

grant execute on function public.pub_react(uuid, bigint, text) to anon, authenticated;
