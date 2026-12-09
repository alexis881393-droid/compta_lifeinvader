-- Etape : facturation v2
-- Supabase > SQL Editor > Run (apres compta.sql et admin.sql). Peut etre relance sans risque.
--  * plusieurs employes par ligne : le CA de la ligne est partage a parts egales entre eux
--  * prix du service modifiable sur la ligne
--  * une facture peut contenir plusieurs services : une ligne par service, avec ses employes et son partenaire
--  * chaque ligne est modifiable, avec un motif obligatoire (historique conserve)
--  * une ligne supprimee reste visible (barree) avec son motif, mais ne compte plus
--  * les abonnements de la tablette comptent tous dans la compta de la semaine en cours,
--    dans le CA de l'entreprise uniquement (pas dans le CA d'un employe, donc pas de prime dessus)

-- ---------- Colonnes et journal ----------
alter table public.invoices add column if not exists members bigint[] not null default '{}';
alter table public.invoices add column if not exists unit numeric;
alter table public.invoices add column if not exists updated_at timestamptz;
alter table public.invoices add column if not exists deleted_at timestamptz;
alter table public.invoices add column if not exists deleted_by bigint references public.members(id) on delete set null;
alter table public.invoices add column if not exists delete_reason text;
-- facture a plusieurs services : les lignes creees ensemble partagent le meme numero
alter table public.invoices add column if not exists batch uuid;
-- nombre de fois que le service est vendu sur la ligne (qty = tranches d'abonnes x nombre)
alter table public.invoices add column if not exists count int not null default 1;
create index if not exists invoices_batch_idx on public.invoices (batch);

update public.invoices set members = array[member_id] where member_id is not null and members = '{}';
update public.invoices set unit = base / greatest(qty, 1) where unit is null;

create table if not exists public.invoice_log (
  id bigint generated always as identity primary key,
  invoice_id bigint not null references public.invoices(id) on delete cascade,
  action text not null check (action in ('creation', 'modification', 'suppression')),
  reason text not null default '',
  changes jsonb not null default '[]'::jsonb,   -- [{ "field": "Montant", "from": "...", "to": "..." }]
  member_id bigint references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists invoice_log_invoice_idx on public.invoice_log (invoice_id);
alter table public.invoice_log enable row level security;
revoke all on public.invoice_log from anon, authenticated;

-- ---------- Aides ----------
create or replace function public.member_name(p_id bigint) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(full_name, ''), username) from members where id = p_id
$$;

create or replace function public.member_names(p_ids bigint[]) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(string_agg(coalesce(nullif(m.full_name, ''), m.username), ', ' order by u.ord), '')
  from unnest(p_ids) with ordinality u(id, ord) join members m on m.id = u.id
$$;

-- Repartit un montant a parts egales : entre les employes de la ligne, ou entre tous les salaries ("tout le monde").
-- La derniere part prend l'arrondi pour que le total tombe juste.
create or replace function public.ca_attribute(p_invoice bigint, p_amount numeric, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare i public.invoices; ids bigint[]; n int; v_part numeric;
begin
  select * into i from invoices where id = p_invoice;
  if coalesce(p_amount, 0) <= 0 then return; end if;
  if i.shared then
    select coalesce(array_agg(id order by id), '{}') into ids from members where active and salaried;
  else
    ids := coalesce(i.members, '{}');
    if cardinality(ids) = 0 and i.member_id is not null then ids := array[i.member_id]; end if;
  end if;
  n := cardinality(ids);
  if n = 0 then
    insert into ca_entries (invoice_id, kind, member_id, amount) values (i.id, p_kind, null, p_amount);
    return;
  end if;
  v_part := round(p_amount / n, 2);
  insert into ca_entries (invoice_id, kind, member_id, amount)
  select i.id, p_kind, u.id, case when u.ord = n then p_amount - v_part * (n - 1) else v_part end
  from unnest(ids) with ordinality u(id, ord);
end $$;

-- Reattribue tout le CA d'une ligne (apres modification)
create or replace function public.ca_reattribute(p_invoice bigint) returns void
language plpgsql security definer set search_path = public as $$
declare i public.invoices; v_dep int; v_first numeric;
begin
  select * into i from invoices where id = p_invoice;
  delete from ca_entries where invoice_id = p_invoice and week_id is null;
  if i.deleted_at is not null then return; end if;
  if i.done and cardinality(i.statuses) > 0 then
    -- commande validee : acompte (facture) + solde
    v_dep := coalesce((select deposit_pct from services where id = i.service_id), 100);
    v_first := round(i.total * v_dep / 100.0);
    perform ca_attribute(i.id, v_first, 'facture');
    perform ca_attribute(i.id, i.total - v_first, 'solde');
  else
    perform ca_attribute(i.id, i.paid, 'facture');
  end if;
end $$;

revoke execute on function public.member_name(bigint), public.member_names(bigint[]),
  public.ca_attribute(bigint, numeric, text), public.ca_reattribute(bigint) from public, anon, authenticated;

-- ---------- Format d'une ligne ----------
create or replace function public.invoice_json(i public.invoices) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', i.id, 'service_id', i.service_id, 'code', i.code, 'label', i.label, 'member_id', i.member_id, 'shared', i.shared,
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', coalesce(nullif(m.full_name, ''), m.username)) order by u.ord)
                         from unnest(i.members) with ordinality u(id, ord) join members m on m.id = u.id), '[]'::jsonb),
    'member', member_names(i.members),
    'partner_id', i.partner_id, 'partner', (select name from partners where id = i.partner_id),
    'client', i.client, 'qty', i.qty, 'count', i.count, 'unit', coalesce(i.unit, i.base / greatest(i.qty, 1)),
    'per_followers', (select per_followers from services where id = i.service_id),
    'base', i.base, 'discount', i.discount, 'total', i.total, 'paid', i.paid,
    'remaining', i.total - i.paid, 'statuses', to_jsonb(i.statuses), 'status', i.status, 'done', i.done, 'done_at', i.done_at,
    'by', member_name(i.created_by), 'created_at', i.created_at, 'updated_at', i.updated_at, 'week_id', i.week_id,
    'deleted_at', i.deleted_at, 'deleted_by', member_name(i.deleted_by), 'delete_reason', i.delete_reason, 'batch', i.batch,
    'history', coalesce((select jsonb_agg(jsonb_build_object('action', l.action, 'reason', l.reason, 'changes', l.changes,
                          'by', member_name(l.member_id), 'at', l.created_at) order by l.created_at)
                         from invoice_log l where l.invoice_id = i.id), '[]'::jsonb))
