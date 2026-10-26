# VSTEP Master

Ứng dụng Vite/React học từ vựng, Node/Express API, MySQL hosting và Vercel. Guest học theo chủ đề; admin import từ vựng bằng Excel.

## Chạy
npm install, cấu hình .env.local theo .env.example, chạy npm run db:check rồi npm run db:migrate. Chạy npm run dev để mở ứng dụng local.

Xem [hướng dẫn cấu hình MySQL và Vercel](MYSQL-MIGRATION.md).

## Excel
Workbook có đúng một sheet Data với bốn cột: Chủ đề | Từ/Cụm từ tiếng Anh | Nghĩa tiếng Việt | Chú thích.
Ba cột đầu bắt buộc. Tên chủ đề mới được tạo trong cùng transaction với từ vựng. Nếu có dòng lỗi, import được rollback toàn bộ. Giới hạn 5 MB, 5.000 dòng và 3,5 MB JSON mỗi lần.

## Kiểm tra
npm run lint
npm test
npm run build

Integration tests yêu cầu database test riêng; xem MYSQL-MIGRATION.md.
