# Demo Firebase Cloud trên hai Android Emulator

Android gọi Firebase Cloud `ezone-afa80` cho Email/Password, refresh token, FCM và Performance Monitoring. ASP.NET Core 8 trên laptop dùng chính Cloud Firestore của project. Mở sẵn hai AVD EZone x86_64. Launcher dùng `adb reverse` riêng cho cổng 5443. Kestrel nghe trên loopback và APK gọi `https://localhost:5443`.

## Chuẩn bị trên laptop

1. Giữ `Mobile/android/app/src/realFirebase/google-services.json` của package `com.mobile_frontend.firebaseqa`. Đặt `GOOGLE_APPLICATION_CREDENTIALS` trỏ tới tệp service account của `ezone-afa80` trên máy. Giữ tệp ngoài repository và APK.
2. Dùng hai hộp thư EIU dành riêng cho demo. Firebase Auth tạo tài khoản và phát hành link xác minh. Backend dùng MailKit để gửi link qua Gmail SMTP. Android gọi backend để đồng bộ xác minh và kích hoạt hồ sơ Firestore. Firebase gửi email đặt lại mật khẩu riêng.
3. Lưu cấu hình SMTP và hai email được duyệt bằng .NET User Secrets. Các lệnh sau đọc App Password qua lời nhắc ẩn và truyền JSON qua stdin. Chạy từ thư mục gốc trên PowerShell 7.

```powershell
$projectFile = 'Backend/WebChatEIU/WebChatEIU.csproj'
$demoSettings = @{
    'Gmail:Email' = Read-Host 'Địa chỉ Gmail gửi link'
    'Gmail:AppPassword' = Read-Host 'Gmail App Password' -MaskInput
    'CloudDemo:AllowedEmails:0' = Read-Host 'Hộp thư EIU demo 1'
    'CloudDemo:AllowedEmails:1' = Read-Host 'Hộp thư EIU demo 2'
}
$demoSettings | ConvertTo-Json -Compress | dotnet user-secrets set --project $projectFile
Remove-Variable demoSettings
```

Launcher nạp User Secrets cho phiên demo cục bộ. Nếu chưa cấu hình hộp thư, vẫn có thể build, mở app và kiểm tra backend HTTPS. Việc đăng ký và truy cập dữ liệu được giới hạn theo danh sách email đã duyệt. Ghi log kết quả mà không chụp App Password, bearer token hoặc nội dung email.

## Chạy và dừng

Dùng thư mục runtime ONNX đã cài theo [hướng dẫn AI](../Backend/SmartMatchingAI/README.md). Để thử ảnh và vị trí, thêm đường dẫn tới thư mục chứa FFmpeg/FFprobe đã được phê duyệt. Media được lưu riêng trên laptop và chỉ đọc được qua API đã kiểm tra thành viên phòng và Identity Reveal. Dùng lại cùng laptop cho các phòng đã lưu media. Không cần Firebase Storage. Có thể bỏ `-OfflineBuild` nếu cache Gradle chưa có SDK Firebase.

```powershell
pwsh -File Mobile/scripts/Start-RealFirebaseDemo.ps1 -OfflineBuild -SmartModelDirectory '<smart-runtime>' -ModerationModelDirectory '<moderation-model>' -MediaToolsDirectory '<ffmpeg-bin>'
```

Launcher khởi động các worker đã chọn và ASP.NET Core, kiểm tra TLS rồi build, cài và mở APK `realFirebase` trên `emulator-5554` và `emulator-5556`. Khi khởi động, từng app Android phải nhận HTTP 204 từ `/healthz` qua HTTPS. Có thể chỉ định `-Serial` và `-PeerSerial` nếu ADB gán serial khác. CA công khai chỉ nằm trong APK demo debuggable, khóa máy chủ nằm tạm trên laptop. Trust store hệ thống giữ nguyên. Module Firebase vẫn dùng SDK và các endpoint Cloud thật. Dừng từ cửa sổ thứ hai:

```powershell
pwsh -File Mobile/scripts/Start-RealFirebaseDemo.ps1 -Stop
```

