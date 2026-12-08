-- Etape 8 : suppression d'un compte de l'equipe (patron uniquement)
-- Supabase > SQL Editor > Run. Peut etre relance sans risque.
-- Les projets, publications et paiements encaisses sont conserves (auteur vide),
-- ses sessions et ses acces aux projets sont supprimes.

create or replace function public.team_delete(p_token uuid, p_member bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  select m.* into a from member_sessions s join members m on m.id = s.member_id where s.token = p_token;
  if not found or a.role <> 'boss' or not a.active then raise exception 'interdit'; end if;
  if a.id = p_member then raise exception 'soi_meme'; end if;
  delete from members where id = p_member;
end $$;

grant execute on function public.team_delete(uuid, bigint) to anon, authenticated;

-- recharge la liste des fonctions de l'API
notify pgrst, 'reload schema';
