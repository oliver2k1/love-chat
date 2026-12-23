# Love Chat

Web nhắn tin và gọi thoại giữa hai người, dành cho người từ 18 tuổi. Giao diện viết bằng React + Vite. Supabase lo đăng nhập, dữ liệu, kho ảnh và tin tức thời. Cuộc gọi dùng WebRTC, tính năng gọi có sẵn trong trình duyệt.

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
4. Tạo tài khoản Metered và một TURN credential (trạm chuyển tiếp cuộc gọi; gói miễn phí 500 MB/tháng, không cần thẻ), rồi chạy:
   `npx supabase secrets set METERED_APP=... METERED_API_KEY=...` và `npx supabase functions deploy turn`. `METERED_APP` là phần đứng trước `.metered.live`.
   Thiếu bước này, cuộc gọi vẫn chạy nhưng sẽ hỏng ở một số mạng, nhất là 4G.
5. Đưa repo lên Vercel, điền các biến trong `.env.example`.
6. Điền email liên hệ vào `public/quyen-rieng-tu.html`, chỗ `[EMAIL LIÊN HỆ]`.
7. Nếu muốn đăng nhập Google: bật trong Supabase, rồi đặt `VITE_GOOGLE_LOGIN=1`.

Trước khi mở cho công chúng ở Việt Nam, hỏi luật sư về Nghị định 147/2024/NĐ-CP: thủ tục thông báo hoặc cấp phép mạng xã hội, và xác thực số điện thoại người dùng. App chưa có xác thực số điện thoại.

## Cần biết

- Tuổi tối thiểu nằm ở hàm `min_age()` trong `supabase/migrations`. Tuổi do người dùng tự khai.
- Báo cáo vi phạm nằm trong bảng `reports`, xem ở trang quản lý Supabase. Chưa có trang quản trị riêng.
- Mỗi người nhắn tối đa 30 tin một phút và 20 người lạ một ngày. Chỉ gọi được cho người đã từng nhắn cho mình.
- Cuộc gọi chỉ đổ chuông khi người kia đang mở web.
- Không mã hóa đầu cuối.
