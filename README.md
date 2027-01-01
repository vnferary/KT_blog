# Khang Thịnh (KT Group) — Web Blog Truyền Thông Nội Bộ

Ứng dụng web blog truyền thông nội bộ (Node.js >= 22, Express, EJS) hỗ trợ đăng nhập qua **4 bot Lark** và tự động phân quyền **Admin / User** từ bảng **Lark Base** của **KT Group**.

## 1. Cấu trúc 4 bot Lark

| # | Tên bot | Biến `.env` | Vai trò |
|---|---|---|---|
| 1 | **KT Group** | `LARK_KT_GROUP_APP_ID` / `LARK_KT_GROUP_APP_SECRET` | **Bot chính**: đăng nhập OAuth + dùng tenant token đọc bảng Lark Base |
| 2 | **KT Group 1** | `LARK_KT_GROUP_1_APP_ID` / `LARK_KT_GROUP_1_APP_SECRET` | Đăng nhập OAuth cho đơn vị 1 |
| 3 | **KT Group 2** | `LARK_KT_GROUP_2_APP_ID` / `LARK_KT_GROUP_2_APP_SECRET` | Đăng nhập OAuth cho đơn vị 2 |
| 4 | **KT Group 3** | `LARK_KT_GROUP_3_APP_ID` / `LARK_KT_GROUP_3_APP_SECRET` | Đăng nhập OAuth cho đơn vị 3 |

> **Redirect URL** bắt buộc khai báo trong Lark Developer Console của **CẢ 4 BOT**:  
> `<PUBLIC_URL>/auth/callback` (ví dụ khi chạy máy cục bộ: `http://localhost:3100/auth/callback`).

### Đăng nhập theo phòng ban
Chọn phòng ban → đọc cột `Lark` trong bảng `Dữ liệu phòng ban mới` (`TABLE_DEPARTMENTS`) → đăng nhập bằng bot tương ứng trong `.env` → đối chiếu với nhân sự **thuộc đúng phòng ban đó**. App ID/Secret chỉ để trong `.env`, không lưu trên Base.

Bot KT Group 1/2/3 ở tenant khác nên `open_id` khác bảng nhân sự; cần quyền `contact:user.email:readonly` (user) để khớp email, hoặc điền cột `Open ID KT Group 1/2/3`.

## 2. Cấu trúc bảng Lark Base phân quyền

Cấp quyền đọc Base (`bitable:app:readonly` hoặc quyền đọc bảng) cho bot **KT Group**, sau đó thêm app **KT Group** vào Base đó.

Các cột **bắt buộc** (có thể đổi tên trong `.env`):
- **`Tài khoản Lark`**: cột **Người (User)** hoặc text chứa `open_id` / email của nhân sự.
- **`Trạng thái tài khoản`**: chỉ cho phép đăng nhập khi khớp `ACTIVE_STATUS_VALUES` (mặc định: `đang làm việc`, `hoạt động`, `active`, `on`, `kích hoạt`, `đang hoạt động`).
- **`Role_Blog`** (chọn một: Admin / User):
  - **`admin`** (mặc định khớp: `admin`, `quản trị`, `quản trị viên`, `biên tập`, `editor`): xem tất cả (gồm bản nháp), đăng bài, chỉnh sửa, tải ảnh bìa, ghim bài, xóa bài, kiểm tra bảng phân quyền Base.
  - **`user`** (mặc định khớp: `user`, `nhân viên`, `xem`, `viewer`, `member`): chỉ xem bài đã xuất bản, tìm kiếm & lọc chuyên mục.
  - Giá trị khác hoặc trống sẽ bị từ chối truy cập.

Các cột **tùy chọn** (khuyến nghị để khớp chéo tài khoản giữa 4 bot Lark khác nhau):
- **`Email cá nhân`**: rất hữu ích khi **KT Group 1/2/3** có `open_id` khác với **KT Group**.
- **`Open ID KT Group 1`**, **`Open ID KT Group 2`**, **`Open ID KT Group 3`**: điền nếu một người không khớp được bằng `union_id` hoặc `email` (khi đăng nhập lỗi hệ thống sẽ hiện sẵn mã Open ID để gửi HCNS).
- **`Họ và tên`**, **`Phòng ban`**, **`Công ty`**.

Blog **chỉ tải các cột nêu trên** (xem `allowedColumns()` trong `src/services/accounts.js`); CCCD, số tài khoản, địa chỉ, SĐT, ngày sinh... không được tải về.

Cột **`Role CRM`** dành cho hệ thống CRM, blog không đọc và không dùng để phân quyền.

## 3. Cách tạo `.env` và chạy

```powershell
cd "D:\AI Workplace\khang-thinh\blog-truyen-thong-noi-bo"
Copy-Item .env.example .env
# Tự mở file .env và điền App ID / App Secret của 4 bot + BASE_TOKEN + TABLE_ACCOUNTS
npm install
npm start
```

Mở trình duyệt tại: `http://localhost:3100`

### Chạy kiểm thử tự động
```powershell
npm test
```

### Xem thử giao diện trước khi điền 4 bot Lark
Chỉ bật trên máy cá nhân khi **chưa** điền `.env`:
- Sửa `ALLOW_DEV_LOGIN=true` trong `.env` → chạy `npm start` → màn hình đăng nhập sẽ hiện 2 nút **Vào thử quyền Admin** và **Vào thử quyền User**.
- **Bắt buộc đặt lại `ALLOW_DEV_LOGIN=false`** khi dùng thật.

## 4. Lưu trữ bài viết & ảnh
- Tạo một Base trống riêng cho blog, thêm app **KT Group** với quyền chỉnh sửa, rồi chạy `npm run setup:posts -- <link Base>`. Lệnh này tạo bảng **Bài viết** và chép bài hiện có sang.
- App KT Group cần: `bitable:app:readonly`, `base:record:create`, `base:record:update`, `base:record:delete`, `docs:document.media:upload`; thêm `base:table:create` khi chạy lệnh tạo bảng. Ở Base nhân sự, chỉ cho app quyền **xem**.
- Ảnh (PNG/JPG/WebP/GIF, tối đa 5 MB) nằm ở cột `Ảnh`; blog trả ảnh qua `/media/...` cho người đã đăng nhập.
- Sửa trực tiếp trên Base sẽ hiện trên blog sau tối đa 30 giây.
- Khi chưa nối Base: bài và ảnh lưu tạm trong `data/` (không commit).
