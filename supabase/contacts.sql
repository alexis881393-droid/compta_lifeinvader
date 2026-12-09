-- ============================================================
--  Life Contacts (a lancer apres tablette.sql et tablette3.sql)
--  * Fiches contacts : employe + service + numero, gerees dans Tablette > Life Contacts (patron)
--  * Chat : une conversation par abonne de la tablette, reponses depuis la page Chat de la compta
--  * Pieces jointes dans le chat (relancer ce fichier si une version precedente est deja installee)
-- ============================================================

create table if not exists public.contact_cards (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.members(id) on delete cascade,
  service text not null default '',
  phone text not null default '',
  photo_url text,
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.contact_threads (
  id bigint generated always as identity primary key,
  user_id bigint not null unique references public.public_users(id) on delete cascade,
  last_at timestamptz not null default now(),
  user_seen_at timestamptz not null default now(),
  staff_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.contact_messages (
  id bigint generated always as identity primary key,
  thread_id bigint not null references public.contact_threads(id) on delete cascade,
  from_staff boolean not null default false,
  member_id bigint references public.members(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);
-- pieces jointes : [{url, name, type, size}] (fichiers du bucket media)
alter table public.contact_messages add column if not exists files jsonb not null default '[]'::jsonb;
create index if not exists contact_messages_thread_idx on public.contact_messages (thread_id, created_at);

alter table public.contact_cards enable row level security;
alter table public.contact_threads enable row level security;
alter table public.contact_messages enable row level security;
revoke all on public.contact_cards, public.contact_threads, public.contact_messages from anon, authenticated;

-- ---------- Helpers ----------
create or replace function public.contact_card_json(c public.contact_cards) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', c.id, 'member_id', c.member_id,
    'name', (select coalesce(nullif(trim(m.full_name), ''), m.username) from members m where m.id = c.member_id),
    'service', c.service, 'phone', c.phone, 'photo_url', c.photo_url, 'position', c.position, 'active', c.active)
$$;

create or replace function public.contact_msg_json(x public.contact_messages) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', x.id, 'from_staff', x.from_staff, 'body', x.body, 'files', x.files, 'created_at', x.created_at,
    'author', case when x.from_staff
      then (select coalesce(nullif(trim(m.full_name), ''), m.username) from members m where m.id = x.member_id) end)
$$;

create or replace function public.contact_clean(p_body text) returns text
language plpgsql immutable as $$
declare b text := trim(coalesce(p_body, ''));
begin
  if length(b) > 1000 then raise exception 'message_trop_long'; end if;
  return b;
end $$;

-- garde seulement des fichiers du stockage media du site, 6 max, champs connus
create or replace function public.contact_files(p_files jsonb) returns jsonb
language plpgsql immutable as $$
declare f jsonb; v_out jsonb := '[]'::jsonb;
begin
  if p_files is null or jsonb_typeof(p_files) <> 'array' then return v_out; end if;
  if jsonb_array_length(p_files) > 6 then raise exception 'trop_de_fichiers'; end if;
  for f in select * from jsonb_array_elements(p_files) loop
    if jsonb_typeof(f) <> 'object' or coalesce(f->>'url', '') !~ '^https://[^/]+/storage/v1/object/public/media/[^?#]+$' then
      raise exception 'fichier_invalide';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'url', f->>'url',
      'name', left(coalesce(nullif(trim(f->>'name'), ''), 'fichier'), 160),
      'type', left(coalesce(f->>'type', ''), 100),
      'size', case when coalesce(f->>'size', '') ~ '^[0-9]{1,12}$' then (f->>'size')::bigint else 0 end));
  end loop;
  return v_out;
end $$;

revoke execute on function public.contact_card_json(public.contact_cards), public.contact_msg_json(public.contact_messages),
  public.contact_clean(text), public.contact_files(jsonb) from public, anon, authenticated;

