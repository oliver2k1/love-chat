-- Tên không đổi được sau khi đăng ký.
revoke update (name) on public.profiles from authenticated;

alter table public.profiles
  add column avatar text not null default '',
  add column cover text not null default '',
  add constraint profiles_avatar_check check (avatar = '' or avatar ~ ('^' || id || '/[0-9a-f-]{36}\.jpg$')),
  add constraint profiles_cover_check check (cover = '' or cover ~ ('^' || id || '/[0-9a-f-]{36}\.jpg$'));
grant update (avatar, cover) on public.profiles to authenticated;

create table public.posts (
  id bigint generated always as identity primary key,
  author uuid not null references public.profiles on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  photos text[] not null default '{}' check (cardinality(photos) <= 4 and array_position(photos, null) is null),
  created_at timestamptz not null default now(),
  check (btrim(body) <> '' or cardinality(photos) > 0),
  check (array_to_string(photos, ',') ~ ('^(' || author || '/[0-9a-f-]{36}\.jpg(,|$))*$'))
);
create index on public.posts (author, id desc);

create table public.post_likes (
  post bigint not null references public.posts on delete cascade,
  person uuid not null default auth.uid() references public.profiles on delete cascade,
  primary key (post, person)
);
create index on public.post_likes (person);

create table public.albums (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (id, owner)
);
create index on public.albums (owner);

create table public.album_photos (
  id bigint generated always as identity primary key,
  album bigint not null,
  owner uuid not null default auth.uid(),
  path text not null,
  created_at timestamptz not null default now(),
  -- ảnh chỉ thêm được vào album của chính mình
  foreign key (album, owner) references public.albums (id, owner) on delete cascade,
  check (path ~ ('^' || owner || '/[0-9a-f-]{36}\.jpg$'))
);
create index on public.album_photos (album, owner);

alter table public.reports add column post bigint references public.posts on delete set null;
create index on public.reports (post);
grant insert (post) on public.reports to authenticated;

alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.albums enable row level security;
alter table public.album_photos enable row level security;
revoke all on public.posts, public.post_likes, public.albums, public.album_photos from anon, authenticated;
grant select, delete, insert (author, body, photos) on public.posts to authenticated;
grant select, delete, insert (post) on public.post_likes to authenticated;
grant select, delete, insert (name) on public.albums to authenticated;
grant select, delete, insert (album, path) on public.album_photos to authenticated;

-- Ai đã đăng nhập cũng xem được, trừ khi hai bên chặn nhau (can_message lo cả hai điều này).
create policy "xem bài đăng" on public.posts for select to authenticated using (public.can_message(author));
create policy "tự đăng bài" on public.posts for insert to authenticated with check (author = (select auth.uid()));
create policy "tự xóa bài" on public.posts for delete to authenticated using (author = (select auth.uid()));
create policy "xem lượt tim" on public.post_likes for select to authenticated using (exists (select 1 from public.posts p where p.id = post));
create policy "thả tim bài xem được" on public.post_likes for insert to authenticated
  with check (person = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post));
create policy "bỏ tim của mình" on public.post_likes for delete to authenticated using (person = (select auth.uid()));
create policy "xem album" on public.albums for select to authenticated using (public.can_message(owner));
create policy "tự tạo album" on public.albums for insert to authenticated with check (owner = (select auth.uid()));
create policy "tự xóa album" on public.albums for delete to authenticated using (owner = (select auth.uid()));
create policy "xem ảnh album" on public.album_photos for select to authenticated using (public.can_message(owner));
create policy "tự thêm ảnh album" on public.album_photos for insert to authenticated with check (owner = (select auth.uid()));
create policy "tự xóa ảnh album" on public.album_photos for delete to authenticated using (owner = (select auth.uid()));

create function public.limit_posts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.author::text, 1));
  if (select count(*) from public.posts where author = new.author and created_at > now() - interval '1 day') >= 30 then
    raise exception 'too_many_posts';
  end if;
  return new;
end $$;
create trigger limit_posts before insert on public.posts for each row execute function public.limit_posts();

create function public.get_posts(peer uuid, before bigint default null) returns table (
  id bigint, body text, photos text[], created_at timestamptz, likes bigint, liked boolean)
language sql stable set search_path = '' as $$
  select p.id, p.body, p.photos, p.created_at,
    (select count(*) from public.post_likes l where l.post = p.id),
    exists (select 1 from public.post_likes l where l.post = p.id and l.person = (select auth.uid()))
  from public.posts p where p.author = peer and (before is null or p.id < before)
  order by p.id desc limit 10
$$;

-- Thêm ảnh đại diện vào kết quả của ba hàm cũ. Đổi kiểu trả về thì phải tạo lại hàm.
drop function public.get_profile(uuid);
create function public.get_profile(peer uuid) returns table (
  id uuid, name text, bio text, gender text, birth_year int, city text, job text, hobbies text, avatar text, cover text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.bio, p.gender, p.birth_year, p.city, p.job, p.hobbies, p.avatar, p.cover
  from public.profiles p where p.id = peer and public.can_message(peer)
$$;

drop function public.search_people(text);
create function public.search_people(q text) returns table (id uuid, name text, avatar text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.avatar from public.profiles p
  where char_length(btrim(q)) >= 2
    and strpos(lower(extensions.unaccent(p.name)), lower(extensions.unaccent(btrim(q)))) > 0
    and p.id <> auth.uid() and public.can_message(p.id)
  order by char_length(p.name), p.name limit 20
$$;

drop function public.my_chats();
create function public.my_chats() returns table (
  id uuid, name text, avatar text, blocked boolean, unread bigint, last_id bigint, kind text, body text, mine boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with m as (
    select *, case when sender = auth.uid() then recipient else sender end as peer
    from public.messages where auth.uid() in (sender, recipient)
  ), last as (select distinct on (peer) * from m order by peer, id desc)
  select p.id, p.name, p.avatar,
    exists (select 1 from public.blocks b where b.blocker = auth.uid() and b.blocked = p.id),
    (select count(*) from m where m.peer = p.id and m.recipient = auth.uid() and m.read_at is null),
    last.id, last.kind, last.body, last.sender = auth.uid(), last.created_at
  from last join public.profiles p on p.id = last.peer
  order by last.id desc
$$;

-- Tối đa 300 ảnh mỗi người, để một người không dùng hết kho.
create function public.can_add_photo() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 300 from storage.objects where bucket_id = 'profile' and name like auth.uid() || '/%'
$$;

revoke execute on function public.limit_posts, public.get_posts, public.get_profile, public.search_people, public.my_chats, public.can_add_photo from public, anon;
revoke execute on function public.limit_posts from authenticated;
grant execute on function public.get_posts, public.get_profile, public.search_people, public.my_chats, public.can_add_photo to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile', 'profile', false, 5242880, array['image/jpeg']);
create policy "xem ảnh trang cá nhân" on storage.objects for select to authenticated
  using (bucket_id = 'profile' and name ~ '^[0-9a-f-]{36}/' and public.can_message(((storage.foldername(name))[1])::uuid));
create policy "tự đăng ảnh trang cá nhân" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile' and name ~ ('^' || (select auth.uid()) || '/[0-9a-f-]{36}\.jpg$') and public.can_add_photo());
create policy "tự xóa ảnh trang cá nhân" on storage.objects for delete to authenticated
  using (bucket_id = 'profile' and (storage.foldername(name))[1] = (select auth.uid())::text);