Chia sẻ ảnh, video và vị trí chỉ bật khi truyền `-MediaToolsDirectory` trỏ tới FFmpeg và FFprobe đã cài. Để thử gọi thoại/video, thêm `-Calling` trên phiên hai AVD. Cả hai người dùng phải đang mở app, cùng là thành viên của phòng Active và đã Reveal hai phía. SignalR truyền tín hiệu cuộc gọi, còn WebRTC cần đường ICE/UDP trực tiếp giữa hai thiết bị. Bản demo chưa có TURN hoặc chuông gọi nền.

## Kiểm thử với hai tài khoản

1. Trên mỗi AVD, đăng ký một hộp thư được duyệt, mở link trong hộp thư rồi xác nhận trên app. Đăng nhập và kiểm tra Conversations. Chọn Smart Matching với hai mô tả mục đích cùng nghĩa, cùng sở thích, sau đó nhấn Ready trên cả hai máy. Hệ thống ngăn ghép lại cùng cặp theo lịch sử, nên một cặp demo nên ưu tiên Smart Matching để kiểm tra ONNX. Dùng cặp thử khác nếu cần nghiệm thu riêng Random Matching.
2. Gửi tin hợp lệ hai chiều. Kiểm tra tín hiệu SignalR và âm thanh Android. Để máy nhận ở Conversations, kiểm tra badge và thứ tự. Mở phòng để xác nhận badge về 0. Nhấn Home trên máy nhận, gửi một tin khác, mở ngăn thông báo và nhấn thông báo để mở đúng phòng. Android cần quyền thông báo và kênh Tin nhắn cần bật. Không dùng Force stop để mô phỏng nền. Nhật ký backend `Chat FCM submission` chỉ xác nhận phản hồi của FCM. `EZonePush` trong logcat ghi nhận khi Android nhận push và khi ứng dụng đăng thông báo mà không ghi nội dung chat, token push hay định danh tài khoản. Thông báo dùng biệt danh ẩn danh và lời nhắc chung để giữ riêng tư.
3. Dùng nội dung thử nghiệm đã duyệt để kích hoạt AI Moderation. Xác nhận tin chờ xem xét không hiện ở máy nhận. Đối chiếu trace Firebase Performance của danh sách phòng và tải tin nhắn trên project. Kiểm tra đăng xuất trên cả hai máy.
4. Sau khi cả hai đã đồng ý Reveal, gửi ảnh và mở từ máy còn lại. Chia sẻ vị trí thử nghiệm một lần và theo các thời hạn 1, 5, 15 phút. Xác nhận thông tin chi tiết bị ẩn sau khi hết hạn. Nếu app chưa rõ lần gửi trước đã hoàn tất, dùng **Kiểm tra trạng thái gửi** trước khi thử lại.

## Chỉ mục và dữ liệu cũ

Mặc định bản demo chỉ cho phép hai hộp thư đã duyệt. Khi muốn thử nhiều người dùng và được phép sử dụng hàng chờ chung, thêm `-AllowVerifiedEiu` vào launcher. Tài khoản cần email đúng miền `eiu.edu.vn`, đã xác minh, và có hồ sơ Firestore đủ điều kiện. Hồ sơ đăng ký mới được kích hoạt sau khi backend xác thực email. Tài khoản chỉ tồn tại trong Firebase Auth mà thiếu hồ sơ EZone cần được hoàn tất hồ sơ trước khi vào app.

Conversations đọc các phòng của người dùng qua chỉ mục từng trường và dùng cursor theo thời gian hoạt động, tối đa 100 phòng với tài khoản thử. Với phòng cũ, thứ tự dùng `InboxAt`, rồi `LastMessageAt`, rồi `CreatedAt`. FCM demo đọc tối đa 20 đăng ký của chính người nhận từ chỉ mục `UserId` và loại đăng ký hết hạn. Hai đường dẫn bounded này tránh yêu cầu tạo chỉ mục mới chỉ để demo. Truy vấn tối ưu cho bản triển khai công khai vẫn dùng cấu hình chỉ mục riêng.

