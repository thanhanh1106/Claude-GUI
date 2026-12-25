---
name: xin-doi-lich
description: Xin replan — dùng khi đang làm một task của Autopilot (Claude GUI) mà phát hiện Plan không còn đúng (design mâu thuẫn với code, giả định sai, thiếu bước phải làm trước, việc lớn hơn nhiều so với ước lượng, task chạy song song thực ra phải sửa chung một chỗ) — dừng đúng lúc và ghi yêu cầu để Orchestrator sửa Plan.
user-invocable: false
---

# Xin replan (Autopilot — Claude GUI)

Bạn **không** tự sửa Plan và **không** làm lệch phạm vi task. Việc của bạn: dừng ở điểm an toàn và báo rõ.

Đừng xin replan chỉ vì build / test đỏ do code dở của task khác — dùng `run_check` hoặc `wait_for` (skill `claude-gui:lam-task`).

1. Dừng sửa code. Nếu đang dở, để code ở trạng thái không hỏng (hoàn tác phần dở nếu cần).
2. Đang chạy song song và vấn đề ảnh hưởng tới task khác (hợp đồng / API sai, phải sửa chung một chỗ): `post_note` cho các task đó (hoặc `"all"`) một câu nêu vấn đề để chúng không làm tiếp theo giả định sai. Đã `request_pause` ai thì `resume_task` trước khi dừng.
3. Ghi `RUN/replan/<id task>.json`:
   ```json
   {
     "task": "<id task>",
     "severity": "block",
     "reason": "Mô tả vấn đề cụ thể: thấy gì, ở tệp nào, vì sao Plan hiện tại không làm được / sẽ sai",
     "proposal": "Đề xuất: thêm task gì trước, sửa task nào, bỏ task nào, gộp / tách task song song nào, đổi Scope ra sao (gợi ý, Orchestrator sẽ quyết)",
     "done": "Phần đã làm được (nếu có)"
   }
   ```
   `severity`: `"block"` = không làm tiếp được; `"warn"` = làm được nhưng Plan nên sửa (khi đó vẫn làm xong task rồi mới ghi tệp này).
4. Ghi Handoff như thường (skill `claude-gui:lam-task`), dòng `Đạt tiêu chí:` ghi `không` hoặc `một phần`.
5. Kết thúc turn, trả lời ngắn: đã xin replan vì sao.

GUI sẽ không mở thêm task mới (các task đang chạy song song làm nốt) và nhờ Orchestrator soạn Revision.