-- anciennes versions sans pieces jointes
drop function if exists public.pub_contact_send(uuid, text);
drop function if exists public.chat_send(uuid, bigint, text);

-- ---------- Tablette publique ----------
-- p_seen : la fenetre est ouverte, les reponses passent en lu
create or replace function public.pub_contacts(p_token uuid, p_seen boolean default false) returns json
language plpgsql security definer set search_path = public as $$
declare u public.public_users; t public.contact_threads;
begin
  u := pub_actor(p_token);
  select * into t from contact_threads where user_id = u.id;
  if found and p_seen then
    update contact_threads set user_seen_at = now() where id = t.id;
  end if;
  return json_build_object(
    'cards', coalesce((select json_agg(json_build_object(
        'id', c.id, 'name', coalesce(nullif(trim(m.full_name), ''), m.username),
        'service', c.service, 'phone', c.phone, 'photo_url', c.photo_url) order by c.position, c.id)
      from contact_cards c join members m on m.id = c.member_id
      where c.active and m.active), '[]'::json),
    'messages', coalesce((select json_agg(contact_msg_json(x) order by x.created_at, x.id)
      from contact_messages x where x.id in (select id from contact_messages where thread_id = t.id order by created_at desc, id desc limit 200)), '[]'::json),
    'unread', case when t.id is null or p_seen then 0 else
      (select count(*) from contact_messages where thread_id = t.id and from_staff and created_at > t.user_seen_at) end);
end $$;

create or replace function public.pub_contact_send(p_token uuid, p_body text, p_files jsonb default '[]'::jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare u public.public_users; tid bigint; b text; fs jsonb; x public.contact_messages;
begin
  u := pub_actor(p_token);
  b := contact_clean(p_body);
  fs := contact_files(p_files);
  if b = '' and jsonb_array_length(fs) = 0 then raise exception 'message_vide'; end if;
  insert into contact_threads (user_id) values (u.id)
  on conflict (user_id) do update set last_at = now(), user_seen_at = now()
  returning id into tid;
  if (select count(*) from contact_messages where thread_id = tid and not from_staff and created_at > now() - interval '20 seconds') >= 5 then
    raise exception 'trop_vite';
  end if;
  insert into contact_messages (thread_id, body, files) values (tid, b, fs) returning * into x;
  return contact_msg_json(x);
end $$;

-- ---------- Compta : chat ----------
create or replace function public.chat_threads(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'chat') then raise exception 'interdit'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', t.id, 'last_at', t.last_at,
      'user', json_build_object('id', u.id, 'username', u.username, 'display_name', u.display_name,
                                'phone', u.phone, 'avatar_url', u.avatar_url),
      'last', (select contact_msg_json(x) from contact_messages x where x.thread_id = t.id order by x.created_at desc, x.id desc limit 1),
      'unread', (select count(*) from contact_messages x where x.thread_id = t.id and not x.from_staff and x.created_at > t.staff_seen_at)
    ) order by t.last_at desc)
    from contact_threads t join public_users u on u.id = t.user_id
    where exists (select 1 from contact_messages x where x.thread_id = t.id)), '[]'::json);
end $$;

create or replace function public.chat_unread(p_token uuid) returns int
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'chat') then return 0; end if;
  return (select count(*) from contact_messages x join contact_threads t on t.id = x.thread_id
          where not x.from_staff and x.created_at > t.staff_seen_at);
end $$;

create or replace function public.chat_messages(p_token uuid, p_thread bigint) returns json
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'chat') then raise exception 'interdit'; end if;
  update contact_threads set staff_seen_at = now() where id = p_thread;
  if not found then raise exception 'introuvable'; end if;
  return coalesce((select json_agg(contact_msg_json(x) order by x.created_at, x.id)
    from contact_messages x where x.id in (select id from contact_messages where thread_id = p_thread order by created_at desc, id desc limit 300)), '[]'::json);
end $$;

