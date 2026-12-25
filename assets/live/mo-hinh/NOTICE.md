# Mô hình 3D của nền sống "Hầm xe" và "Xưởng cơ giáp"

Các tệp `.js` trong thư mục này là gói nén (đỉnh, chỉ số, ảnh bề mặt), `src/live/mo-hinh.js` giải nén bằng `CGLive.nap(...)`.

| Gói | Nội dung | Nguồn |
|---|---|---|
| `xuong` | Nhà xưởng, giàn giáo, đồ nghề, ánh sáng nướng sẵn | Tự dựng cho Claude GUI bằng Blender |
| `ham` | Hầm xe, ánh sáng nướng sẵn | `uploads_files_4478463_Underground+Garage+Scene.blend` |
| `bugatti` | Bugatti Chiron | Xe nằm trong tệp hầm xe ở trên |
| `porsche` | Porsche GT4 | `porscheblender.rar` |
| `unicorn` | RX-0 Full Armor Unicorn | `rx-0-full-armor-unicorn-gundam.zip` |
| `nu` | RX-93 Nu | `rx-93-nu-gundam.zip` |
| `bael` | ASW-G-01 Bael | `asw-g-01-gundam-bael.zip` |

**Sáu gói ngoài `xuong` không nằm trong git** (kho mã trên GitHub đang công khai), chỉ có trong thư mục `C:\WSP\ClaudeGUI\assets\live\mo-hinh` ở máy phát hành và trong exe.
Lấy mã về máy khác thì chép sáu tệp đó sang. Thiếu tệp nào thì `scripts/release.js` dừng, không phát hành. Đừng chạy `git clean -x` ở thư mục phát hành.

**Chỉ dùng nội bộ team.** Các tệp nguồn (trừ `xuong`) không kèm giấy phép. Gundam, Bugatti và Porsche là thương hiệu của chủ sở hữu tương ứng.
Trước khi phát hành ra ngoài team phải xem điều khoản ở trang đã tải từng mô hình, hoặc thay bằng mô hình có giấy phép rõ ràng.
