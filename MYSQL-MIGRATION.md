# MySQL trên Vercel

Ứng dụng dùng database MySQL mới trên hosting, không chuyển dữ liệu Supabase theo yêu cầu.

## Cấu hình
Local: lưu MYSQL_URL, MYSQL_CA_CERT_PATH, AUTH_SECRET, ADMIN_EMAIL và ADMIN_PASSWORD trong .env.local. Trên Vercel: đặt MYSQL_URL, MYSQL_CA_CERT (toàn bộ nội dung PEM), AUTH_SECRET. Không dùng đường dẫn file trên máy local cho Vercel. Giữ nguyên AUTH_SECRET hiện có.

TLS luôn xác minh CA và hostname/IP. Script postinstall sửa mysql2 để truyền host vào Node TLS khi kết nối bằng IP, tránh Node xác minh nhầm localhost. Script sẽ báo lỗi nếu cấu trúc driver thay đổi; cần review patch khi nâng phiên bản mysql2.

## Khởi tạo và deploy
1. npm run db:check: kiểm tra phiên bản, TLS cipher và bảng hiện có.
2. npm run db:migrate: tạo topics, vocabulary_items, app_users và schema_migrations, sau đó bootstrap admin cấu hình. Không tạo dữ liệu từ vựng mẫu. Bảng product có sẵn được giữ nguyên.
3. Cấu hình biến Vercel, deploy, kiểm tra /api/health, đăng nhập, import Excel và học từ vựng. Vercel không chạy migration trong cold start.

ADMIN_EMAIL và ADMIN_PASSWORD chỉ cần cho lệnh migrate; runtime xác thực bằng hash trong database. Không dùng admin mặc định trên hosting.

## Kiểm tra
npm run lint, npm test, npm run build.
Kiểm tra trực tiếp hosting: npm run db:verify (ghi thử trong transaction rồi rollback, kiểm tra đăng nhập admin), npm run db:check-tls (kết nối đúng được chấp nhận, hostname hoặc CA sai phải bị từ chối).
Integration tests phải chạy trên database test riêng: cấu hình TEST_MYSQL_URL, TEST_MYSQL_CA_CERT và MYSQL_INTEGRATION_TEST=true rồi chạy npm run test:integration. Mặc định npm test chỉ chạy các bài không cần database.

Docker Compose chạy app kết nối MySQL bên ngoài, yêu cầu MYSQL_CA_CERT là nội dung PEM. Không thay đổi hoặc xóa các volume PostgreSQL cũ.

Xem [tài liệu TLS mysql2](https://sidorares.github.io/node-mysql2/docs/documentation/ssl).
