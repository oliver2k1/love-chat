-- Kết bạn: một dòng cho mỗi cặp, từ chối hoặc hủy thì xóa dòng.
-- Khóa chính là số, không phải cặp người: tin tức thời về việc xóa dòng gửi khóa chính cho mọi máy đang nghe.
create table public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null default auth.uid() references public.profiles on delete cascade,
  addressee uuid not null references public.profiles on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index on public.friendships (requester);
create index on public.friendships (addressee);

alter table public.friendships enable row level security;
revoke all on public.friendships from anon, authenticated;
grant select, delete, insert (addressee), update (accepted) on public.friendships to authenticated;

create policy "xem kết bạn của mình" on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester, addressee));
create policy "gửi lời mời khi không bị chặn" on public.friendships for insert to authenticated
  with check (requester = (select auth.uid()) and public.can_message(addressee));
create policy "người nhận đồng ý" on public.friendships for update to authenticated
  using (addressee = (select auth.uid())) with check (accepted);
create policy "từ chối, hủy lời mời, hủy kết bạn" on public.friendships for delete to authenticated
  using ((select auth.uid()) in (requester, addressee));

-- shortcut: lời mời đã xóa không được tính, cần đếm riêng nếu có người gửi đi gửi lại để làm phiền (hiện dùng nút Chặn).
create function public.limit_friend_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.requester::text, 2));
  if (select count(*) from public.friendships where requester = new.requester and created_at > now() - interval '1 day') >= 30 then
    raise exception 'too_many_requests';
  end if;
  return new;
end $$;
create trigger limit_friend_requests before insert on public.friendships for each row execute function public.limit_friend_requests();

create function public.unfriend_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friendships
  where (requester = new.blocker and addressee = new.blocked) or (requester = new.blocked and addressee = new.blocker);
  return null;
end $$;
create trigger unfriend_on_block after insert on public.blocks for each row execute function public.unfriend_on_block();

-- Bạn bè và lời mời của mình. security definer vì bảng profiles chỉ cho đọc hồ sơ của chính mình.
create function public.my_friends() returns table (id uuid, name text, avatar text, friendship bigint, state text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.avatar, f.id,
    case when f.accepted then 'friend' when f.requester = auth.uid() then 'outgoing' else 'incoming' end
  from public.friendships f
  join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  where auth.uid() in (f.requester, f.addressee)
  order by p.name, p.id
$$;

-- Bài của mình và bạn bè, mới nhất trước.
create function public.get_feed(before bigint default null) returns table (
  id bigint, body text, photos text[], created_at timestamptz, likes bigint, liked boolean, author uuid, name text, avatar text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.body, p.photos, p.created_at,
    (select count(*) from public.post_likes l where l.post = p.id),
    exists (select 1 from public.post_likes l where l.post = p.id and l.person = auth.uid()),
    a.id, a.name, a.avatar
  from public.posts p join public.profiles a on a.id = p.author
  where (before is null or p.id < before)
    and p.author in (
      select auth.uid()
      union all select case when f.requester = auth.uid() then f.addressee else f.requester end
      from public.friendships f where f.accepted and auth.uid() in (f.requester, f.addressee))
    and public.can_message(p.author)
  order by p.id desc limit 10
$$;

revoke execute on function public.limit_friend_requests, public.unfriend_on_block, public.my_friends, public.get_feed from public, anon, authenticated;
grant execute on function public.my_friends, public.get_feed to authenticated;

alter publication supabase_realtime add table public.friendships;
