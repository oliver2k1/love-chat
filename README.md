# Love Chat

Web nhắn tin giữa hai người, gửi được nhãn dán, ảnh và file nhẹ, dành cho người từ 18 tuổi. Giao diện viết bằng React + Vite. Supabase lo đăng nhập, dữ liệu, kho ảnh và tin tức thời.

## Chạy trên máy

Cần Node 22 và Docker.

```sh
npm install
npx supabase start          # in ra địa chỉ và khóa publishable
cp .env.example .env.local  # điền hai giá trị đó vào
npm run dev
npm run test:security       # kiểm tra người ngoài không đọc được tin
npm run build
```

## Đưa lên mạng

1. Tạo dự án Supabase, rồi chạy `npx supabase link` và `npx supabase db push` để tạo bảng và quyền đọc.
2. Trong Supabase, mục Authentication: đặt Site URL là địa chỉ web, và mật khẩu tối thiểu 8 ký tự.
3. Cài dịch vụ gửi thư riêng (SMTP) trong Authentication. Thư có sẵn của Supabase không gửi được cho người ngoài nhóm quản trị, nên thiếu bước này thì người lạ không xác nhận được email và không lấy lại được mật khẩu.
4. Đưa repo lên Vercel, điền các biến trong `.env.example`.
5. Email liên hệ nằm ở cuối `public/quyen-rieng-tu.html`, đổi ở đó khi cần.
6. Nếu muốn đăng nhập Google: bật trong Supabase, rồi đặt `VITE_GOOGLE_LOGIN=1`.

Trước khi mở cho công chúng ở Việt Nam, hỏi luật sư về Nghị định 147/2024/NĐ-CP: thủ tục thông báo hoặc cấp phép mạng xã hội, và xác thực số điện thoại người dùng. App chưa có xác thực số điện thoại.

## Cần biết

- Tuổi tối thiểu nằm ở hàm `min_age()` trong `supabase/migrations`. Tuổi do người dùng tự khai.
- Báo cáo vi phạm nằm trong bảng `reports`, xem ở trang quản lý Supabase. Chưa có trang quản trị riêng.
- Mỗi người nhắn tối đa 30 tin một phút và 20 người lạ một ngày.
- File gửi được: PDF, Word, Excel, PowerPoint, TXT, CSV, tối đa 5 MB. File nén và file chạy được bị từ chối.
- Trang cá nhân, bài đăng và album: ai đã đăng nhập cũng xem được, trừ khi hai bên chặn nhau. Mỗi người tối đa 300 ảnh và 30 bài một ngày.
- Kết bạn: feed gồm bài của mình và bạn bè. Kết bạn không đổi quyền xem bài hay nhắn tin. Chặn thì tự hủy kết bạn. Mỗi người gửi tối đa 30 lời mời một ngày.
- Bình luận: ai xem được bài thì bình luận được, tối đa 20 bình luận một phút. Người viết và chủ bài xóa được. Xóa bình luận gốc thì xóa luôn các câu trả lời.
- Thông báo chỉ hiện khi đang mở web. Chưa có báo đẩy khi đã đóng web.
- Cài lên màn hình chính: khai báo ở `public/manifest.webmanifest`. Vẫn cần mạng để dùng.
- Tên hiển thị không đổi được sau khi đăng ký.
- Không mã hóa đầu cuối.
