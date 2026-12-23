<div align="center">

# ZMAIL - Dịch vụ Email Ẩn Danh 24h

<p>
  <strong>Tiếng Việt</strong> | <a href="./README.en.md">English</a> | <a href="./README.zh-CN.md">简体中文</a>
</p>

<img src="frontend/public/favicon.svg" alt="ZMAIL Logo" width="110" height="110" />

<h3>Dịch vụ email tạm thời an toàn, nhanh gọn, bảo vệ quyền riêng tư chạy trên Cloudflare</h3>

<p>
  <a href="#tính-năng-nổi-bật"><strong>Tính năng</strong></a> •
  <a href="#triển-khai-nhanh"><strong>Triển khai</strong></a> •
  <a href="#phát-triển-cục-bộ"><strong>Phát triển cục bộ</strong></a> •
  <a href="#công-nghệ-sử-dụng"><strong>Công nghệ</strong></a> •
  <a href="#ghi-nhận-đóng-góp"><strong>Ghi nhận đóng góp</strong></a>
</p>

<p>
  <a href="https://github.com/blackcatxhan/zmail">
    <img src="https://img.shields.io/github/stars/blackcatxhan/zmail?style=social" alt="GitHub Stars" />
  </a>
  <a href="https://github.com/blackcatxhan/zmail/issues">
    <img src="https://img.shields.io/github/issues/blackcatxhan/zmail" alt="GitHub Issues" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License" />
  </a>
</p>

</div>

---

## Tính năng nổi bật

- **Đa ngôn ngữ (mặc định Tiếng Việt)**: Hỗ trợ đầy đủ Tiếng Việt, Tiếng Anh và Tiếng Trung giản thể, tự động lưu lựa chọn người dùng.
- **Tạo & mở lại hộp thư linh hoạt**:
  - Tạo nhanh địa chỉ ngẫu nhiên hoặc tùy chỉnh theo ý muốn, không cần đăng ký.
  - Tự động mở lại hộp thư đã tồn tại nếu còn hạn và hỗ trợ truy cập trực tiếp qua liên kết (`/m/<địa-chỉ>`).
  - **Lịch sử hộp thư gần đây**: Lưu tối đa 10 hộp thư còn hạn trên trình duyệt để chuyển đổi chỉ với 1 click.
  - **Gia hạn +24h** và đồng hồ đếm ngược thời gian còn lại theo thời gian thực.
- **Bảo vệ hộp thư & Chống spam**:
  - Tùy chọn khóa hộp thư bằng **mã PIN / mật khẩu** (băm SHA-256 theo từng hộp thư) kèm **chống brute-force** (tối đa 8 lần nhập sai / 10 phút).
  - **Rate Limiting theo IP** ngay trên Cloudflare Worker + D1 để bảo vệ hệ thống nhiều người dùng.
  - Cô lập nội dung email HTML trong `iframe` sandbox nhằm ngăn chặn XSS.
- **Tiện ích đọc thư & thông báo**:
  - **Tự động nhận diện mã OTP / mã xác minh** và sao chép chỉ với 1 click.
  - **Chuyển tiếp email** tự động tới nhiều địa chỉ đích (tối đa 5 email) và hỗ trợ **Webhook** (Discord, Telegram, JSON tùy chỉnh).
  - **Thông báo thư mới**: hiện số thư chưa đọc trên tiêu đề tab, chuông âm thanh và **Thông báo đẩy Desktop** (Browser Notification API).
  - **Tìm kiếm nhanh** theo người gửi / tiêu đề, chuyển chế độ **HTML / Văn bản thuần**, sao chép nội dung, tải tệp **`.eml`**, xem trước & tải tệp đính kèm.
  - **Mã QR** chia sẻ địa chỉ email nhanh trên điện thoại, **Chế độ Sáng / Tối (Dark Mode)** và **Phím tắt** (`R`, `C`, `N`, `/`, `Esc`, `?`).

---

## Triển khai nhanh

ZMAIL gồm 2 phần tách biệt: **Frontend** (Cloudflare Pages) và **Worker Backend** (Cloudflare Workers + D1 + Email Routing).

### 1. Triển khai Backend lên Cloudflare Workers

1. Truy cập [Cloudflare Workers](https://dash.cloudflare.com/?to=/:account/workers/new) và kết nối repository GitHub của bạn.
2. Cấu hình build:
   - Thư mục gốc (Root directory): `worker`
   - Lệnh triển khai (Deploy command): `yarn deploy` (hoặc `npx wrangler deploy`)
3. Tạo **D1 Database** (ví dụ `temp-mail`) và gắn binding với tên biến **`DB`**. Cập nhật `database_id` trong `worker/wrangler.toml`.
4. Cấu hình **Email Routing** trong Cloudflare Dashboard để định tuyến email gửi tới tên miền của bạn vào Worker.
5. *(Tùy chọn)* Thêm secret `RESEND_API_KEY` và `RESEND_FROM` nếu muốn hỗ trợ fallback chuyển tiếp email qua Resend API.

### 2. Triển khai Frontend lên Cloudflare Pages

1. Truy cập [Cloudflare Pages](https://dash.cloudflare.com/?to=/:account/pages/new/import-git) và chọn repository này.
2. Cấu hình build:
   - Thư mục gốc (Root directory): `frontend`
   - Lệnh build (Build command): `npm run build` (hoặc `yarn build`)
   - Thư mục đầu ra (Output directory): `dist`
3. Thêm biến môi trường:
   - `VITE_API_BASE_URL`: URL API của Worker (ví dụ `https://api.example.com`)
   - `VITE_EMAIL_DOMAIN`: Tên miền nhận email của bạn (ví dụ `example.com`)
4. Lưu và triển khai.

---

## Phát triển cục bộ

### Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

### Worker

```bash
cd worker
npm install
npm run dev
```

Kiểm tra build & kiểu dữ liệu:

```bash
# Kiểm tra TypeScript cho worker
cd worker && npm run check

# Build production cho frontend
cd frontend && npm run build
```

---

## Công nghệ sử dụng

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, React Router, i18next, qrcode
- **Backend**: Cloudflare Workers, Hono, Cloudflare D1, Cloudflare Email Workers, postal-mime

---

## Đóng góp & Phản hồi

Mọi ý tưởng cải tiến, báo lỗi hoặc Pull Request đều được hoan nghênh tại [GitHub Issues](https://github.com/blackcatxhan/zmail/issues).

---

## Ghi nhận đóng góp

- Phát triển và duy trì bởi **[blackcatxhan](https://github.com/blackcatxhan)**.
- Dự án được xây dựng và mở rộng dựa trên phiên bản nền tảng ban đầu của người đóng góp đầu tiên: **[zaunist](https://github.com/zaunist)**.

## Giấy phép

Phát hành theo giấy phép [MIT License](./LICENSE).