create or replace function public.chat_send(p_token uuid, p_thread bigint, p_body text, p_files jsonb default '[]'::jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare a public.members; b text; fs jsonb; x public.contact_messages;
begin
  a := actor(p_token);
  if not has_perm(a, 'chat') then raise exception 'interdit'; end if;
  b := contact_clean(p_body);
  fs := contact_files(p_files);
  if b = '' and jsonb_array_length(fs) = 0 then raise exception 'message_vide'; end if;
  update contact_threads set last_at = now(), staff_seen_at = now() where id = p_thread;
  if not found then raise exception 'introuvable'; end if;
  insert into contact_messages (thread_id, from_staff, member_id, body, files) values (p_thread, true, a.id, b, fs) returning * into x;
  return contact_msg_json(x);
end $$;

-- ---------- Compta : fiches contacts ----------
create or replace function public.contact_card_list(p_token uuid) returns json
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if not has_perm(a, 'tablette') then raise exception 'interdit'; end if;
  return json_build_object(
    'cards', coalesce((select json_agg(contact_card_json(c) order by c.position, c.id) from contact_cards c), '[]'::json),
    'members', coalesce((select json_agg(json_build_object('id', m.id,
        'name', coalesce(nullif(trim(m.full_name), ''), m.username)) order by coalesce(nullif(trim(m.full_name), ''), m.username))
      from members m where m.active), '[]'::json));
end $$;

create or replace function public.contact_card_save(p_token uuid, p_id bigint, p_member bigint, p_service text, p_phone text,
  p_photo text, p_active boolean) returns bigint
language plpgsql security definer set search_path = public as $$
declare a public.members; rid bigint;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  if p_member is null or not exists (select 1 from members where id = p_member) then raise exception 'employe_requis'; end if;
  if p_id is null then
    insert into contact_cards (member_id, service, phone, photo_url, active, position)
    values (p_member, coalesce(trim(p_service), ''), coalesce(trim(p_phone), ''), nullif(trim(coalesce(p_photo, '')), ''),
            coalesce(p_active, true), coalesce((select max(position) + 1 from contact_cards), 0))
    returning id into rid;
  else
    update contact_cards set member_id = p_member, service = coalesce(trim(p_service), ''), phone = coalesce(trim(p_phone), ''),
      photo_url = nullif(trim(coalesce(p_photo, '')), ''), active = coalesce(p_active, true)
    where id = p_id returning id into rid;
    if rid is null then raise exception 'introuvable'; end if;
  end if;
  return rid;
end $$;

create or replace function public.contact_card_move(p_token uuid, p_id bigint, p_dir int) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members; ids bigint[]; i int; j int;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  select array_agg(id order by position, id) into ids from contact_cards;
  i := array_position(ids, p_id);
  if i is null then return; end if;
  j := i + sign(p_dir)::int;
  if j < 1 or j > array_length(ids, 1) then return; end if;
  ids[i] := ids[j]; ids[j] := p_id;
  update contact_cards c set position = k.pos from (select v as id, n as pos from unnest(ids) with ordinality as u(v, n)) k where c.id = k.id;
end $$;

create or replace function public.contact_card_delete(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a public.members;
begin
  a := actor(p_token);
  if a.role <> 'boss' then raise exception 'interdit'; end if;
  delete from contact_cards where id = p_id;
end $$;

grant execute on function
  public.pub_contacts(uuid, boolean), public.pub_contact_send(uuid, text, jsonb),
  public.chat_threads(uuid), public.chat_unread(uuid), public.chat_messages(uuid, bigint), public.chat_send(uuid, bigint, text, jsonb),
  public.contact_card_list(uuid), public.contact_card_save(uuid, bigint, bigint, text, text, text, boolean),
  public.contact_card_move(uuid, bigint, int), public.contact_card_delete(uuid, bigint)
  to anon, authenticated;

notify pgrst, 'reload schema';
