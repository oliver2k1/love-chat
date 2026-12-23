create extension if not exists unaccent with schema extensions;

-- Tuổi tối thiểu: chỉ sửa ở đây.
create function public.min_age() returns int language sql immutable set search_path = '' as $$ select 18 $$;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);

create table public.blocks (
  blocker uuid not null references public.profiles on delete cascade,
  blocked uuid not null references public.profiles on delete cascade,
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

create table public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null references public.profiles on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('text', 'heart', 'image', 'call')),
  body text not null default '' check (char_length(body) <= 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender <> recipient),
  check (kind <> 'text' or btrim(body) <> ''),
  -- ảnh: đường dẫn trong kho "photos", phải nằm đúng thư mục người gửi/người nhận
  check (kind <> 'image' or body like sender || '/' || recipient || '/%'),
  -- cuộc gọi: số giây, 0 là cuộc gọi nhỡ
  check (kind <> 'call' or body ~ '^[0-9]{1,6}$')
);
create index on public.messages (sender, recipient, id desc);
create index on public.messages (recipient, sender, id desc);

create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid references public.profiles on delete set null,
  reported uuid references public.profiles on delete set null,
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  created_at timestamptz not null default now()
);

-- Tín hiệu bắt tay cho cuộc gọi (WebRTC). Chỉ sống vài phút.
create table public.call_signals (
  id bigint generated always as identity primary key,
  sender uuid not null references public.profiles on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  call_id uuid not null,
  kind text not null check (kind in ('offer', 'answer', 'end')),
  sdp text not null default '' check (char_length(sdp) <= 50000),
  created_at timestamptz not null default now(),
  check (sender <> recipient)
);
create index on public.call_signals (created_at);

-- security definer: người bị chặn không được đọc bảng blocks, nhưng luật vẫn phải biết.
create function public.can_message(peer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid())
     and exists (select 1 from public.profiles where id = peer)
     and not exists (
       select 1 from public.blocks
       where (blocker = auth.uid() and blocked = peer) or (blocker = peer and blocked = auth.uid()))
$$;

alter table public.profiles enable row level security;
alter table public.blocks enable row level security;
alter table public.messages enable row level security;
alter table public.reports enable row level security;
alter table public.call_signals enable row level security;

revoke all on public.profiles, public.blocks, public.messages, public.reports, public.call_signals from anon, authenticated;
grant select, update (name) on public.profiles to authenticated;
grant select, insert, delete on public.blocks to authenticated;
grant select, insert (sender, recipient, kind, body) on public.messages to authenticated;
grant insert (reporter, reported, reason) on public.reports to authenticated;
grant select, insert (sender, recipient, call_id, kind, sdp) on public.call_signals to authenticated;

create policy "xem hồ sơ của mình" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "sửa hồ sơ của mình" on public.profiles for update to authenticated using (id = (select auth.uid()));
create policy "danh sách chặn của mình" on public.blocks for all to authenticated
  using (blocker = (select auth.uid())) with check (blocker = (select auth.uid()));
create policy "chỉ người gửi và người nhận đọc" on public.messages for select to authenticated
  using ((select auth.uid()) in (sender, recipient));
create policy "gửi khi không bị chặn" on public.messages for insert to authenticated
  with check (sender = (select auth.uid()) and public.can_message(recipient));
create policy "gửi báo cáo" on public.reports for insert to authenticated with check (reporter = (select auth.uid()));
create policy "nhận tín hiệu gọi" on public.call_signals for select to authenticated using (recipient = (select auth.uid()));
create policy "gửi tín hiệu gọi" on public.call_signals for insert to authenticated
  with check (sender = (select auth.uid()) and public.can_message(recipient));

-- Chống quấy rối: 30 tin mỗi phút, và 20 người lạ mỗi ngày.
create function public.limit_messages() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.sender::text, 0));
  if (select count(*) from public.messages where sender = new.sender and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'too_fast';
  end if;
  if not exists (select 1 from public.messages
                 where (sender = new.sender and recipient = new.recipient) or (sender = new.recipient and recipient = new.sender))
     and (select count(*) from (
            select recipient from public.messages m where sender = new.sender
            group by recipient having min(created_at) > now() - interval '1 day'
              and not exists (select 1 from public.messages r where r.sender = m.recipient and r.recipient = new.sender)) s) >= 20 then
    raise exception 'too_many_strangers';
  end if;
  return new;
end $$;
create trigger limit_messages before insert on public.messages for each row execute function public.limit_messages();

create function public.limit_signals() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.call_signals where created_at < now() - interval '5 minutes';
  if (select count(*) from public.call_signals where sender = new.sender and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'too_fast';
  end if;
  -- chỉ gọi được cho người đã từng nhắn cho mình, để người lạ không đổ chuông lung tung
  if new.kind = 'offer' and not exists (select 1 from public.messages where sender = new.recipient and recipient = new.sender) then
    raise exception 'call_needs_reply';
  end if;
  return new;
end $$;
create trigger limit_signals before insert on public.call_signals for each row execute function public.limit_signals();

-- Ngày sinh chỉ dùng để kiểm tra tuổi, không lưu lại.
create function public.create_profile(name text, birth_date date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if birth_date is null or birth_date < date '1900-01-01'
     or birth_date + make_interval(years => public.min_age()) > (now() at time zone 'Asia/Ho_Chi_Minh')::date then
    raise exception 'too_young';
  end if;
  insert into public.profiles (id, name) values (auth.uid(), btrim(create_profile.name));
end $$;

create function public.search_people(q text) returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name from public.profiles p
  where char_length(btrim(q)) >= 2
    and strpos(lower(extensions.unaccent(p.name)), lower(extensions.unaccent(btrim(q)))) > 0
    and p.id <> auth.uid() and public.can_message(p.id)
  order by char_length(p.name), p.name limit 20
$$;

create function public.my_chats() returns table (
  id uuid, name text, blocked boolean, unread bigint, last_id bigint, kind text, body text, mine boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with m as (
    select *, case when sender = auth.uid() then recipient else sender end as peer
    from public.messages where auth.uid() in (sender, recipient)
  ), last as (select distinct on (peer) * from m order by peer, id desc)
  select p.id, p.name,
    exists (select 1 from public.blocks b where b.blocker = auth.uid() and b.blocked = p.id),
    (select count(*) from m where m.peer = p.id and m.recipient = auth.uid() and m.read_at is null),
    last.id, last.kind, last.body, last.sender = auth.uid(), last.created_at
  from last join public.profiles p on p.id = last.peer
  order by last.id desc
$$;

create function public.mark_read(peer uuid) returns void
language sql security definer set search_path = '' as $$
  update public.messages set read_at = now() where recipient = auth.uid() and sender = peer and read_at is null
$$;

create function public.delete_account() returns void
language sql security definer set search_path = '' as $$ delete from auth.users where id = auth.uid() $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.can_message, public.create_profile, public.search_people, public.my_chats,
  public.mark_read, public.delete_account to authenticated;

alter publication supabase_realtime add table public.messages, public.call_signals;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

create policy "xem ảnh trong cuộc trò chuyện của mình" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (select auth.uid())::text in ((storage.foldername(name))[1], (storage.foldername(name))[2]));
create policy "gửi ảnh khi không bị chặn" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$' and public.can_message(((storage.foldername(name))[2])::uuid));
create policy "xóa ảnh mình đã gửi" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
