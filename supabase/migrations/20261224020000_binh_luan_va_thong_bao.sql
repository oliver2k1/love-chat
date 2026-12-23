-- Bình luận. Chỉ có hai tầng: trả lời một câu trả lời thì vẫn nằm dưới bình luận gốc (parent),
-- còn reply_to giữ người được trả lời.
create table public.comments (
  id bigint generated always as identity primary key,
  post bigint not null references public.posts on delete cascade,
  author uuid not null default auth.uid() references public.profiles on delete cascade,
  parent bigint,
  reply_to uuid references public.profiles on delete set null,
  body text not null check (char_length(body) <= 1000 and btrim(body) <> ''),
  created_at timestamptz not null default now(),
  unique (id, post),
  foreign key (parent, post) references public.comments (id, post) on delete cascade
);
create index on public.comments (post, id desc);
create index on public.comments (parent, post);
create index on public.comments (author, created_at);
create index on public.comments (reply_to);

alter table public.reports add column comment bigint references public.comments on delete set null;
create index on public.reports (comment);
grant insert (comment) on public.reports to authenticated;

-- Xem được khi không ai chặn ai: giữa mình, chủ bài, người bình luận và người viết bình luận gốc.
create function public.can_see_comment(comment bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.comments c
    join public.posts p on p.id = c.post
    left join public.comments r on r.id = c.parent
    where c.id = can_see_comment.comment
      and public.can_message(c.author) and public.can_message(p.author)
      and (r.id is null or public.can_message(r.author))
      and not exists (
        select 1 from public.blocks b
        where (b.blocker = p.author and b.blocked in (c.author, r.author))
           or (b.blocked = p.author and b.blocker in (c.author, r.author))))
$$;

create function public.prepare_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target public.comments;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.author::text, 3));
  if (select count(*) from public.comments where author = new.author and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'too_fast';
  end if;
  if new.parent is not null then
    select * into target from public.comments where id = new.parent and post = new.post;
    if target.id is null or not public.can_see_comment(target.id) then raise exception 'comment_gone'; end if;
    new.parent := coalesce(target.parent, target.id);
    new.reply_to := target.author;
  end if;
  return new;
end $$;
create trigger prepare_comment before insert on public.comments for each row execute function public.prepare_comment();

alter table public.comments enable row level security;
revoke all on public.comments from anon, authenticated;
grant select, delete, insert (post, parent, body) on public.comments to authenticated;
create policy "xem bình luận" on public.comments for select to authenticated using (public.can_see_comment(id));
create policy "bình luận bài xem được" on public.comments for insert to authenticated
  with check (author = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post));
create policy "xóa bình luận của mình hoặc dưới bài mình" on public.comments for delete to authenticated
  using (author = (select auth.uid()) or exists (select 1 from public.posts p where p.id = post and p.author = (select auth.uid())));

-- 20 bình luận gốc mỗi lần, mới nhất trước, kèm mọi câu trả lời.
-- shortcut: máy chủ trả tối đa 1000 dòng một lần, cần chia trang cho câu trả lời nếu có bài vượt mức đó.
create function public.get_comments(post bigint, before bigint default null) returns table (
  id bigint, parent bigint, body text, created_at timestamptz, author uuid, name text, avatar text, reply_name text)
language sql stable security definer set search_path = '' as $$
  with roots as (
    select c.id from public.comments c
    where c.post = get_comments.post and c.parent is null and (before is null or c.id < before) and public.can_see_comment(c.id)
    order by c.id desc limit 20)
  select c.id, c.parent, c.body, c.created_at, a.id, a.name, a.avatar, t.name
  from public.comments c
  join public.profiles a on a.id = c.author
  left join public.profiles t on t.id = c.reply_to and public.can_message(t.id)
  where (c.id in (select r.id from roots r) or c.parent in (select r.id from roots r)) and public.can_see_comment(c.id)
  order by coalesce(c.parent, c.id) desc, c.id
$$;

-- Thông báo. Tin nhắn chưa đọc không nằm ở đây vì my_chats() đã có.
create table public.notifications (
  id bigint generated always as identity primary key,
  person uuid not null references public.profiles on delete cascade,
  actor uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('friend_request', 'friend_accept', 'like', 'comment', 'reply')),
  post bigint references public.posts on delete cascade,
  comment bigint references public.comments on delete cascade,
  friendship bigint references public.friendships on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on public.notifications (person, id desc);
create index on public.notifications (actor);
create index on public.notifications (comment);
create index on public.notifications (friendship);
-- Bỏ tim rồi thả lại không báo thêm lần nữa.
create unique index notifications_like on public.notifications (post, actor) where kind = 'like';
create index on public.notifications (post);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated; -- tin tức thời cần quyền này
create policy "thông báo của mình" on public.notifications for select to authenticated using (person = (select auth.uid()));

