-- Corriger un abonnement encaisse par erreur (historique par abonne dans Tablette > Abonnes)
-- Supabase > SQL Editor > Run, apres compta.sql et facturation2.sql. Peut etre relance sans risque.
--  * offrir  : le montant passe a 0 (retire de la compta), l'abonnement est garde
--  * payer   : remet un abonnement offert en paye
--  * annuler : supprime l'encaissement et retire la duree correspondante
-- Motif obligatoire, trace conservee, impossible sur une semaine cloturee.

alter table public.sub_payments add column if not exists amount_before numeric(12,2);

create table if not exists public.sub_log (
  id bigint generated always as identity primary key,
  user_id bigint references public.public_users(id) on delete set null,
  payment_id bigint,                       -- sans cle etrangere : la ligne annulee est supprimee
  action text not null check (action in ('offrir', 'payer', 'annuler')),
  reason text not null,
  bouquet text,
  period text,
  amount_from numeric(12,2) not null,
  amount_to numeric(12,2) not null,
  member_id bigint references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists sub_log_user_idx on public.sub_log (user_id);
alter table public.sub_log enable row level security;
revoke all on public.sub_log from anon, authenticated;

-- Date de fin obtenue en rejouant les paiements d'un bouquet (p_except : paiement ignore)
create or replace function public.sub_replay(p_user bigint, p_bouquet text, p_except bigint) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare p record; v_until timestamptz;
begin
  for p in select * from sub_payments where user_id = p_user and bouquet = p_bouquet and id is distinct from p_except
           order by created_at, id loop
    v_until := greatest(coalesce(v_until, p.created_at), p.created_at) + make_interval(days => case p.period
      when 'week' then 7 when 'month' then 30 when 'year' then 365
      else coalesce(nullif(p.months, 0) * 30, p.weeks * 7, 0) end);
  end loop;
  return v_until;
end $$;

-- Nouvelle date de fin si on annule ce paiement (null = plus d'abonnement actif)
create or replace function public.sub_until_without(p_payment bigint) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare p public.sub_payments; v_cur timestamptz; v_all timestamptz; v_less timestamptz; v_new timestamptz;
begin
  select * into p from sub_payments where id = p_payment;
  select until into v_cur from pub_subscriptions where user_id = p.user_id and bouquet = p.bouquet;
  if v_cur is null then return null; end if;
  v_all := sub_replay(p.user_id, p.bouquet, null);
  v_less := sub_replay(p.user_id, p.bouquet, p.id);
  if v_less is null then return null; end if;
  v_new := v_cur - (v_all - v_less);
  return case when v_new > now() then v_new end;
end $$;

-- Montant a remettre quand un abonnement offert redevient paye (null = inconnu)
create or replace function public.sub_price_of(p_payment bigint) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare p public.sub_payments; d numeric;
begin
  select * into p from sub_payments where id = p_payment;
  if p.amount_before is not null then return p.amount_before; end if;
  if p.bouquet is null or p.period is null then return null; end if;
  d := coalesce((select discount from partners where id = p.partner_id), 0);
  return round(coalesce((setting('bouquet_prices') ->> p.bouquet)::numeric, 0)
    * case p.period when 'week' then 1 when 'month' then 4 * 0.9 else 52 * 0.7 end * (1 - d / 100));
end $$;

revoke execute on function public.sub_replay(bigint, text, bigint), public.sub_until_without(bigint), public.sub_price_of(bigint)
  from public, anon, authenticated;

create or replace function public.sub_history(p_token uuid, p_user bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  return json_build_object(
    'payments', coalesce((select json_agg(json_build_object(
        'id', p.id, 'bouquet', p.bouquet, 'period', p.period, 'weeks', p.weeks, 'months', p.months,
        'amount', p.amount, 'gift', p.gift, 'created_at', p.created_at, 'by', member_name(p.member_id),
        'closed', p.week_id is not null,
        'running', exists (select 1 from pub_subscriptions s where s.user_id = p.user_id and s.bouquet = p.bouquet and s.until > now()),
        'until_after', sub_until_without(p.id), 'price', sub_price_of(p.id)) order by p.created_at desc, p.id desc)
      from sub_payments p where p.user_id = p_user), '[]'::json),
    'log', coalesce((select json_agg(json_build_object(
        'id', l.id, 'action', l.action, 'reason', l.reason, 'bouquet', l.bouquet, 'period', l.period,
        'from', l.amount_from, 'to', l.amount_to, 'by', member_name(l.member_id), 'at', l.created_at) order by l.created_at desc)
      from sub_log l where l.user_id = p_user), '[]'::json));
end $$;

create or replace function public.sub_fix(p_token uuid, p_id bigint, p_action text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; p public.sub_payments; v_to numeric := 0; v_until timestamptz;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'motif_requis'; end if;
  select * into p from sub_payments where id = p_id for update;
  if not found then raise exception 'introuvable'; end if;
  if p.week_id is not null then raise exception 'semaine_cloturee'; end if;

  if p_action = 'offrir' then
    if p.gift then raise exception 'deja_offert'; end if;
    update sub_payments set amount_before = p.amount, amount = 0, gift = true where id = p_id;
  elsif p_action = 'payer' then
    if not p.gift then raise exception 'deja_paye'; end if;
    v_to := sub_price_of(p_id);
    if v_to is null then raise exception 'montant_inconnu'; end if;
    update sub_payments set amount = v_to, amount_before = null, gift = false where id = p_id;
  elsif p_action = 'annuler' then
    v_until := sub_until_without(p_id);
    delete from sub_payments where id = p_id;
    if p.bouquet is not null and p.user_id is not null then
      if v_until is null then
        delete from pub_subscriptions where user_id = p.user_id and bouquet = p.bouquet;
      else
        update pub_subscriptions set until = v_until where user_id = p.user_id and bouquet = p.bouquet;
      end if;
      update public_users set sub_until = (select max(until) from pub_subscriptions where user_id = p.user_id) where id = p.user_id;
    end if;
  else
    raise exception 'action_invalide';
  end if;

  insert into sub_log (user_id, payment_id, action, reason, bouquet, period, amount_from, amount_to, member_id)
  values (p.user_id, p_id, p_action, trim(p_reason), p.bouquet, p.period, p.amount, v_to, a.id);
end $$;

grant execute on function public.sub_history(uuid, bigint), public.sub_fix(uuid, bigint, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
