-- ============================================================
--  Avantages partenaires (a lancer apres schema.sql et projects.sql)
--  Avantages obtenus avec les partenariats en ville : pour les employes, l'entreprise ou les deux.
--  Lecture : tous les employes actifs. Modification : patron.
-- ============================================================

create table if not exists public.perks (
  id bigint generated always as identity primary key,
  partner text not null,
  logo_url text,
  title text not null,
  details text not null default '',
  audience text not null default 'tous' check (audience in ('employes', 'entreprise', 'tous')),
  category text not null default '',
  code text not null default '',
  contact text not null default '',
  address text not null default '',
  color text not null default '#e3121a',
  active boolean not null default true,
  position int not null default 0,
  created_by bigint references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.perks enable row level security;
revoke all on public.perks from anon, authenticated;

create or replace function public.perk_list(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  return coalesce((select json_agg(json_build_object(
      'id', p.id, 'partner', p.partner, 'logo_url', p.logo_url, 'title', p.title, 'details', p.details,
      'audience', p.audience, 'category', p.category, 'code', p.code, 'contact', p.contact, 'address', p.address,
      'color', p.color, 'active', p.active, 'created_at', p.created_at) order by p.position, p.id)
    from perks p where p.active or a.role = 'boss'), '[]'::json);
end $$;

create or replace function public.perk_save(p_token uuid, p_id bigint, p_partner text, p_logo text, p_title text, p_details text,
  p_audience text, p_category text, p_code text, p_contact text, p_address text, p_color text, p_active boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint; v_color text;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  if coalesce(trim(p_partner), '') = '' or coalesce(trim(p_title), '') = '' then raise exception 'partenaire_et_avantage_requis'; end if;
  if coalesce(p_audience, '') not in ('employes', 'entreprise', 'tous') then raise exception 'public_invalide'; end if;
  v_color := case when coalesce(p_color, '') ~ '^#[0-9a-fA-F]{6}$' then lower(p_color) else '#e3121a' end;
  if p_id is null then
    insert into perks (partner, logo_url, title, details, audience, category, code, contact, address, color, active, position, created_by)
    values (trim(p_partner), nullif(trim(coalesce(p_logo, '')), ''), trim(p_title), coalesce(trim(p_details), ''), p_audience,
            coalesce(trim(p_category), ''), coalesce(trim(p_code), ''), coalesce(trim(p_contact), ''), coalesce(trim(p_address), ''),
            v_color, coalesce(p_active, true), coalesce((select max(position) + 1 from perks), 0), a.id)
    returning id into rid;
  else
    update perks set partner = trim(p_partner), logo_url = nullif(trim(coalesce(p_logo, '')), ''), title = trim(p_title),
      details = coalesce(trim(p_details), ''), audience = p_audience, category = coalesce(trim(p_category), ''),
      code = coalesce(trim(p_code), ''), contact = coalesce(trim(p_contact), ''), address = coalesce(trim(p_address), ''),
      color = v_color, active = coalesce(p_active, true)
    where id = p_id returning id into rid;
    if rid is null then raise exception 'introuvable'; end if;
  end if;
  return rid;
end $$;

create or replace function public.perk_move(p_token uuid, p_id bigint, p_dir int) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; ids bigint[]; i int; j int;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  select array_agg(id order by position, id) into ids from perks;
  i := array_position(ids, p_id);
  if i is null then return; end if;
  j := i + sign(p_dir)::int;
  if j < 1 or j > array_length(ids, 1) then return; end if;
  ids[i] := ids[j]; ids[j] := p_id;
  update perks p set position = k.pos from (select v as id, n as pos from unnest(ids) with ordinality as u(v, n)) k where p.id = k.id;
end $$;

create or replace function public.perk_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  delete from perks where id = p_id;
end $$;

grant execute on function
  public.perk_list(uuid),
  public.perk_save(uuid, bigint, text, text, text, text, text, text, text, text, text, text, boolean),
  public.perk_move(uuid, bigint, int), public.perk_delete(uuid, bigint)
  to anon, authenticated;

notify pgrst, 'reload schema';
