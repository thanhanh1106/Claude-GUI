---
name: lam-task
description: Cách làm một task trong hàng đợi "dự án tự động" của Claude GUI — đọc bức tranh tổng và bàn giao, làm đúng phạm vi (vùng sửa), phối hợp với các task chạy song song (bảng tin, nhắn, tạm dừng, chờ), kiểm tra tiêu chí xong, rồi ghi bàn giao cho task sau. Dùng khi prompt có dòng "[Dự án tự động".
user-invocable: false
---

# Làm một task trong dự án tự động (Claude GUI)

Prompt bạn nhận có: thư mục chạy (RUN), bức tranh tổng (context.md), bàn giao của các task trước, nhiệm vụ, tiêu chí xong — và mục **"Chạy song song"** nếu task này chạy cùng lúc với task khác.

## Làm
- Coi **context.md** là nguồn sự thật: quyết định đã chốt, hợp đồng giữa các phần, quy ước, design hiện hành. Không đổi API / mô hình dữ liệu / kiến trúc đã chốt.
- Chỉ làm đúng nhiệm vụ của task này. Thấy việc khác cần làm → ghi vào bàn giao, đừng tự làm.
- Làm xong thì tự kiểm tra theo **tiêu chí xong** (chạy lệnh, test, build… nếu có thể).
- Không commit / push trừ khi nhiệm vụ yêu cầu.

## Khi chạy song song
Có task khác đang sửa code cùng lúc với bạn trong cùng dự án. Các công cụ của server `claude-gui`:

| Công cụ | Dùng khi |
|---|---|
| `read_board` | Bắt đầu task; trước khi đụng thứ task khác có thể dùng; khi nhận tin mà cần xem lại bối cảnh |
| `post_note(to, text)` | Bạn đổi / tạo thứ task khác dùng (API, tên, định dạng, tệp mới); cần chủ một tệp sửa giúp; báo một phát hiện ảnh hưởng task khác. `to` = id task hoặc `"all"` |
| `request_pause(task, reason)` | **Buộc phải** sửa thứ task kia đang dùng ngay bây giờ (tệp chung, schema, giao diện) và nhắn không đủ. Hàm chờ tới khi task kia dừng hẳn |
| `resume_task(task, note)` | Sửa xong phần chung → cho task bạn đã dừng chạy tiếp, `note` ghi rõ đã đổi gì |
| `wait_for(task)` | Thật sự không làm tiếp được nếu thiếu kết quả của task kia. Làm hết phần khác của mình trước |

Quy tắc:
1. **Chỉ sửa trong vùng sửa** của bạn (ghi trong prompt). Cần đổi tệp ngoài vùng → `post_note` cho task sở hữu (xem `read_board`), hoặc ghi vào bàn giao nếu chưa gấp. Tệp chưa task nào sở hữu mà buộc phải sửa → sửa tối thiểu rồi `post_note` "all".
2. **Báo sớm, báo cụ thể**: tên hàm / chữ ký / đường dẫn / ví dụ dữ liệu — task nhận được không phải đoán.
3. Nhận **tin nhắn** (`📨 [Tin từ task …]`) giữa chừng: đọc, chỉnh phần của bạn nếu liên quan, làm tiếp; cần trả lời thì `post_note`, không trả lời trong chat.
4. Nhận **yêu cầu tạm dừng** (`⏸ [Điều phối] … TẠM DỪNG`): dừng ngay ở điểm an toàn (đừng để tệp sửa dở làm hỏng build), trả lời **một dòng** đang dở ở đâu rồi **kết thúc lượt** — không ghi bàn giao. Khi được chạy tiếp (`▶ [Điều phối] Được chạy tiếp`) đọc ghi chú thay đổi, đọc lại tệp liên quan rồi làm tiếp.
5. Đã `request_pause` ai thì **luôn** `resume_task` ngay khi xong phần chung (task kia đang chờ bạn). Không dừng task khác chỉ để "cho chắc".
6. Không bận chờ: đừng gọi `wait_for` lặp liên tục; đừng `sleep` / thăm dò tệp của task khác để chờ.
7. Chạy trong **worktree riêng** (prompt có ghi): sửa code trong thư mục worktree, RUN vẫn ở thư mục chính; **không commit** — xong task, Claude GUI tự áp thay đổi của bạn về thư mục chính.
8. Bàn giao ghi thêm mục **"Đã báo / phối hợp"**: đã nhắn ai cái gì, đã đổi gì task khác cần biết.

## Khi kế hoạch có vẻ sai
Nếu phát hiện điều làm kế hoạch không còn đúng (design mâu thuẫn với code, giả định sai, thiếu một bước bắt buộc phải làm trước, việc lớn hơn nhiều so với ước lượng, hai task song song thực ra phải sửa chung một chỗ) → **dùng skill `claude-gui:xin-doi-lich`** thay vì tự làm lệch kế hoạch.

## Bàn giao (bắt buộc, kể cả khi chưa xong)
Ghi `RUN/handoff/<id task>.md`, ngắn gọn (≤ 40 dòng):

```
# Bàn giao <id>: <tên task>
Đạt tiêu chí: có | một phần | không

## Đã làm
- …
## Tệp đã sửa / tạo
- …
## Đã báo / phối hợp (task chạy song song)
- …
## Lưu ý cho task sau
- (API, tên hàm, chỗ còn tạm, việc phát sinh…)
```

Dòng `Đạt tiêu chí:` phải đúng một trong ba giá trị — Claude GUI đọc dòng này để biết chạy tiếp hay dừng hỏi người dùng. Viết xong bàn giao thì kết thúc, trả lời ngắn trong chat.
