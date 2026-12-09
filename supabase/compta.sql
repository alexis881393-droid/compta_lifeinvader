-- Etape 16 : compta (services, partenaires, facturation, suivi des commandes, charges, salaires, comptabilite)
-- A lancer APRES durees.sql. Supabase > SQL Editor > Run. Peut etre relance sans risque.
--
-- Regles :
--  * Facture = service + employe (ou "tout le monde" : CA partage a parts egales entre les salaries actifs)
--    + partenaire eventuel (sa remise s'applique) + montant calcule automatiquement.
--  * Services a acompte (ex : 50 % a la signature) : l'acompte compte a la validation de la facture,
--    le solde compte quand la commande est validee dans le Suivi des commandes.
--  * Salaire fixe selon le score social (haut de la fourchette), prime = % du CA de l'employe.
--  * Compta : CA - salaires fixes - charges = resultat. Primes versees seulement si resultat > 0,
--    et jamais plus que le resultat (le Life ne passe jamais en negatif a cause des primes).
--    Reste apres primes : 50 % pour Trivium Capital Group, 50 % pour le Life.
--  * La semaine se cloture depuis Comptabilite (patron) : tout est archive dans la semaine.

-- ---------- Employes : score social et salarie ----------
alter table public.members add column if not exists social_score int not null default 0;
alter table public.members add column if not exists salaried boolean not null default true;

-- ---------- Semaines archivees ----------
create table if not exists public.weeks (
  id bigint generated always as identity primary key,
  started_at timestamptz,
  closed_at timestamptz not null default now(),
  closed_by bigint references public.members(id) on delete set null,
  snapshot jsonb not null
);

insert into public.app_settings (key, value) values ('compta_start', to_jsonb(now()))
on conflict (key) do nothing;

-- ---------- Services (catalogue) ----------
create table if not exists public.services (
  id bigint generated always as identity primary key,
  code text not null,
  name text not null,
  category text not null default '',
  price numeric not null default 0,
  per_followers int,                      -- ex : 10 -> prix par tranche de 10 abonnes
  deposit_pct int not null default 100 check (deposit_pct between 1 and 100),
  statuses text[] not null default '{}',  -- etapes de suivi de commande (vide = pas de suivi)
  active boolean not null default true,
  position int not null default 0
);
create unique index if not exists services_code_key on public.services (upper(code));

insert into public.services (code, name, category, price, per_followers, deposit_pct, statuses, position) values
  ('MAG-01', 'Petite mention, section publicité', 'Encarts magazines', 10000, null, 100, '{"Commande reçue","Maquette en cours","Publié"}', 1),
  ('MAG-02', 'Mention moyenne, section publicité', 'Encarts magazines', 20000, null, 100, '{"Commande reçue","Maquette en cours","Publié"}', 2),
  ('MAG-03', 'Mention au cœur d''un article', 'Encarts magazines', 40000, null, 100, '{"Commande reçue","Rédaction en cours","Publié"}', 3),
  ('MAG-04', 'Demi-page', 'Encarts magazines', 50000, null, 100, '{"Commande reçue","Maquette en cours","Publié"}', 4),
  ('MAG-05', 'Première de couverture', 'Encarts magazines', 60000, null, 100, '{"Commande reçue","Shooting / maquette","Publié"}', 5),
  ('MAG-06', 'Page complète', 'Encarts magazines', 70000, null, 100, '{"Commande reçue","Maquette en cours","Publié"}', 6),
  ('MAG-ABO', 'Abonnement magazines, 1 mois (engagement 3 mois)', 'Encarts magazines', 150000, null, 100, '{}', 7),
  ('DML-01', 'Affichage Dock My Life, 1 semaine', 'Application Dock My Life', 50000, null, 100, '{"Commande reçue","En ligne","Terminé"}', 10),
  ('DML-02', 'Affichage Dock My Life, 2 semaines', 'Application Dock My Life', 75000, null, 100, '{"Commande reçue","En ligne","Terminé"}', 11),
  ('DML-03', 'Affichage Dock My Life, 1 mois', 'Application Dock My Life', 100000, null, 100, '{"Commande reçue","En ligne","Terminé"}', 12),
  ('VID-01', 'Diffusion TV d''une vidéo fournie', 'Publicités vidéo', 100000, null, 50, '{"Contrat signé","Vidéo reçue","Diffusion programmée","Diffusé"}', 20),
  ('VID-02', 'Tournage par le Life Invader et diffusion TV', 'Publicités vidéo', 400000, null, 50, '{"Contrat signé","Tournage","Montage","Diffusion programmée","Diffusé"}', 21),
  ('HOLO-01', 'Holodiffusion pop-up à 23 h, 10 s max', 'Publicités vidéo', 600000, null, 50, '{"Contrat signé","Préparation","Diffusion programmée","Diffusé"}', 22),
  ('HOLO-02', 'Holodiffusion pop-up, 40 s max', 'Publicités vidéo', 1000000, null, 50, '{"Contrat signé","Préparation","Diffusion programmée","Diffusé"}', 23),
  ('RS-01', 'Annonce unique sur le compte Life Invader', 'Réseaux sociaux', 10000, 10, 100, '{"Commande reçue","Publié"}', 30),
  ('RS-02', 'Collaboration : 2 publications par semaine pendant 1 mois', 'Réseaux sociaux', 30000, 10, 100, '{"Commande reçue","En cours","Terminé"}', 31)
on conflict do nothing;

-- ---------- Partenaires ----------
create table if not exists public.partners (
  id bigint generated always as identity primary key,
  name text not null,
  code text not null unique,
  discount numeric not null default 0 check (discount between 0 and 100),
  contact text not null default '',
  note text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.public_users add column if not exists partner_id bigint references public.partners(id) on delete set null;
alter table public.sub_payments add column if not exists partner_id bigint references public.partners(id) on delete set null;
alter table public.sub_payments add column if not exists week_id bigint references public.weeks(id) on delete set null;

-- ---------- Factures (et commandes suivies) ----------
create table if not exists public.invoices (
  id bigint generated always as identity primary key,
  service_id bigint references public.services(id) on delete set null,
  code text not null,
  label text not null,
  member_id bigint references public.members(id) on delete set null,  -- null + shared = tout le monde
  shared boolean not null default false,
  partner_id bigint references public.partners(id) on delete set null,
  client text not null default '',
  qty int not null default 1,
  base numeric not null,        -- prix catalogue x quantite
  discount numeric not null default 0,
  total numeric not null,       -- apres remise
  paid numeric not null,        -- encaisse a la facture (acompte ou total)
  statuses text[] not null default '{}',
  status int not null default 0,
  done boolean not null default true,
  done_at timestamptz,
  created_by bigint references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  week_id bigint references public.weeks(id) on delete set null
);

-- Chiffre d'affaires attribue aux employes (une ligne par part)
create table if not exists public.ca_entries (
  id bigint generated always as identity primary key,
  invoice_id bigint references public.invoices(id) on delete cascade,
  kind text not null default 'facture' check (kind in ('facture', 'solde')),
  member_id bigint references public.members(id) on delete set null,
  amount numeric not null,
  created_at timestamptz not null default now(),
  week_id bigint references public.weeks(id) on delete set null
);

-- ---------- Charges ----------
create table if not exists public.charges (
  id bigint generated always as identity primary key,
  label text not null,
  category text not null default '',
  amount numeric not null check (amount >= 0),
  created_by bigint references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  week_id bigint references public.weeks(id) on delete set null
);

alter table public.weeks enable row level security;
alter table public.services enable row level security;
alter table public.partners enable row level security;
alter table public.invoices enable row level security;
alter table public.ca_entries enable row level security;
alter table public.charges enable row level security;
revoke all on public.weeks, public.services, public.partners, public.invoices, public.ca_entries, public.charges from anon, authenticated;

-- ---------- Acces : nouvelles pages ----------
create or replace function public.member_json(m public.members) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', m.id, 'username', m.username, 'full_name', m.full_name, 'role', m.role, 'active', m.active,
    'grade_id', m.grade_id,
    'grade', (select name from grades where id = m.grade_id),
    'perms', case
      when m.role = 'boss' then to_json(array['accueil','projets','tablette','chat','partenaires','facturation','suivi','charges','salaires','classement','comptabilite'])
      when m.grade_id is null then to_json(array['accueil','projets','chat'])
      else to_json(coalesce((select perms from grades where id = m.grade_id), '{}'::text[]))
    end
  )
$$;

-- ---------- Aides de calcul ----------
-- Grille : % de prime selon le score social (plus de salaire fixe : base toujours 0)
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

-- Repartit un montant : a l'employe, ou a parts egales entre les salaries actifs
create or replace function public.ca_attribute(p_invoice bigint, p_amount numeric, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare i public.invoices; n int;
begin
  select * into i from invoices where id = p_invoice;
  if p_amount <= 0 then return; end if;
  if not i.shared then
    insert into ca_entries (invoice_id, kind, member_id, amount) values (i.id, p_kind, i.member_id, p_amount);
    return;
  end if;
  select count(*) into n from members where active and salaried;
  if n = 0 then
    insert into ca_entries (invoice_id, kind, member_id, amount) values (i.id, p_kind, null, p_amount);
  else
    insert into ca_entries (invoice_id, kind, member_id, amount)
    select i.id, p_kind, m.id, round(p_amount / n, 2) from members m where m.active and m.salaried;
  end if;
end $$;

-- Calcul de la compta d'une semaine (p_week null = semaine en cours)
create or replace function public.compta_compute(p_week bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_start timestamptz := coalesce((setting('compta_start') #>> '{}')::timestamptz, '-infinity');
  v_inv numeric; v_sub numeric; v_ca numeric; v_fixed numeric; v_chg numeric; v_result numeric;
  v_theory numeric; v_primes numeric; v_factor numeric; v_net numeric; v_trivium numeric; v_staff jsonb;
begin
  select coalesce(sum(amount), 0) into v_inv from ca_entries where week_id is not distinct from p_week;
  select coalesce(sum(amount), 0) into v_sub from sub_payments
   where week_id is not distinct from p_week and (p_week is not null or created_at >= v_start);
  v_ca := v_inv + v_sub;
  select coalesce(sum(amount), 0) into v_chg from charges where week_id is not distinct from p_week;

  -- CA par employe (factures + abonnements encaisses)
  with per as (
    select member_id, sum(amount) as amount from (
      select member_id, amount from ca_entries where week_id is not distinct from p_week
      union all
      select member_id, amount from sub_payments
       where week_id is not distinct from p_week and (p_week is not null or created_at >= v_start)
    ) x where member_id is not null group by member_id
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
    'invoices', (select count(*) from invoices where week_id is not distinct from p_week));
end $$;

revoke execute on function public.pay_grid(int), public.ca_attribute(bigint, numeric, text), public.compta_compute(bigint)
  from public, anon, authenticated;

-- ---------- API : services ----------
create or replace function public.svc_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  return coalesce((select json_agg(s order by s.position, s.code) from services s), '[]'::json);
end $$;

create or replace function public.svc_save(p_token uuid, p_id bigint, p_code text, p_name text, p_category text, p_price numeric,
  p_per_followers int, p_deposit_pct int, p_statuses text[], p_active boolean, p_position int) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  if coalesce(trim(p_code), '') = '' or coalesce(trim(p_name), '') = '' then raise exception 'code_et_nom_requis'; end if;
  if p_id is null then
    insert into services (code, name, category, price, per_followers, deposit_pct, statuses, active, position)
    values (upper(trim(p_code)), trim(p_name), coalesce(trim(p_category), ''), greatest(0, coalesce(p_price, 0)), nullif(p_per_followers, 0),
            coalesce(p_deposit_pct, 100), coalesce(p_statuses, '{}'), coalesce(p_active, true), coalesce(p_position, 0))
    returning id into rid;
  else
    update services set code = upper(trim(p_code)), name = trim(p_name), category = coalesce(trim(p_category), ''),
      price = greatest(0, coalesce(p_price, 0)), per_followers = nullif(p_per_followers, 0), deposit_pct = coalesce(p_deposit_pct, 100),
      statuses = coalesce(p_statuses, '{}'), active = coalesce(p_active, true), position = coalesce(p_position, position)
    where id = p_id returning id into rid;
  end if;
  return rid;
exception when unique_violation then raise exception 'code_pris';
end $$;

create or replace function public.svc_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  delete from services where id = p_id;
end $$;

-- ---------- API : partenaires ----------
create or replace function public.partner_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members; can_full boolean;
begin
  a := actor(p_token);
  can_full := has_perm(a, 'partenaires');
  if not (can_full or has_perm(a, 'facturation') or has_perm(a, 'tablette') or has_perm(a, 'suivi')) then raise exception 'interdit'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', p.id, 'name', p.name, 'discount', p.discount, 'active', p.active,
      'code', case when can_full then p.code end, 'contact', case when can_full then p.contact end, 'note', case when can_full then p.note end,
      'created_at', p.created_at,
      'billed', (select coalesce(sum(total), 0) from invoices i where i.partner_id = p.id),
      'open', (select count(*) from invoices i where i.partner_id = p.id and not i.done)
    ) order by p.active desc, p.name) from partners p), '[]'::json);
end $$;

-- Code partenaire : 6 caracteres sans ambiguite (pas de 0/O, 1/I/L)
create or replace function public.partner_gen_code() returns text
language plpgsql security definer set search_path = public as $$
declare
  abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for k in 1..6 loop
      c := c || substr(abc, 1 + floor(random() * length(abc))::int, 1);
    end loop;
    exit when not exists (select 1 from partners where code = c);
  end loop;
  return c;
end $$;
revoke execute on function public.partner_gen_code() from public, anon, authenticated;

create or replace function public.partner_save(p_token uuid, p_id bigint, p_name text, p_discount numeric, p_contact text, p_note text, p_active boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint; c text;
begin
  a := actor(p_token);
  if not has_perm(a, 'partenaires') then raise exception 'interdit'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'nom_requis'; end if;
  if p_id is null then
    c := partner_gen_code();
    insert into partners (name, code, discount, contact, note, active)
    values (trim(p_name), c, least(100, greatest(0, coalesce(p_discount, 0))), coalesce(p_contact, ''), coalesce(p_note, ''), coalesce(p_active, true))
    returning id into rid;
  else
    update partners set name = trim(p_name), discount = least(100, greatest(0, coalesce(p_discount, 0))),
      contact = coalesce(p_contact, ''), note = coalesce(p_note, ''), active = coalesce(p_active, true)
    where id = p_id returning id into rid;
  end if;
  return rid;
end $$;

create or replace function public.partner_new_code(p_token uuid, p_id bigint) returns text
language plpgsql security definer set search_path = public as $$
declare a public.members; c text;
begin
  a := actor(p_token);
  if not has_perm(a, 'partenaires') then raise exception 'interdit'; end if;
  c := partner_gen_code();
  update partners set code = c where id = p_id;
  return c;
end $$;

create or replace function public.partner_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  delete from partners where id = p_id;
end $$;

-- ---------- API : factures ----------
create or replace function public.invoice_json(i public.invoices) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', i.id, 'code', i.code, 'label', i.label, 'member_id', i.member_id, 'shared', i.shared,
    'member', (select coalesce(nullif(full_name, ''), username) from members where id = i.member_id),
    'partner_id', i.partner_id, 'partner', (select name from partners where id = i.partner_id),
    'client', i.client, 'qty', i.qty, 'base', i.base, 'discount', i.discount, 'total', i.total, 'paid', i.paid,
    'remaining', i.total - i.paid, 'statuses', to_jsonb(i.statuses), 'status', i.status, 'done', i.done, 'done_at', i.done_at,
    'by', (select coalesce(nullif(full_name, ''), username) from members where id = i.created_by),
    'created_at', i.created_at, 'week_id', i.week_id)
$$;
revoke execute on function public.invoice_json(public.invoices) from public, anon, authenticated;

create or replace function public.invoice_create(p_token uuid, p_service bigint, p_member bigint, p_shared boolean,
  p_partner bigint, p_client text, p_followers int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.members; s public.services; d numeric := 0; q int := 1; b numeric; t numeric; pd numeric; i public.invoices;
begin
  a := actor(p_token);
  if not has_perm(a, 'facturation') then raise exception 'interdit'; end if;
  select * into s from services where id = p_service and active;
  if not found then raise exception 'service_introuvable'; end if;
  if not coalesce(p_shared, false) and not exists (select 1 from members where id = p_member and active) then raise exception 'employe_requis'; end if;
  if p_partner is not null then
    select discount into d from partners where id = p_partner and active;
    if not found then raise exception 'partenaire_introuvable'; end if;
  end if;
  if s.per_followers is not null then
    q := floor(coalesce(p_followers, 0)::numeric / s.per_followers);
    if q < 1 then raise exception 'abonnes_requis'; end if;
  end if;
  b := s.price * q;
  t := round(b * (1 - d / 100));
  pd := round(t * s.deposit_pct / 100.0);
  insert into invoices (service_id, code, label, member_id, shared, partner_id, client, qty, base, discount, total, paid,
                        statuses, status, done, done_at, created_by)
  values (s.id, s.code, s.name, case when coalesce(p_shared, false) then null else p_member end, coalesce(p_shared, false),
          p_partner, coalesce(trim(p_client), ''), q, b, d, t, pd, s.statuses, 0,
          cardinality(s.statuses) = 0 and pd >= t, case when cardinality(s.statuses) = 0 and pd >= t then now() end, a.id)
  returning * into i;
  perform ca_attribute(i.id, pd, 'facture');
  return invoice_json(i);
end $$;

create or replace function public.invoice_list(p_token uuid, p_week bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not (has_perm(a, 'facturation') or has_perm(a, 'comptabilite')) then raise exception 'interdit'; end if;
  return coalesce((select json_agg(invoice_json(i) order by i.created_at desc) from invoices i where i.week_id is not distinct from p_week), '[]'::json);
end $$;

create or replace function public.invoice_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  if exists (select 1 from ca_entries where invoice_id = p_id and week_id is not null) then raise exception 'semaine_cloturee'; end if;
  delete from invoices where id = p_id;
end $$;

-- ---------- API : suivi des commandes ----------
create or replace function public.order_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'suivi') then raise exception 'interdit'; end if;
  return json_build_object(
    'open', coalesce((select json_agg(invoice_json(i) order by i.created_at) from invoices i where not i.done), '[]'::json),
    'done', coalesce((select json_agg(x) from (select invoice_json(i) as x from invoices i
               where i.done and cardinality(i.statuses) > 0 order by i.done_at desc nulls last limit 40) d), '[]'::json));
end $$;

create or replace function public.order_set_status(p_token uuid, p_id bigint, p_status int) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'suivi') then raise exception 'interdit'; end if;
  update invoices set status = least(greatest(0, p_status), greatest(cardinality(statuses) - 1, 0)) where id = p_id and not done;
end $$;

-- Valide la commande : le solde (s'il y en a un) entre dans le CA de la semaine en cours
create or replace function public.order_complete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; i public.invoices;
begin
  a := actor(p_token);
  if not has_perm(a, 'suivi') then raise exception 'interdit'; end if;
  select * into i from invoices where id = p_id for update;
  if not found or i.done then raise exception 'deja_validee'; end if;
  update invoices set done = true, done_at = now(), status = greatest(cardinality(statuses) - 1, 0), paid = total where id = p_id;
  perform ca_attribute(p_id, i.total - i.paid, 'solde');
end $$;

-- ---------- API : charges ----------
create or replace function public.charge_list(p_token uuid, p_week bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not (has_perm(a, 'charges') or has_perm(a, 'comptabilite')) then raise exception 'interdit'; end if;
  return coalesce((select json_agg(json_build_object('id', c.id, 'label', c.label, 'category', c.category, 'amount', c.amount,
      'created_at', c.created_at, 'by', coalesce(nullif(m.full_name, ''), m.username)) order by c.created_at desc)
    from charges c left join members m on m.id = c.created_by where c.week_id is not distinct from p_week), '[]'::json);
end $$;

create or replace function public.charge_add(p_token uuid, p_label text, p_category text, p_amount numeric) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'charges') then raise exception 'interdit'; end if;
  if coalesce(trim(p_label), '') = '' then raise exception 'libelle_requis'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'montant_invalide'; end if;
  insert into charges (label, category, amount, created_by) values (trim(p_label), coalesce(trim(p_category), ''), p_amount, a.id);
end $$;

create or replace function public.charge_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'charges') then raise exception 'interdit'; end if;
  delete from charges where id = p_id and week_id is null;
end $$;

-- ---------- API : salaires et comptabilite ----------
create or replace function public.pay_staff(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not (has_perm(a, 'salaires') or has_perm(a, 'facturation') or has_perm(a, 'comptabilite')) then raise exception 'interdit'; end if;
  return coalesce((select json_agg(json_build_object('id', m.id, 'name', coalesce(nullif(m.full_name, ''), m.username),
      'username', m.username, 'role', m.role, 'social_score', m.social_score, 'salaried', m.salaried) order by m.full_name, m.username)
    from members m where m.active), '[]'::json);
end $$;

create or replace function public.pay_set(p_token uuid, p_member bigint, p_score int, p_salaried boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  update members set social_score = greatest(0, coalesce(p_score, 0)), salaried = coalesce(p_salaried, true) where id = p_member;
end $$;

create or replace function public.compta_get(p_token uuid, p_week bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.members; w public.weeks;
begin
  a := actor(p_token);
  if not (has_perm(a, 'comptabilite') or has_perm(a, 'salaires')) then raise exception 'interdit'; end if;
  if p_week is null then return compta_compute(null) || jsonb_build_object('open', true); end if;
  select * into w from weeks where id = p_week;
  if not found then raise exception 'introuvable'; end if;
  return w.snapshot || jsonb_build_object('open', false, 'closed_at', w.closed_at, 'started_at', w.started_at);
end $$;

create or replace function public.week_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not (has_perm(a, 'comptabilite') or has_perm(a, 'salaires') or has_perm(a, 'facturation') or has_perm(a, 'charges')) then raise exception 'interdit'; end if;
  return coalesce((select json_agg(json_build_object('id', w.id, 'started_at', w.started_at, 'closed_at', w.closed_at,
      'ca', w.snapshot -> 'ca', 'net', w.snapshot -> 'net', 'invoices', w.snapshot -> 'invoices',
      'by', (select coalesce(nullif(full_name, ''), username) from members where id = w.closed_by)) order by w.closed_at desc)
    from weeks w), '[]'::json);
end $$;

-- Cloture de la semaine (patron) : archive tout ce qui est en cours
create or replace function public.compta_close(p_token uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; snap jsonb; wid bigint; start timestamptz;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  start := coalesce((select max(closed_at) from weeks), (setting('compta_start') #>> '{}')::timestamptz);
  snap := compta_compute(null);
  insert into weeks (started_at, closed_by, snapshot) values (start, a.id, snap) returning id into wid;
  update ca_entries set week_id = wid where week_id is null;
  update invoices set week_id = wid where week_id is null;
  update charges set week_id = wid where week_id is null;
  update sub_payments set week_id = wid
   where week_id is null and created_at >= coalesce((setting('compta_start') #>> '{}')::timestamptz, '-infinity');
  return wid;
end $$;

-- ---------- Abonnements : remise partenaire ----------
create or replace function public.sub_set_partner(p_token uuid, p_user bigint, p_partner bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  update public_users set partner_id = p_partner where id = p_user;
end $$;

create or replace function public.sub_activate_bouquet(p_token uuid, p_user bigint, p_bouquet text, p_period text, p_gift boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; weekly numeric; days int; weeks int; off numeric; amount numeric; new_until timestamptz; pid bigint; d numeric := 0;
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
  select partner_id into pid from public_users where id = p_user;
  if not found then raise exception 'introuvable'; end if;
  if pid is not null then select coalesce(discount, 0) into d from partners where id = pid and active; d := coalesce(d, 0); end if;
  weekly := coalesce((setting('bouquet_prices') ->> p_bouquet)::numeric, 0);
  amount := case when coalesce(p_gift, false) then 0 else round(weekly * weeks * (1 - off) * (1 - d / 100)) end;
  insert into pub_subscriptions (user_id, bouquet, until) values (p_user, p_bouquet, now() + make_interval(days => days))
  on conflict (user_id, bouquet) do update
    set until = greatest(pub_subscriptions.until, now()) + make_interval(days => days)
  returning until into new_until;
  update public_users
     set suspended = false,
         wanted = array_remove(wanted, p_bouquet),
         sub_until = greatest(coalesce(sub_until, now()), new_until)
   where id = p_user;
  insert into sub_payments (user_id, member_id, weeks, months, period, bouquet, amount, gift, partner_id)
  values (p_user, a.id, weeks, null, p_period, p_bouquet, amount, coalesce(p_gift, false), pid);
end $$;

create or replace function public.sub_list(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  return json_build_object(
    'users', coalesce((select json_agg(json_build_object(
        'id', u.id, 'username', u.username, 'display_name', u.display_name, 'phone', u.phone,
        'sub_until', u.sub_until, 'suspended', u.suspended, 'created_at', u.created_at, 'wanted', to_json(u.wanted),
        'partner_id', u.partner_id,
        'subs', coalesce((select json_agg(json_build_object('bouquet', s.bouquet, 'until', s.until)) from pub_subscriptions s
                          where s.user_id = u.id and s.until > now()), '[]'::json),
        'paid', (select coalesce(sum(amount), 0) from sub_payments p where p.user_id = u.id)
      ) order by u.created_at desc) from public_users u), '[]'::json),
    'partners', coalesce((select json_agg(json_build_object('id', id, 'name', name, 'discount', discount) order by name)
                          from partners where active), '[]'::json),
    'week_revenue', (select coalesce(sum(amount), 0) from sub_payments where created_at >= date_trunc('week', now())),
    'total_revenue', (select coalesce(sum(amount), 0) from sub_payments),
    'prices', setting('bouquet_prices'),
    'price', setting('sub_week_price')
  );
end $$;

-- ---------- Portail partenaire (public, par code) ----------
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
      from invoices i where i.partner_id = p.id), '[]'::json));
end $$;

grant execute on function
  public.svc_list(uuid), public.svc_save(uuid, bigint, text, text, text, numeric, int, int, text[], boolean, int), public.svc_delete(uuid, bigint),
  public.partner_list(uuid), public.partner_save(uuid, bigint, text, numeric, text, text, boolean), public.partner_new_code(uuid, bigint),
  public.partner_delete(uuid, bigint),
  public.invoice_create(uuid, bigint, bigint, boolean, bigint, text, int), public.invoice_list(uuid, bigint), public.invoice_delete(uuid, bigint),
  public.order_list(uuid), public.order_set_status(uuid, bigint, int), public.order_complete(uuid, bigint),
  public.charge_list(uuid, bigint), public.charge_add(uuid, text, text, numeric), public.charge_delete(uuid, bigint),
  public.pay_staff(uuid), public.pay_set(uuid, bigint, int, boolean), public.compta_get(uuid, bigint), public.week_list(uuid),
  public.compta_close(uuid), public.sub_set_partner(uuid, bigint, bigint),
  public.sub_activate_bouquet(uuid, bigint, text, text, boolean), public.partner_portal(text)
  to anon, authenticated;

notify pgrst, 'reload schema';
