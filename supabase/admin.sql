-- Etape : comptes admin
-- Supabase > SQL Editor > Run (apres compta.sql). Peut etre relance sans risque.
-- Un admin voit et peut tout (memes acces que le patron) mais n'est jamais salarie :
-- pas de salaire fixe, pas de prime, et exclu du partage "tout le monde".

alter table public.members add column if not exists is_admin boolean not null default false;
grant select (is_admin) on public.members to anon, authenticated;

-- Un admin n'est jamais salarie
update public.members set salaried = false where is_admin;

-- Profil : expose le flag admin
create or replace function public.member_json(m public.members) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', m.id, 'username', m.username, 'full_name', m.full_name, 'role', m.role, 'active', m.active,
    'admin', m.is_admin,
    'grade_id', m.grade_id,
    'grade', (select name from grades where id = m.grade_id),
    'perms', case
      when m.role = 'boss' then to_json(array['accueil','projets','tablette','chat','partenaires','facturation','suivi','charges','salaires','classement','comptabilite'])
      when m.grade_id is null then to_json(array['accueil','projets','chat'])
      else to_json(coalesce((select perms from grades where id = m.grade_id), '{}'::text[]))
    end
  )
$$;

-- Role : 'employee', 'boss' ou 'admin' (admin = acces patron, hors salaires)
create or replace function public.team_set(p_token uuid, p_member bigint, p_active boolean, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare v_actor public.members; v_target public.members;
begin
  select m.* into v_actor from member_sessions s join members m on m.id = s.member_id where s.token = p_token;
  if not found or v_actor.role <> 'boss' or not v_actor.active then raise exception 'interdit'; end if;
  -- Sur son propre compte : seulement basculer patron <-> admin (jamais se desactiver ni se retrograder)
  if v_actor.id = p_member and (p_role not in ('boss', 'admin') or not p_active) then raise exception 'interdit'; end if;
  if p_role not in ('employee', 'boss', 'admin') then raise exception 'role_invalide'; end if;
  select * into v_target from members where id = p_member;
  if not found then raise exception 'introuvable'; end if;
  update members set
    active = p_active,
    role = case when p_role = 'admin' then 'boss' else p_role end,
    is_admin = (p_role = 'admin'),
    salaried = case
      when p_role = 'admin' then false
      when v_target.is_admin then true   -- un ancien admin redevient salarie
      else salaried end
  where id = p_member;
end $$;

-- Liste des salaries : ajoute le flag admin
create or replace function public.pay_staff(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not (has_perm(a, 'salaires') or has_perm(a, 'facturation') or has_perm(a, 'comptabilite')) then raise exception 'interdit'; end if;
  return coalesce((select json_agg(json_build_object('id', m.id, 'name', coalesce(nullif(m.full_name, ''), m.username),
      'username', m.username, 'role', m.role, 'admin', m.is_admin, 'social_score', m.social_score, 'salaried', m.salaried)
      order by m.full_name, m.username)
    from members m where m.active), '[]'::json);
end $$;

-- Score / salarie : un admin reste toujours hors salaires
create or replace function public.pay_set(p_token uuid, p_member bigint, p_score int, p_salaried boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  update members set social_score = greatest(0, coalesce(p_score, 0)),
    salaried = case when is_admin then false else coalesce(p_salaried, true) end
  where id = p_member;
end $$;

notify pgrst, 'reload schema';