$$;
revoke execute on function public.invoice_json(public.invoices) from public, anon, authenticated;

-- ---------- Creation ----------
drop function if exists public.invoice_create(uuid, bigint, bigint, boolean, bigint, text, int);
drop function if exists public.invoice_create(uuid, bigint, bigint[], boolean, bigint, text, int, numeric);

create or replace function public.invoice_create(p_token uuid, p_service bigint, p_members bigint[], p_shared boolean,
  p_partner bigint, p_client text, p_followers int, p_unit numeric, p_count int default 1) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.members; s public.services; d numeric := 0; q int := 1; v_unit numeric; b numeric; t numeric; pd numeric;
        ids bigint[]; i public.invoices; v_count int := coalesce(p_count, 1);
begin
  a := actor(p_token);
  if not has_perm(a, 'facturation') then raise exception 'interdit'; end if;
  select * into s from services where id = p_service and active;
  if not found then raise exception 'service_introuvable'; end if;
  select coalesce(array_agg(m.id order by u.ord), '{}') into ids
    from (select distinct on (x) x, ord from unnest(coalesce(p_members, '{}')) with ordinality v(x, ord) order by x, ord) u(id, ord)
    join members m on m.id = u.id and m.active;
  if not coalesce(p_shared, false) and cardinality(ids) = 0 then raise exception 'employe_requis'; end if;
  if p_partner is not null then
    select discount into d from partners where id = p_partner and active;
    if not found then raise exception 'partenaire_introuvable'; end if;
  end if;
  if v_count < 1 or v_count > 999 then raise exception 'quantite_invalide'; end if;
  if s.per_followers is not null then
    q := floor(coalesce(p_followers, 0)::numeric / s.per_followers);
    if q < 1 then raise exception 'abonnes_requis'; end if;
  end if;
  q := q * v_count;
  v_unit := coalesce(p_unit, s.price);
  if v_unit < 0 then raise exception 'montant_invalide'; end if;
  b := v_unit * q;
  t := round(b * (1 - d / 100));
  pd := round(t * s.deposit_pct / 100.0);
  insert into invoices (service_id, code, label, member_id, members, shared, partner_id, client, qty, count, unit, base, discount, total, paid,
                        statuses, status, done, done_at, created_by)
  values (s.id, s.code, s.name, case when coalesce(p_shared, false) then null else ids[1] end,
          case when coalesce(p_shared, false) then '{}' else ids end, coalesce(p_shared, false),
          p_partner, coalesce(trim(p_client), ''), q, v_count, v_unit, b, d, t, pd, s.statuses, 0,
          cardinality(s.statuses) = 0 and pd >= t, case when cardinality(s.statuses) = 0 and pd >= t then now() end, a.id)
  returning * into i;
  perform ca_attribute(i.id, pd, 'facture');
  insert into invoice_log (invoice_id, action, member_id) values (i.id, 'creation', a.id);
  return invoice_json(i);
