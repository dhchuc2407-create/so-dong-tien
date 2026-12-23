# Sổ Dòng Tiền

App web ghi thu chi, lập kế hoạch dòng tiền và xem báo cáo. Cài được lên màn hình chính iPhone, dùng được khi không có mạng.

**Kho này chỉ chứa mã nguồn, không chứa dữ liệu tài chính.** Dữ liệu nằm trên máy người dùng, mã hóa AES-GCM 256 bit bằng khóa sinh từ mật khẩu (PBKDF2-SHA256, 600.000 vòng). App không gửi dữ liệu đi đâu. Quên mật khẩu thì không khôi phục được, nên cần sao lưu thường xuyên.

## Cài trên iPhone

1. Mở trang app bằng Safari, bấm Chia sẻ, chọn "Thêm vào MH chính".
2. Mở biểu tượng vừa tạo, đặt mật khẩu.
3. Nhập file dữ liệu hoặc ghi từ đầu.

## Cấu trúc

- `js/core.js`: tính số dư, dự báo, báo cáo, lương
- `js/vault.js`: mã hóa và lưu trên máy
- `js/ui.js`, `js/app.js`: giao diện
- `sw.js`: chạy khi mất mạng. **Tăng `VERSION` mỗi lần sửa app**, nếu không máy đã cài sẽ không nhận bản mới.

Chạy thử: `python3 -m http.server`, kiểm thử: `npm test`.

## Bản Android

Thư mục `android/` đóng gói chính app này vào file APK bằng `android/build.sh`. Bản Android không xin quyền truy cập mạng. Mỗi bản cập nhật phải tăng `versionCode` và ký bằng đúng khóa cũ; khóa ký không nằm trong kho này.
