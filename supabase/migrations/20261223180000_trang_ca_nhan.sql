-- Trang cá nhân: thông tin tự điền, không bắt buộc.
grant execute on function public.min_age() to authenticated; -- luật năm sinh bên dưới cần gọi
alter table public.profiles
  add column bio text not null default '' check (char_length(bio) <= 300),
  add column gender text not null default '' check (gender in ('', 'nam', 'nu', 'khac')),
  add column birth_year int check (birth_year between 1900 and extract(year from now()) - public.min_age()),
  add column city text not null default '' check (char_length(city) <= 60),
  add column job text not null default '' check (char_length(job) <= 60),
  add column hobbies text not null default '' check (char_length(hobbies) <= 200);
grant update (bio, gender, birth_year, city, job, hobbies) on public.profiles to authenticated;

-- Người đã đăng nhập xem được, trừ khi một trong hai bên chặn nhau.
create function public.get_profile(peer uuid) returns table (
  id uuid, name text, bio text, gender text, birth_year int, city text, job text, hobbies text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.bio, p.gender, p.birth_year, p.city, p.job, p.hobbies
  from public.profiles p where p.id = peer and public.can_message(peer)
$$;
revoke execute on function public.get_profile from public, anon;
grant execute on function public.get_profile to authenticated;
