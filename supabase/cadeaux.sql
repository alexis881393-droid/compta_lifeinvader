-- Etape 14 : abonnements offerts (cadeaux). A lancer APRES bouquets.sql. Peut etre relance sans risque.
-- Un bouquet offert active l'acces comme un paiement, mais il est enregistre a 0 $ :
-- il ne compte dans aucun total de la compta.

alter table public.sub_payments add column if not exists gift boolean not null default false;

drop function if exists public.sub_activate_bouquet(uuid, bigint, text, int);

create or replace function public.sub_activate_bouquet(p_token uuid, p_user bigint, p_bouquet text, p_months int, p_gift boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; price numeric; new_until timestamptz;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if p_bouquet not in ('mag', 'tv', 'news', 'music', 'full') then raise exception 'bouquet_invalide'; end if;
  if p_months < 1 or p_months > 12 then raise exception 'duree_invalide'; end if;
  if not exists (select 1 from public_users where id = p_user) then raise exception 'introuvable'; end if;
  price := case when p_gift then 0 else coalesce((setting('bouquet_prices') ->> p_bouquet)::numeric, 0) end;
  insert into pub_subscriptions (user_id, bouquet, until) values (p_user, p_bouquet, now() + make_interval(days => 30 * p_months))
  on conflict (user_id, bouquet) do update
    set until = greatest(pub_subscriptions.until, now()) + make_interval(days => 30 * p_months)
  returning until into new_until;
  update public_users
     set suspended = false,
         wanted = array_remove(wanted, p_bouquet),
         sub_until = greatest(coalesce(sub_until, now()), new_until)
   where id = p_user;
  insert into sub_payments (user_id, member_id, weeks, months, bouquet, amount, gift)
  values (p_user, a.id, 0, p_months, p_bouquet, price * p_months, coalesce(p_gift, false));
end $$;

grant execute on function public.sub_activate_bouquet(uuid, bigint, text, int, boolean) to anon, authenticated;

-- Historique du client : les cadeaux sont signales
create or replace function public.pub_payments(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  return coalesce((select json_agg(json_build_object('id', p.id, 'weeks', p.weeks, 'months', p.months, 'bouquet', p.bouquet,
           'amount', p.amount, 'gift', p.gift, 'created_at', p.created_at,
           'by', coalesce(nullif(m.full_name, ''), m.username)) order by p.created_at desc)
    from sub_payments p left join members m on m.id = p.member_id where p.user_id = u.id), '[]'::json);
end $$;

notify pgrst, 'reload schema';
