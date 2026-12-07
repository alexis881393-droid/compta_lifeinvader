-- Etape 3 : le pseudo est lu depuis les metadonnees d'inscription (a coller dans SQL Editor > Run)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists (select 1 from profiles) into first_user;
  insert into profiles (id, email, username, full_name, role, active)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when first_user then 'boss' else 'employee' end,
    first_user
  );
  return new;
end $$;