end $$;

-- ---------- Facture a plusieurs services ----------
-- Une ligne par service, chacune avec ses employes, son partenaire et son client ; meme numero de facture.
drop function if exists public.invoice_create_many(uuid, jsonb, bigint[], boolean, bigint, text);

create or replace function public.invoice_create_many(p_token uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_batch uuid; it jsonb; r jsonb; v_out jsonb := '[]'::jsonb; n int; v_ids bigint[];
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'service_requis'; end if;
  n := jsonb_array_length(p_items);
  if n > 20 then raise exception 'trop_de_services'; end if;
  if n > 1 then v_batch := gen_random_uuid(); end if;
  for it in select * from jsonb_array_elements(p_items) loop
    select coalesce(array_agg(x::bigint), '{}') into v_ids
      from jsonb_array_elements_text(case when jsonb_typeof(it -> 'members') = 'array' then it -> 'members' else '[]'::jsonb end) x;
    r := invoice_create(p_token, nullif(it ->> 'service', '')::bigint, v_ids, coalesce((it ->> 'shared')::boolean, false),
                        nullif(it ->> 'partner', '')::bigint, coalesce(it ->> 'client', ''),
                        nullif(it ->> 'followers', '')::int, nullif(it ->> 'unit', '')::numeric,
                        coalesce(nullif(it ->> 'count', '')::int, 1));
    if v_batch is not null then
      update invoices set batch = v_batch where id = (r ->> 'id')::bigint;
      r := r || jsonb_build_object('batch', v_batch);
    end if;
    v_out := v_out || jsonb_build_array(r);
  end loop;
  return v_out;
end $$;

-- ---------- Modification (motif obligatoire) ----------
drop function if exists public.invoice_update(uuid, bigint, bigint, bigint[], boolean, bigint, text, int, numeric, text);

create or replace function public.invoice_update(p_token uuid, p_id bigint, p_service bigint, p_members bigint[], p_shared boolean,
  p_partner bigint, p_client text, p_followers int, p_unit numeric, p_reason text, p_count int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.members; o public.invoices; i public.invoices; s public.services; d numeric := 0; q int := 1;
        v_unit numeric; b numeric; t numeric; pd numeric; ids bigint[]; ch jsonb := '[]'::jsonb;
        v_statuses text[]; v_status int; v_done boolean; v_count int;
begin
  a := actor(p_token);
  if not has_perm(a, 'facturation') then raise exception 'interdit'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'motif_requis'; end if;
  select * into o from invoices where id = p_id for update;
  if not found or o.deleted_at is not null then raise exception 'introuvable'; end if;
  if o.week_id is not null or exists (select 1 from ca_entries where invoice_id = p_id and week_id is not null) then
    raise exception 'semaine_cloturee';
  end if;
  select * into s from services where id = p_service;
  if not found then raise exception 'service_introuvable'; end if;
  select coalesce(array_agg(m.id order by u.ord), '{}') into ids
    from (select distinct on (x) x, ord from unnest(coalesce(p_members, '{}')) with ordinality v(x, ord) order by x, ord) u(id, ord)
    join members m on m.id = u.id;
  if not coalesce(p_shared, false) and cardinality(ids) = 0 then raise exception 'employe_requis'; end if;
  if p_partner is not null then
    select discount into d from partners where id = p_partner;
    if not found then raise exception 'partenaire_introuvable'; end if;
  end if;
  v_count := coalesce(p_count, o.count, 1);
  if v_count < 1 or v_count > 999 then raise exception 'quantite_invalide'; end if;
  if s.per_followers is not null then
    q := floor(coalesce(p_followers, 0)::numeric / s.per_followers);
    if q < 1 then raise exception 'abonnes_requis'; end if;
  end if;
  q := q * v_count;
  v_unit := coalesce(p_unit, s.price);
  if v_unit < 0 then raise exception 'montant_invalide'; end if;
  b := v_unit * q;
  t := round(b * (1 - d / 100));
  pd := round(t * s.deposit_pct / 100.0);
  if s.id is distinct from o.service_id then
    v_statuses := s.statuses; v_status := 0;
  else
    v_statuses := o.statuses; v_status := o.status;
  end if;
  -- une commande deja validee reste validee (payee en entier) ; sinon on recalcule
  if o.done and cardinality(o.statuses) > 0 then
    v_done := true; pd := t;
  else
    v_done := cardinality(v_statuses) = 0 and pd >= t;
  end if;

  update invoices set service_id = s.id, code = s.code, label = s.name,
    member_id = case when coalesce(p_shared, false) then null else ids[1] end,
    members = case when coalesce(p_shared, false) then '{}' else ids end, shared = coalesce(p_shared, false),
    partner_id = p_partner, client = coalesce(trim(p_client), ''), qty = q, count = v_count, unit = v_unit, base = b, discount = d,
    total = t, paid = pd, statuses = v_statuses, status = least(v_status, greatest(cardinality(v_statuses) - 1, 0)),
    done = v_done, done_at = case when v_done then coalesce(o.done_at, now()) end, updated_at = now()
  where id = p_id returning * into i;

  -- ce qui a change
  if o.code is distinct from i.code then ch := ch || jsonb_build_object('field', 'Service', 'from', o.code || ' · ' || o.label, 'to', i.code || ' · ' || i.label); end if;
  if o.shared is distinct from i.shared or o.members is distinct from i.members then
    ch := ch || jsonb_build_object('field', 'Employés',
      'from', case when o.shared then 'Tout le monde' else member_names(o.members) end,
      'to', case when i.shared then 'Tout le monde' else member_names(i.members) end);
  end if;
  if o.partner_id is distinct from i.partner_id then
    ch := ch || jsonb_build_object('field', 'Partenaire', 'from', coalesce((select name from partners where id = o.partner_id), 'Aucun'),
      'to', coalesce((select name from partners where id = i.partner_id), 'Aucun'));
  end if;
  if o.client is distinct from i.client then ch := ch || jsonb_build_object('field', 'Client', 'from', nullif(o.client, ''), 'to', nullif(i.client, '')); end if;
  if coalesce(o.unit, o.base / greatest(o.qty, 1)) is distinct from i.unit then ch := ch || jsonb_build_object('field', 'Prix du service', 'from', coalesce(o.unit, o.base / greatest(o.qty, 1)), 'to', i.unit); end if;
  if o.count is distinct from i.count then ch := ch || jsonb_build_object('field', 'Nombre', 'from', o.count, 'to', i.count); end if;
  if o.qty is distinct from i.qty and o.count is not distinct from i.count then ch := ch || jsonb_build_object('field', 'Quantité', 'from', o.qty, 'to', i.qty); end if;
  if o.total is distinct from i.total then ch := ch || jsonb_build_object('field', 'Total', 'from', o.total, 'to', i.total); end if;

  perform ca_reattribute(i.id);
  insert into invoice_log (invoice_id, action, reason, changes, member_id) values (i.id, 'modification', trim(p_reason), ch, a.id);
  return invoice_json(i);
end $$;

-- ---------- Suppression (gardee et visible, motif obligatoire) ----------
drop function if exists public.invoice_delete(uuid, bigint);

create or replace function public.invoice_delete(p_token uuid, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; o public.invoices;
begin
  a := actor(p_token);
  if not has_perm(a, 'facturation') then raise exception 'interdit'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'motif_requis'; end if;
  select * into o from invoices where id = p_id for update;
  if not found or o.deleted_at is not null then raise exception 'introuvable'; end if;
  if o.week_id is not null or exists (select 1 from ca_entries where invoice_id = p_id and week_id is not null) then
    raise exception 'semaine_cloturee';
  end if;
  update invoices set deleted_at = now(), deleted_by = a.id, delete_reason = trim(p_reason) where id = p_id;
  delete from ca_entries where invoice_id = p_id;
  insert into invoice_log (invoice_id, action, reason, member_id) values (p_id, 'suppression', trim(p_reason), a.id);
end $$;

-- ---------- Listes ----------
-- Lignes actives de la semaine (p_week null = semaine en cours)
create or replace function public.invoice_list(p_token uuid, p_week bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not (has_perm(a, 'facturation') or has_perm(a, 'comptabilite')) then raise exception 'interdit'; end if;
  return coalesce((select json_agg(invoice_json(i) order by i.created_at desc) from invoices i
                   where i.week_id is not distinct from p_week and i.deleted_at is null), '[]'::json);
end $$;

-- Lignes supprimees de la semaine
create or replace function public.invoice_deleted(p_token uuid, p_week bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not (has_perm(a, 'facturation') or has_perm(a, 'comptabilite')) then raise exception 'interdit'; end if;
  return coalesce((select json_agg(invoice_json(i) order by i.deleted_at desc) from invoices i
                   where i.week_id is not distinct from p_week and i.deleted_at is not null), '[]'::json);
end $$;

-- Abonnements de la tablette encaisses dans la semaine
create or replace function public.sub_week_list(p_token uuid, p_week bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not (has_perm(a, 'facturation') or has_perm(a, 'comptabilite')) then raise exception 'interdit'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', p.id, 'client', coalesce(nullif(u.display_name, ''), u.username), 'bouquet', p.bouquet, 'period', p.period,
      'weeks', p.weeks, 'months', p.months, 'amount', p.amount, 'gift', coalesce(p.gift, false),
      'partner', (select name from partners where id = p.partner_id),
      'by', member_name(p.member_id), 'created_at', p.created_at) order by p.created_at desc)
    from sub_payments p left join public_users u on u.id = p.user_id
    where p.week_id is not distinct from p_week), '[]'::json);
end $$;

create or replace function public.order_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'suivi') then raise exception 'interdit'; end if;
  return json_build_object(
    'open', coalesce((select json_agg(invoice_json(i) order by i.created_at) from invoices i where not i.done and i.deleted_at is null), '[]'::json),
    'done', coalesce((select json_agg(x) from (select invoice_json(i) as x from invoices i
               where i.done and i.deleted_at is null and cardinality(i.statuses) > 0 order by i.done_at desc nulls last limit 40) d), '[]'::json));
end $$;

create or replace function public.order_complete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; i public.invoices;
begin
  a := actor(p_token);
  if not has_perm(a, 'suivi') then raise exception 'interdit'; end if;
  select * into i from invoices where id = p_id and deleted_at is null for update;
  if not found or i.done then raise exception 'deja_validee'; end if;
  update invoices set done = true, done_at = now(), status = greatest(cardinality(statuses) - 1, 0), paid = total where id = p_id;
  perform ca_attribute(p_id, i.total - i.paid, 'solde');
end $$;

-- Rouvre une commande validee par erreur : retire le solde facture a la validation (si la semaine n'est pas cloturee)
create or replace function public.order_reopen(p_token uuid, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; i public.invoices; v_solde numeric;
begin
  a := actor(p_token);
  if not has_perm(a, 'suivi') then raise exception 'interdit'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'motif_requis'; end if;
  select * into i from invoices where id = p_id and deleted_at is null for update;
  if not found then raise exception 'introuvable'; end if;
  if not i.done or cardinality(i.statuses) = 0 then raise exception 'pas_validee'; end if;
  if i.week_id is not null or exists (select 1 from ca_entries where invoice_id = p_id and kind = 'solde' and week_id is not null) then
    raise exception 'semaine_cloturee';
  end if;
  select coalesce(sum(amount), 0) into v_solde from ca_entries where invoice_id = p_id and kind = 'solde';
  delete from ca_entries where invoice_id = p_id and kind = 'solde';
  update invoices set done = false, done_at = null, paid = greatest(0, paid - v_solde),
    status = least(status, greatest(cardinality(statuses) - 1, 0)), updated_at = now()
  where id = p_id;
  insert into invoice_log (invoice_id, action, reason, changes, member_id)
  values (p_id, 'modification', trim(p_reason),
          jsonb_build_array(jsonb_build_object('field', 'Commande', 'from', 'Validée', 'to', 'Rouverte'))
          || case when v_solde > 0 then jsonb_build_array(jsonb_build_object('field', 'Solde facturé', 'from', v_solde, 'to', 0)) else '[]'::jsonb end,
          a.id);
end $$;

create or replace function public.partner_portal(p_code text) returns json
language plpgsql stable security definer set search_path = public as $$
declare p public.partners;
begin
  select * into p from partners where code = upper(trim(p_code)) and active;
  if not found then raise exception 'code_inconnu'; end if;
  return json_build_object(
    'name', p.name, 'discount', p.discount, 'since', p.created_at,
    'invoices', coalesce((select json_agg(json_build_object(
        'id', i.id, 'code', i.code, 'label', i.label, 'qty', i.qty, 'base', i.base, 'total', i.total, 'paid', i.paid,
        'remaining', i.total - i.paid, 'statuses', to_jsonb(i.statuses), 'status', i.status, 'done', i.done,
        'created_at', i.created_at, 'done_at', i.done_at) order by i.done, i.created_at desc)
      from invoices i where i.partner_id = p.id and i.deleted_at is null), '[]'::json));
end $$;

-- Plus de salaire fixe : les employes ne touchent que leur prime (base toujours 0)
create or replace function public.pay_grid(p_score int) returns jsonb
language sql immutable as $$
  select case
    when p_score < 5000 then '{"base": 0, "pct": 5}'::jsonb
    when p_score <= 8000 then '{"base": 0, "pct": 7.5}'::jsonb
    when p_score <= 12000 then '{"base": 0, "pct": 10}'::jsonb
    when p_score <= 18000 then '{"base": 0, "pct": 15}'::jsonb
    when p_score <= 20000 then '{"base": 0, "pct": 20}'::jsonb
    when p_score <= 25000 then '{"base": 0, "pct": 30}'::jsonb
    else '{"base": 0, "pct": 35}'::jsonb
  end
$$;
revoke execute on function public.pay_grid(int) from public, anon, authenticated;

-- ---------- Compta : tous les abonnements non archives comptent ----------
create or replace function public.compta_compute(p_week bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_inv numeric; v_sub numeric; v_ca numeric; v_fixed numeric; v_chg numeric; v_result numeric;
  v_theory numeric; v_primes numeric; v_factor numeric; v_net numeric; v_trivium numeric; v_staff jsonb;
begin
  select coalesce(sum(amount), 0) into v_inv from ca_entries where week_id is not distinct from p_week;
  select coalesce(sum(amount), 0) into v_sub from sub_payments where week_id is not distinct from p_week;
  v_ca := v_inv + v_sub;
  select coalesce(sum(amount), 0) into v_chg from charges where week_id is not distinct from p_week;

  -- CA par employe : seulement les parts de factures.
  -- Les abonnements comptent dans le CA de l'entreprise mais ne sont attribues a personne.
  with per as (
    select member_id, sum(amount) as amount from ca_entries
    where week_id is not distinct from p_week and member_id is not null group by member_id
  ), m as (
    select mm.id, coalesce(nullif(mm.full_name, ''), mm.username) as name, mm.social_score,
           coalesce(p.amount, 0) as ca, pay_grid(mm.social_score) as g
    from members mm left join per p on p.member_id = mm.id
    where mm.active and mm.salaried
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'name', name, 'score', social_score, 'ca', ca,
           'base', (g ->> 'base')::numeric, 'pct', (g ->> 'pct')::numeric,
           'prime_theory', round(ca * (g ->> 'pct')::numeric / 100, 2)) order by ca desc, name), '[]'::jsonb)
    into v_staff from m;

  select coalesce(sum((e ->> 'base')::numeric), 0), coalesce(sum((e ->> 'prime_theory')::numeric), 0)
    into v_fixed, v_theory from jsonb_array_elements(v_staff) e;
  v_result := v_ca - v_fixed - v_chg;
  v_primes := case when v_result <= 0 then 0 else least(v_theory, v_result) end;
  v_factor := case when v_theory > 0 then v_primes / v_theory else 0 end;
  v_net := v_result - v_primes;
  v_trivium := case when v_net > 0 then round(v_net * 0.5, 2) else 0 end;

  select coalesce(jsonb_agg(e || jsonb_build_object(
           'prime', round((e ->> 'prime_theory')::numeric * v_factor, 2),
           'total', (e ->> 'base')::numeric + round((e ->> 'prime_theory')::numeric * v_factor, 2))), '[]'::jsonb)
    into v_staff from jsonb_array_elements(v_staff) e;

  return jsonb_build_object(
    'week', p_week, 'ca', v_ca, 'ca_invoices', v_inv, 'ca_subs', v_sub, 'fixed', v_fixed, 'charges', v_chg,
    'result', v_result, 'primes_theory', v_theory, 'primes', v_primes, 'primes_capped', v_theory > v_primes,
    'net', v_net, 'trivium', v_trivium, 'life', v_net - v_trivium, 'staff', v_staff,
    'subs', (select count(*) from sub_payments where week_id is not distinct from p_week),
    'invoices', (select count(*) from invoices where week_id is not distinct from p_week and deleted_at is null));
end $$;
revoke execute on function public.compta_compute(bigint) from public, anon, authenticated;

-- Accueil : CA et prime de l'employe connecte (semaine en cours)
create or replace function public.my_week(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.members; c jsonb; e jsonb;
begin
  a := actor(p_token);
  c := compta_compute(null);
  select x into e from jsonb_array_elements(c -> 'staff') x where (x ->> 'id')::bigint = a.id;
  return jsonb_build_object(
    'ca', coalesce((select sum(amount) from ca_entries where week_id is null and member_id = a.id), 0),
    'lines', (select count(distinct invoice_id) from ca_entries where week_id is null and member_id = a.id),
    'salaried', e is not null,
    'pct', (e ->> 'pct')::numeric,
    'prime', coalesce((e ->> 'prime')::numeric, 0),
    'prime_theory', coalesce((e ->> 'prime_theory')::numeric, 0),
    'blocked', coalesce((c ->> 'result')::numeric, 0) <= 0);
end $$;

create or replace function public.compta_close(p_token uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; snap jsonb; wid bigint; v_start timestamptz;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  v_start := coalesce((select max(closed_at) from weeks), (setting('compta_start') #>> '{}')::timestamptz);
  snap := compta_compute(null);
  insert into weeks (started_at, closed_by, snapshot) values (v_start, a.id, snap) returning id into wid;
  update ca_entries set week_id = wid where week_id is null;
  update invoices set week_id = wid where week_id is null;
  update charges set week_id = wid where week_id is null;
  update sub_payments set week_id = wid where week_id is null;
  return wid;
end $$;

grant execute on function
  public.invoice_create(uuid, bigint, bigint[], boolean, bigint, text, int, numeric, int),
  public.invoice_create_many(uuid, jsonb),
  public.invoice_update(uuid, bigint, bigint, bigint[], boolean, bigint, text, int, numeric, text, int),
  public.invoice_delete(uuid, bigint, text),
  public.invoice_list(uuid, bigint), public.invoice_deleted(uuid, bigint), public.sub_week_list(uuid, bigint),
  public.order_list(uuid), public.order_complete(uuid, bigint), public.order_reopen(uuid, bigint, text),
  public.partner_portal(text), public.compta_close(uuid),
  public.my_week(uuid)
  to anon, authenticated;

notify pgrst, 'reload schema';
