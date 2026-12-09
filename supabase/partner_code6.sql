-- Codes partenaires sur 6 caracteres, sans prefixe LI- (a lancer apres compta.sql).
-- Alphabet sans caracteres ambigus (pas de 0/O, 1/I/L).
-- Les anciens codes LI-XXXX-XXXX sont remplaces : redonner le nouveau code aux partenaires concernes.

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
declare a public.members; rid bigint;
begin
  a := actor(p_token);
  if not has_perm(a, 'partenaires') then raise exception 'interdit'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'nom_requis'; end if;
  if p_id is null then
    insert into partners (name, code, discount, contact, note, active)
    values (trim(p_name), partner_gen_code(), least(100, greatest(0, coalesce(p_discount, 0))), coalesce(p_contact, ''), coalesce(p_note, ''), coalesce(p_active, true))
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

-- Conversion des anciens codes
do $$
declare r record;
begin
  for r in select id from partners where code like 'LI-%' loop
    update partners set code = partner_gen_code() where id = r.id;
  end loop;
end $$;

notify pgrst, 'reload schema';
