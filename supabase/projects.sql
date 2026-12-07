-- Etape 3 : outil Projets (a lancer APRES schema.sql). Peut etre relance sans risque.
-- Dans Supabase > SQL Editor > Run

create table if not exists public.projects (
  id bigint generated always as identity primary key,
  title text not null,
  cover_url text,
  created_by bigint references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.project_members (
  project_id bigint not null references public.projects(id) on delete cascade,
  member_id bigint not null references public.members(id) on delete cascade,
  primary key (project_id, member_id)
);

create table if not exists public.project_items (
  id bigint generated always as identity primary key,
  project_id bigint not null references public.projects(id) on delete cascade,
  parent_id bigint references public.project_items(id) on delete cascade,
  type text not null check (type in ('folder','text','image','file','link','task')),
  title text not null default '',
  content text not null default '',
  url text,
  done boolean not null default false,
  created_by bigint references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.projects        enable row level security;
alter table public.project_members enable row level security;
alter table public.project_items   enable row level security;
revoke all on public.projects, public.project_members, public.project_items from anon, authenticated;

-- Stockage des images / fichiers (public en lecture, envoi libre : serveur RP)
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;
drop policy if exists "media: envoi" on storage.objects;
create policy "media: envoi" on storage.objects for insert to anon, authenticated with check (bucket_id = 'media');
drop policy if exists "media: lecture" on storage.objects;
create policy "media: lecture" on storage.objects for select to anon, authenticated using (bucket_id = 'media');

-- Aides internes (non appelables depuis le site)
create or replace function public.actor(p_token uuid) returns public.members
language plpgsql security definer set search_path = public as $$
declare m public.members;
begin
  select mm.* into m from member_sessions s join members mm on mm.id = s.member_id
   where s.token = p_token and mm.active;
  if not found then raise exception 'interdit'; end if;
  return m;
end $$;

create or replace function public.can_access(a public.members, p_project bigint) returns boolean
language sql security definer stable set search_path = public as $$
  select a.role = 'boss' or exists (select 1 from project_members where project_id = p_project and member_id = a.id)
$$;
revoke execute on function public.actor(uuid) from public, anon, authenticated;
revoke execute on function public.can_access(public.members, bigint) from public, anon, authenticated;

-- API
create or replace function public.project_list(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  return coalesce((select json_agg(x order by x.created_at desc) from (
    select p.id, p.title, p.cover_url, p.created_at,
      (select count(*) from project_members pm where pm.project_id = p.id) as members_count,
      (select count(*) from project_items i where i.project_id = p.id) as items_count
    from projects p where can_access(a, p.id)) x), '[]'::json);
end $$;

create or replace function public.project_create(p_token uuid, p_title text, p_cover text) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; new_id bigint;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  insert into projects (title, cover_url, created_by) values (trim(p_title), p_cover, a.id) returning id into new_id;
  return new_id;
end $$;

create or replace function public.project_update(p_token uuid, p_id bigint, p_title text, p_cover text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  update projects set title = trim(p_title), cover_url = p_cover where id = p_id;
end $$;

create or replace function public.project_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  delete from projects where id = p_id;
end $$;

create or replace function public.project_members_set(p_token uuid, p_project bigint, p_members bigint[]) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  delete from project_members where project_id = p_project;
  insert into project_members (project_id, member_id)
    select p_project, m.id from members m where m.id = any(p_members) and m.active;
end $$;

create or replace function public.project_get(p_token uuid, p_project bigint) returns json
language plpgsql security definer set search_path = public as $$
declare a public.members; p public.projects;
begin
  a := actor(p_token);
  if not can_access(a, p_project) then raise exception 'interdit'; end if;
  select * into p from projects where id = p_project;
  if not found then raise exception 'introuvable'; end if;
  return json_build_object(
    'project', row_to_json(p),
    'members', coalesce((select json_agg(json_build_object('id', m.id, 'username', m.username, 'full_name', m.full_name))
                         from project_members pm join members m on m.id = pm.member_id where pm.project_id = p.id), '[]'::json),
    'items', coalesce((select json_agg(i order by i.created_at) from project_items i where i.project_id = p.id), '[]'::json)
  );
end $$;

create or replace function public.item_save(p_token uuid, p_project bigint, p_id bigint, p_parent bigint,
  p_type text, p_title text, p_content text, p_url text, p_done boolean) returns json
language plpgsql security definer set search_path = public as $$
declare a public.members; r public.project_items;
begin
  a := actor(p_token);
  if not can_access(a, p_project) then raise exception 'interdit'; end if;
  if p_id is null then
    if p_parent is not null and not exists (
      select 1 from project_items where id = p_parent and project_id = p_project and type = 'folder'
    ) then raise exception 'interdit'; end if;
    insert into project_items (project_id, parent_id, type, title, content, url, done, created_by)
    values (p_project, p_parent, p_type, coalesce(p_title, ''), coalesce(p_content, ''), p_url, coalesce(p_done, false), a.id)
    returning * into r;
  else
    update project_items set
      title = coalesce(p_title, title), content = coalesce(p_content, content),
      url = coalesce(p_url, url), done = coalesce(p_done, done)
    where id = p_id and project_id = p_project returning * into r;
    if not found then raise exception 'introuvable'; end if;
  end if;
  return row_to_json(r);
end $$;

create or replace function public.item_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; pid bigint;
begin
  a := actor(p_token);
  select project_id into pid from project_items where id = p_id;
  if not found then return; end if;
  if not can_access(a, pid) then raise exception 'interdit'; end if;
  delete from project_items where id = p_id;
end $$;

grant execute on function
  public.project_list(uuid), public.project_create(uuid, text, text), public.project_update(uuid, bigint, text, text),
  public.project_delete(uuid, bigint), public.project_members_set(uuid, bigint, bigint[]),
  public.project_get(uuid, bigint),
  public.item_save(uuid, bigint, bigint, bigint, text, text, text, text, boolean),
  public.item_delete(uuid, bigint)
to anon, authenticated;
