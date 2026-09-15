# VSTEP Master

Ứng dụng Vite/React để học từ vựng. Guest có thể sử dụng toàn bộ tính năng học; admin có thêm quyền import dữ liệu từ Excel vào PostgreSQL.

## Chạy local bằng Docker

Yêu cầu: Docker Desktop và Docker Compose.

```bash
docker compose up --build -d
```

Mở <http://localhost:3000>.

Thông tin admin local mặc định:

```text
Email: admin@local.test
Password: ChangeMe123!
```

Có thể đổi bằng `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `AUTH_SECRET` và `POSTGRES_PASSWORD` trong file `.env`. Compose đặt `COOKIE_SECURE=false` vì local dùng HTTP; khi deploy production, mặc định cookie vẫn có cờ `Secure`. Ứng dụng quản lý một admin cấu hình; chạy migration với email mới sẽ hạ admin cũ về role `guest`.

Compose chỉ có hai service:

- `vite`: production bundle được build bởi Vite, React và Node/Express API.
- `db`: PostgreSQL từ image `supabase/postgres`.

## Template Excel

File `.xlsx` phải có đúng một sheet `Data`. Dòng đầu tiên gồm đúng bốn cột:

```text
Chủ đề | Từ/Cụm từ tiếng Anh | Nghĩa tiếng Việt | Chú thích
```

Ba cột đầu bắt buộc; `Chú thích` có thể để trống. Mỗi từ/cụm từ thuộc đúng một chủ đề; người học chọn chủ đề trước và bốn chế độ học chỉ tải dữ liệu của chủ đề đó. Tên chủ đề mới được tạo tự động trong cùng transaction import. File không được lưu trên server. Nếu có bất kỳ dòng lỗi nào, API trả lỗi theo số dòng Excel và không insert dòng nào.

Để phù hợp giới hạn request 4,5 MB của Vercel, mỗi lần import hiện giới hạn file `.xlsx` 5 MB, tối đa 5.000 dòng và tối đa 3,5 MB JSON sau khi extract. Giới hạn cuối cùng được kiểm tra cả ở browser lẫn API.

## Kiểm tra local

Sau khi hai container đã healthy:

```bash
docker compose exec -T vite npm run test:local
```

Các kiểm tra bao gồm TypeScript, Excel parser bốn cột, lọc dữ liệu theo chủ đề, guest/admin API, rollback cả từ vựng lẫn chủ đề khi có lỗi, schema database và production build.

## Chuẩn bị deploy Vercel + Supabase

Local dùng image `supabase/postgres`; khi deploy, database dùng Supabase hosted và frontend/API dùng Vercel.

1. Tạo project Supabase và lấy hai connection string trong Dashboard → Connect.
2. Chạy migration một lần bằng direct connection hoặc session pooler, không dùng transaction pooler:

```bash
DIRECT_DATABASE_URL="postgresql://...:5432/postgres" \
DATABASE_SSL=true \
DATABASE_CA_CERT="<Supabase CA certificate>" \
ADMIN_EMAIL="admin@example.com" \
ADMIN_PASSWORD="a-strong-password" \
AUTH_SECRET="at-least-32-random-characters" \
npm run db:migrate
```

3. Trên Vercel đặt các biến runtime:

```text
DATABASE_URL=<Supabase Shared Pooler, Transaction mode, port 6543>
DATABASE_SSL=true
DATABASE_CA_CERT=<Supabase CA certificate>
AUTH_SECRET=<ít nhất 32 ký tự ngẫu nhiên>
```

`ADMIN_EMAIL` và `ADMIN_PASSWORD` chỉ cần trong lúc chạy `db:migrate`; API runtime xác thực bằng password hash đã lưu trong database. Chọn Vercel Function region gần region của Supabase nhất. Adapter Vercel nằm trong `api/index.ts`; migration không chạy trong serverless cold start.

Các bảng trong schema `public` đã bật RLS và thu hồi quyền của `anon`/`authenticated`; chỉ Node API kết nối database mới đọc/ghi chúng. API từ vựng bắt buộc nhận `topicId` và dùng cursor pagination 250 dòng để tránh response quá lớn hoặc vô tình trả dữ liệu của chủ đề khác.

## Chạy không qua container ứng dụng

Có thể chỉ chạy PostgreSQL bằng Docker rồi chạy app từ Node trên máy:

```bash
docker compose up --build -d db
npm install
npm run dev
```

Mặc định app kết nối `127.0.0.1:54322`.
