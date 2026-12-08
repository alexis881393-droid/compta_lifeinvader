-- Etape 11 : univers fixes des magazines (Li People, Li Auto, Li Tech, Li Style, Li Gaming)
-- Remplace les categories perso. A lancer APRES categories.sql. Supabase > SQL Editor > Run. Peut etre relance sans risque.

alter table public.publications add column if not exists universe text;
alter table public.publications drop constraint if exists publications_universe_check;
alter table public.publications add constraint publications_universe_check
  check (universe is null or universe in ('people', 'auto', 'tech', 'style', 'gaming'));

create or replace function public.publication_set_universe(p_token uuid, p_id bigint, p_universe text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  update publications set universe = nullif(p_universe, '') where id = p_id;
end $$;

-- Fil de la tablette : ajoute l'univers de chaque magazine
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
           p.universe,
           coalesce(nullif(m.full_name, ''), m.username) as author
    from publications p
    left join members m on m.id = p.author_id
    where p.status = 'published') x), '[]'::json);
end $$;

grant execute on function public.publication_set_universe(uuid, bigint, text) to anon, authenticated;

notify pgrst, 'reload schema';