create function public.notify_like() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (person, actor, kind, post)
  select p.author, new.person, 'like', p.id from public.posts p where p.id = new.post and p.author <> new.person
  on conflict do nothing;
  return null;
end $$;
create trigger notify_like after insert on public.post_likes for each row execute function public.notify_like();

create function public.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.reply_to <> new.author then
    insert into public.notifications (person, actor, kind, post, comment) values (new.reply_to, new.author, 'reply', new.post, new.id);
  end if;
  insert into public.notifications (person, actor, kind, post, comment)
  select p.author, new.author, 'comment', new.post, new.id from public.posts p
  where p.id = new.post and p.author <> new.author and p.author is distinct from new.reply_to;
  return null;
end $$;
create trigger notify_comment after insert on public.comments for each row execute function public.notify_comment();

create function public.notify_friendship() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (person, actor, kind, friendship) values (new.addressee, new.requester, 'friend_request', new.id);
  elsif new.accepted and not old.accepted then
    insert into public.notifications (person, actor, kind, friendship) values (new.requester, new.addressee, 'friend_accept', new.id);
  end if;
  return null;
end $$;
create trigger notify_friendship after insert or update on public.friendships for each row execute function public.notify_friendship();

-- Bỏ qua người đã chặn nhau, lượt tim đã rút và bình luận không còn xem được.
create function public.my_notifications() returns table (
  id bigint, kind text, post bigint, excerpt text, created_at timestamptz, unread boolean, actor uuid, name text, avatar text)
language sql stable security definer set search_path = '' as $$
  select n.id, n.kind, n.post, left(coalesce(c.body, p.body, ''), 100), n.created_at, n.read_at is null, a.id, a.name, a.avatar
  from public.notifications n
  join public.profiles a on a.id = n.actor
  left join public.posts p on p.id = n.post
  left join public.comments c on c.id = n.comment
  where n.person = auth.uid() and public.can_message(n.actor)
    and (n.kind <> 'like' or exists (select 1 from public.post_likes l where l.post = n.post and l.person = n.actor))
    and (n.comment is null or public.can_see_comment(n.comment))
  order by n.id desc limit 50
$$;

create function public.mark_notifications_read(upto bigint) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where person = auth.uid() and id <= upto and read_at is null
$$;

-- Thêm số bình luận. Đổi kiểu trả về thì phải tạo lại hàm.
drop function public.get_posts(uuid, bigint);
create function public.get_posts(peer uuid, before bigint default null) returns table (
  id bigint, body text, photos text[], created_at timestamptz, likes bigint, liked boolean, comments bigint)
language sql stable set search_path = '' as $$
  select p.id, p.body, p.photos, p.created_at,
    (select count(*) from public.post_likes l where l.post = p.id),
    exists (select 1 from public.post_likes l where l.post = p.id and l.person = (select auth.uid())),
    (select count(*) from public.comments c where c.post = p.id)
  from public.posts p where p.author = peer and (before is null or p.id < before)
  order by p.id desc limit 10
$$;

-- Có only thì chỉ trả về bài đó (mở từ thông báo), kể cả khi tác giả không phải bạn bè.
drop function public.get_feed(bigint);
create function public.get_feed(before bigint default null, only_post bigint default null) returns table (
  id bigint, body text, photos text[], created_at timestamptz, likes bigint, liked boolean, comments bigint, author uuid, name text, avatar text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.body, p.photos, p.created_at,
    (select count(*) from public.post_likes l where l.post = p.id),
    exists (select 1 from public.post_likes l where l.post = p.id and l.person = auth.uid()),
    (select count(*) from public.comments c where c.post = p.id and public.can_see_comment(c.id)),
    a.id, a.name, a.avatar
  from public.posts p join public.profiles a on a.id = p.author
  where (before is null or p.id < before)
    and (p.id = only_post or (only_post is null and p.author in (
      select auth.uid()
      union all select case when f.requester = auth.uid() then f.addressee else f.requester end
      from public.friendships f where f.accepted and auth.uid() in (f.requester, f.addressee))))
    and public.can_message(p.author)
  order by p.id desc limit 10
$$;

revoke execute on function public.can_see_comment, public.prepare_comment, public.get_comments, public.notify_like, public.notify_comment,
  public.notify_friendship, public.my_notifications, public.mark_notifications_read, public.get_posts, public.get_feed from public, anon, authenticated;
grant execute on function public.can_see_comment, public.get_comments, public.my_notifications, public.mark_notifications_read,
  public.get_posts, public.get_feed to authenticated;

alter publication supabase_realtime add table public.notifications;
