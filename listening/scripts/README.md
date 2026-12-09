# Bài nghe hằng ngày (listening podcast)

Mỗi ngày một bài hội thoại 2 người (1 nam + 1 nữ), 5-7 phút, tiếng Anh Mỹ đời thường.
Quy trình: viết script → build → Owner nghe + duyệt → publish lên site.

## 1. Viết script

Đặt file tại `listening/scripts/<slug>.md`:

```
# slug: office-monday-morning-01
# title: Sáng thứ Hai ở văn phòng
# topic: Office small talk
# level: A2-B1

Mike: Morning, Linh. You're early today.
VI: Chào buổi sáng, Linh. Hôm nay em đến sớm thế.

Linh: Morning, Mike. Yeah, I caught the early bus.
VI: Chào buổi sáng, Mike. Vâng, em bắt chuyến xe buýt sớm.

# phrases
You're early today. | Hôm nay em/anh đến sớm thế. | Câu mở chuyện khi đồng nghiệp đến sớm.
```

Quy tắc:

- Mỗi câu tiếng Anh là `Tên: câu thoại`, ngay dòng sau là `VI: bản dịch`. Chỉ 2 tên
  người nói; người xuất hiện trước nhận giọng nam (A), người sau nhận giọng nữ (B).
- Cấm dùng khoảng trống giữa câu Anh và dòng VI của nó, câu nào thiếu bản dịch thì build báo lỗi.
- 5-7 phút ≈ 700-800 từ, câu ngắn (5-14 từ), tiếng Anh Mỹ đời thường. Không dùng từ/cấu
  trúc fancy mà người bản xứ ít dùng.
- Khối `# phrases` (đặt cuối file, sau `# phrases`): mỗi dòng
  `cụm từ tiếng Anh | nghĩa tiếng Việt | chú thích (tuỳ chọn)`.
  Đây chính là các dòng sẽ import vào phần ôn tập của topic.

## 2. Build (audio + payload + phrases)

```bash
cd /home/ast/Workspace_ClaudeCode/en-learning
/home/ast/venvs/kokoro-tts/bin/python tools/listening_build.py listening/scripts/<slug>.md
```

Kết quả trong `build/<slug>/` (đã gitignore):

- `episode.mp3` — mono 96 kbps, loudnorm -16 LUFS, 2 giọng luân phiên mỗi bài.
- `payload.json` — body cho `POST /api/admin/listening`; `startMs/endMs` đo thật lúc ghép audio,
  `audioUrl` suy ra từ release `listen-<slug>`.
- `phrases.json` — `{ "rows": [...] }` cho `POST /api/admin/vocabulary/import`.

Build tự kiểm payload theo đúng luật validate của server (seq, timing, chồng lấn ≤ 250 ms,
duration, https) nên payload lỗi không thể lọt lên API.

## 3. Owner duyệt

Gửi Owner file `episode.mp3` + toàn bộ text EN/VI + danh sách cụm từ. Chỉ khi Owner
approve mới chuyển sang bước 4.

## 4. Publish

```bash
# chỉ tạo release + upload audio (chưa đụng site)
python3 tools/listening_publish.py build/<slug> --release-only

# đẩy lên site sau khi Owner duyệt (thêm --import-phrases để nạp cụm từ vào topic)
python3 tools/listening_publish.py build/<slug> \
  --site https://en-learning-beta.vercel.app \
  --email "$ADMIN_EMAIL" --password "$ADMIN_PASSWORD" --import-phrases
```

Script tự: tạo/tìm release `listen-<slug>`, thay asset `episode.mp3` nếu đã có, cập nhật
`payload.audioUrl` bằng URL thật, đăng nhập admin, `POST /api/admin/listening`, import cụm từ,
rồi `GET /api/listening` để verify bài mới đã có trên site.

## 5. Trạng thái xoay giọng

`tools/.voice_rotation.json` (gitignore) ghi lịch sử cặp giọng. Mỗi bài lấy cặp kế tiếp trong
chu kỳ 16 tổ hợp nam × nữ, không lặp giọng liền kề. `--voices A=am_liam,B=af_bella` để ép cặp cụ thể.
