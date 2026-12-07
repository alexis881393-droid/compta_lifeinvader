-- Etape 2 : connexion par pseudo (a coller dans SQL Editor > Run)
alter table public.profiles add column if not exists username text;
create unique index if not exists profiles_username_key on public.profiles (lower(username));

-- Rattrape les comptes deja crees
update public.profiles set username = split_part(email, '@', 1) where username is null;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists (select 1 from profiles) into first_user;
  insert into profiles (id, email, username, full_name, role, active)
  values (
    new.id,
    new.email,
    split_part(new.email, '@', 1),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when first_user then 'boss' else 'employee' end,
    first_user
  );
  return new;
end $$;
