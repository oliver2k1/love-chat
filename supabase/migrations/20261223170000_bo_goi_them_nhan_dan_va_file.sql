-- Bỏ gọi thoại.
drop table public.call_signals;
drop function public.limit_signals();
delete from public.messages where kind = 'call';

-- Thêm nhãn dán và file.
alter table public.messages drop constraint messages_kind_check;
alter table public.messages drop constraint messages_check3; -- luật của tin 'call'
alter table public.messages
  add constraint messages_kind_check check (kind in ('text', 'heart', 'image', 'sticker', 'file')),
  add constraint messages_sticker_check check (kind <> 'sticker' or body ~ '^[a-z]{1,20}$'),
  -- file: <người gửi>/<người nhận>/<mã>.<đuôi>/<tên gốc>.<đuôi>. Ba phần đầu là đường dẫn trong kho "photos".
  -- Chỉ nhận tài liệu, không nhận file chạy được hay file nén.
  add constraint messages_file_check check (kind <> 'file' or (
    body like sender || '/' || recipient || '/%'
    and body ~ '^[^/]+/[^/]+/[0-9a-f-]{36}\.(pdf|docx|xlsx|pptx|txt|csv)/[^/[:cntrl:]]{1,150}\.\1$'));

update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'application/pdf', 'text/plain', 'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation']
where id = 'photos';
