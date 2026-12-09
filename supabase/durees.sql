-- Etape 15 : durees d'abonnement (1 semaine, 1 mois, 1 an) et abonnements offerts.
-- A lancer APRES bouquets.sql (cadeaux.sql n'est pas obligatoire, tout est repris ici). Peut etre relance sans risque.
-- Les prix des bouquets (Reglages) sont a la semaine :
--   1 semaine = 7 jours, prix x 1
--   1 mois    = 30 jours, prix x 4 semaines, -10 %
--   1 an      = 365 jours, prix x 52 semaines, -30 %
-- Un abonnement offert est enregistre a 0 $ : il ne compte dans aucun total de la compta.

alter table public.sub_payments add column if not exists gift boolean not null default false;
alter table public.sub_payments add column if not exists period text;

drop function if exists public.sub_activate_bouquet(uuid, bigint, text, int);
drop function if exists public.sub_activate_bouquet(uuid, bigint, text, int, boolean);

create or replace function public.sub_activate_bouquet(p_token uuid, p_user bigint, p_bouquet text, p_period text, p_gift boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; weekly numeric; days int; weeks int; off numeric; amount numeric; new_until timestamptz;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if p_bouquet not in ('mag', 'tv', 'news', 'music', 'full') then raise exception 'bouquet_invalide'; end if;
  case p_period
    when 'week' then days := 7; weeks := 1; off := 0;
    when 'month' then days := 30; weeks := 4; off := 0.10;
    when 'year' then days := 365; weeks := 52; off := 0.30;
    else raise exception 'duree_invalide';
  end case;
  if not exists (select 1 from public_users where id = p_user) then raise exception 'introuvable'; end if;
  weekly := coalesce((setting('bouquet_prices') ->> p_bouquet)::numeric, 0);
  amount := case when coalesce(p_gift, false) then 0 else round(weekly * weeks * (1 - off)) end;
  insert into pub_subscriptions (user_id, bouquet, until) values (p_user, p_bouquet, now() + make_interval(days => days))
  on conflict (user_id, bouquet) do update
    set until = greatest(pub_subscriptions.until, now()) + make_interval(days => days)
  returning until into new_until;
  update public_users
     set suspended = false,
         wanted = array_remove(wanted, p_bouquet),
         sub_until = greatest(coalesce(sub_until, now()), new_until)
   where id = p_user;
  insert into sub_payments (user_id, member_id, weeks, months, period, bouquet, amount, gift)
  values (p_user, a.id, weeks, null, p_period, p_bouquet, amount, coalesce(p_gift, false));
end $$;

grant execute on function public.sub_activate_bouquet(uuid, bigint, text, text, boolean) to anon, authenticated;

-- Historique du client : duree et cadeaux
create or replace function public.pub_payments(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.public_users;
begin
  u := pub_actor(p_token);
  return coalesce((select json_agg(json_build_object('id', p.id, 'weeks', p.weeks, 'months', p.months, 'period', p.period,
           'bouquet', p.bouquet, 'amount', p.amount, 'gift', p.gift, 'created_at', p.created_at,
           'by', coalesce(nullif(m.full_name, ''), m.username)) order by p.created_at desc)
    from sub_payments p left join members m on m.id = p.member_id where p.user_id = u.id), '[]'::json);
end $$;

notify pgrst, 'reload schema';