Chỉ kiểm tra dữ liệu cũ khi quota đã phục hồi và có ngân sách đọc riêng. Lệnh sau là kiểm tra mẫu chỉ đọc tối đa 100 phòng, có thể đọc phòng ngoài hai tài khoản demo. Kết quả mẫu không đủ để kết luận đã sẵn sàng bật index:

```powershell
dotnet Backend/WebChatEIU/bin/Debug/net8.0/WebChatEIU.dll --audit-chat-inbox --max-docs 100
```

Demo không chạy backfill, không sửa Firestore Rules và không cần bật Billing hay triển khai Cloud Run. Android Google APIs cần Internet để nhận FCM thật.

## Đo lượt đọc khi quota phục hồi

1. Chỉ bắt đầu sau khi xác nhận quota đã phục hồi trong Firestore Usage. Ghi ngày, múi giờ biểu đồ và tổng Document Reads. Dừng demo cũ, đóng app trên cả hai AVD và tạm dừng các job dùng chung project nếu có quyền. Giữ danh sách hai email demo mặc định.
2. Chạy lệnh launcher ở trên với thêm `-SingleAvd -Serial emulator-5554` hoặc serial x86_64 thực tế. Script ghi mốc UTC đầu/cuối của 60 giây backend chạy idle trước khi mở app trên AVD đã chọn. Sau khi app mở, đăng nhập một lần, vào Conversations, mở đúng một phòng đã có sẵn và tải tối đa một trang tin nhắn. Kết thúc phiên bằng `-Stop`.
3. Đợi Firebase Console cập nhật rồi so sánh Document Reads thực tế với mốc UTC và log `Firestore` của từng giai đoạn. Chỉ thử hai AVD khi cả idle và một AVD có số reads giải thích được, backend không báo quota hoặc cảnh báo tốc độ lặp lại, app không crash/ANR. Sau đó chạy launcher bỏ `-SingleAvd`, thử một lượt Matching → Ready → Chat và dừng. Khi số Console chưa cập nhật hoặc chưa tách được lưu lượng nền, giữ nguyên giai đoạn hiện tại.

| Giai đoạn | UTC / múi giờ Console | Document Reads trước → sau / chênh lệch | Reads ước tính trong log | Lỗi, crash/ANR, kết nối |
| --- | --- | --- | --- | --- |
| Backend idle 60 giây | — | — | — | — |
| Một AVD | — | — | — | — |
| Hai AVD, sau khi qua bước một AVD | — | — | — | — |

**Các ngưỡng cục bộ** gồm cảnh báo ở 200 và chặn RPC đọc mới ở 600 reads ước tính trong cửa sổ một phút. Ngưỡng 12.000 dùng cửa sổ **24 giờ riêng của laptop**, gộp các lần chạy demo và lệnh audit trên cùng tài khoản hệ điều hành. Các số đếm, cửa sổ phút và cooldown 120 giây sau `RESOURCE_EXHAUSTED` được lưu ở `%LOCALAPPDATA%\EZone\FirestoreSafety\ezone-afa80\budget.json`. Restart giữ nguyên các giới hạn. Nếu tiến trình trước dừng khi RPC còn chạy, lần sau tạm dừng 120 giây và trừ thêm một khoản dự phòng 600 vào ngân sách cục bộ. Ghi lỗi checkpoint sẽ chặn RPC mới. Giữ nguyên checkpoint khi chuyển từ một sang hai AVD.

**Quota Firebase** là 50.000 document reads mỗi ngày theo lịch của Firebase. Log chỉ ước tính số đọc từ backend này, không bao gồm lưu lượng từ nơi khác, phí đọc index entries hoặc kết quả máy chủ chưa trả về. RPC đã chạy có thể vượt ngưỡng cục bộ, nên dùng Firebase Console để kết luận. Dừng phiên nếu gặp `RESOURCE_EXHAUSTED`, cảnh báo tốc độ liên tục, lượng reads tăng không giải thích được hoặc app không ổn định.

APK build offline dùng CA công khai hiện có. Khi chạy launcher, nó tạo cặp TLS mới và build lại APK tương ứng, nên kiểm tra hash mới cho chính phiên nghiệm thu.
