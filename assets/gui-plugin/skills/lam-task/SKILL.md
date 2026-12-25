---
name: lam-task
description: Cách làm một task trong Plan của Autopilot (Claude GUI) — đọc bức tranh tổng và Handoff, làm đúng Scope, build / test bằng run_check, phối hợp với các task chạy song song (Board, nhắn, tạm dừng, chờ), kiểm tra Acceptance, rồi ghi Handoff cho task sau. Dùng khi prompt có dòng "[Dự án tự động".
user-invocable: false
---

# Làm một task của Autopilot (Claude GUI)

Prompt bạn nhận có: thư mục chạy (RUN), bức tranh tổng (context.md), Handoff của các task trước, nhiệm vụ, Acceptance — và mục **"Chạy song song"** nếu task này chạy cùng lúc với task khác.

## Làm
- Coi **context.md** là nguồn sự thật: quyết định đã chốt, hợp đồng giữa các phần, quy ước, design hiện hành. Không đổi API / mô hình dữ liệu / kiến trúc đã chốt.
- Chỉ làm đúng nhiệm vụ của task này. Thấy việc khác cần làm → ghi vào Handoff, đừng tự làm.
- Làm xong thì tự kiểm tra theo **Acceptance**.
- Dùng subagent chạy nền thì đợi nó xong rồi mới ghi Handoff.
- Không commit / push trừ khi nhiệm vụ yêu cầu.

## Build / test: dùng run_check
Khi có công cụ `run_check` (server `claude-gui`), chạy **mọi** lệnh build / test / lint qua nó, không chạy thẳng trong shell:

- Nó chạy trong **cây riêng**: commit hiện tại + thay đổi của bạn + của task đã xong, **không có** code đang viết dở của task khác. Đỏ ở đây gần như chắc chắn là phần của bạn.
- Đường dẫn trong kết quả đã trỏ về tệp thật — sửa tệp thật, đừng sửa trong cây riêng.
- Các lượt build xếp hàng chung, nên chạy **hẹp nhất đủ kiểm** (đúng project, `--filter`), gom sửa vài lỗi rồi mới chạy lại.
- Dùng chung DB test / cổng → thêm `lock: "<tên>"`. Lệnh dài → `timeout_minutes`.
- Thật sự cần code chưa xong của task khác → `with: ["t3"]` (hiếm).
- Công cụ gắn với thư mục thật (Unity Editor đang mở) → `isolate: false`.

**Đỏ mà lỗi nằm ở tệp ngoài Scope của bạn:** không phải việc của bạn. Đừng sửa tệp đó, đừng chạy lại để chờ hết lỗi. `post_note` cho chủ tệp, làm phần khác, hoặc `wait_for`.

**Sửa 3 lần vẫn cùng một lỗi:** dừng lại, đọc kỹ nguyên nhân gốc (in giá trị, thu nhỏ test) thay vì thử tiếp. Vẫn tắc thì ghi Handoff `một phần`, nêu rõ chỗ tắc.

## Khi chạy song song
Có task khác đang sửa code cùng lúc trong cùng dự án. Công cụ của server `claude-gui`:

| Công cụ | Dùng khi |
|---|---|
| `read_board` | Bắt đầu task; trước khi đụng thứ task khác có thể dùng; khi cần xem lại bối cảnh |
| `post_note(to, text)` | Bạn đổi / tạo thứ task khác dùng (API, tên, định dạng, tệp mới); cần chủ một tệp sửa giúp. `to` = id task hoặc `"all"` |
| `request_pause(task, reason)` | **Buộc phải** sửa thứ task kia đang dùng ngay bây giờ và nhắn không đủ. Hàm chờ tới khi task kia dừng hẳn |
| `resume_task(task, note)` | Sửa xong phần chung → cho task bạn đã dừng chạy tiếp, `note` ghi rõ đã đổi gì |
| `wait_for(task)` | Thật sự không làm tiếp được nếu thiếu kết quả của task kia. Làm hết phần khác của mình trước |

Quy tắc:
1. **Chỉ sửa trong Scope** của bạn (ghi trong prompt). Cần đổi tệp ngoài Scope → `post_note` cho task sở hữu, hoặc ghi vào Handoff nếu chưa gấp. Tệp chưa task nào sở hữu mà buộc phải sửa → sửa tối thiểu rồi `post_note` "all".
2. **Báo sớm, báo cụ thể**: tên hàm / chữ ký / đường dẫn / ví dụ dữ liệu.
3. Nhận **tin nhắn** (`📨 [Tin từ task …]`, `⚖ [Arbiter]`, `[Autopilot]`): đọc, chỉnh phần của bạn nếu liên quan, làm tiếp; cần trả lời task khác thì `post_note`. Lời Arbiter là quyết định chung cho cả Plan — làm theo.
4. Nhận **yêu cầu tạm dừng** (`⏸ [Autopilot] … TẠM DỪNG`): dừng ngay ở điểm an toàn (đừng để tệp dở làm hỏng build), trả lời **một dòng** đang dở ở đâu rồi **kết thúc turn** — không ghi Handoff. Khi được chạy tiếp (`▶ [Autopilot] Được chạy tiếp`) đọc ghi chú, đọc lại tệp liên quan rồi làm tiếp.
5. Đã `request_pause` ai thì **luôn** `resume_task` ngay khi xong phần chung. Không dừng task khác chỉ để "cho chắc".
6. Không bận chờ: đừng gọi `wait_for` lặp liên tục; đừng `sleep` / thăm dò tệp của task khác.
7. Chạy trong **worktree riêng** (prompt có ghi): sửa code trong worktree, RUN vẫn ở thư mục chính; **không commit** — xong task, GUI tự áp thay đổi của bạn về thư mục chính.

## Khi Plan có vẻ sai
Phát hiện điều làm Plan không còn đúng (design mâu thuẫn với code, giả định sai, thiếu một bước bắt buộc phải làm trước, việc lớn hơn nhiều so với ước lượng, hai task song song thực ra phải sửa chung một chỗ) → **dùng skill `claude-gui:xin-doi-lich`** thay vì tự làm lệch Plan.

## Handoff (bắt buộc, kể cả khi chưa xong)
Ghi `RUN/handoff/<id task>.md`, ngắn gọn (≤ 40 dòng):

```
# Handoff <id>: <tên task>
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

Dòng `Đạt tiêu chí:` phải đúng một trong ba giá trị — GUI đọc dòng này để biết chạy tiếp hay dừng. Phần của bạn đã xong mà chỉ còn đỏ vì task khác chưa làm tới → ghi `có`, và nêu rõ ở "Lưu ý". Viết xong thì kết thúc, trả lời ngắn trong chat.
