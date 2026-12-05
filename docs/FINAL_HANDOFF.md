# EZone 2.0 — Bàn giao demo 04/12/2026

## Trạng thái nghiệm thu

| Hạng mục | Kết quả | Bằng chứng và giới hạn |
| --- | --- | --- |
| APK `realFirebase` và HTTPS loopback | PASS trên hai AVD | API 35, x86_64, trang 4 KB. Hai app khôi phục hai phiên riêng, mở cùng phòng Active đã Reveal hai phía. APK đã qua kiểm tra chữ ký và ZIP alignment. |
| Idle và bảo vệ quota | PASS trong phiên thử | Backend idle 60 giây có 3 lượt đọc ước tính từ cleanup. Không gặp `RESOURCE_EXHAUSTED` hoặc chạm ngưỡng chặn cục bộ. Số đọc Cloud chính xác cho từng pha vẫn **CHƯA KIỂM CHỨNG**. |
| Gửi và đọc một ảnh | PASS trên Android | Máy A chọn một PNG tổng hợp bằng Photo Picker, xác nhận ở Review Photo và thấy ảnh trong Chat. Máy B thấy cùng ảnh khi mở phòng. Chỉ gửi một lần. Upload, chống trùng và quyền đọc file riêng được kiểm tra lại bằng integration tests. |
| Thumbnail | PASS trong khoảng quan sát | Số RPC đọc nội dung ảnh giữ ở **12 → 12** trong 35 giây khi Chat còn mở. Cùng khoảng này tổng đọc ước tính của backend tăng **282 → 294** do các thao tác nền khác. Không thấy vòng lặp tải ảnh trong ca thử. |
| Gọi video và kết thúc | PASS trên hai AVD | Hai thiết bị hiển thị khung hình từ xa. Đổi camera trên từng máy làm khung hình màn chính đổi ở máy kia. Bấm kết thúc bên B hiển thị kết thúc bên A. Lần mời đầu hết hạn trong lúc xử lý quyền micro; lần thử tiếp theo kết nối được. |
| Gọi thoại và từ chối | PASS cho vòng đời trên hai AVD | Thử theo chiều B → A. Từ chối đồng bộ hai máy. Sau đó chấp nhận, cả hai lên trạng thái kết nối thoại, nút mute đổi trạng thái và kết thúc đồng bộ. |
| Tiếng nói nghe được hai chiều | CHƯA KIỂM CHỨNG | Trạng thái WebRTC Connected qua cổng kiểm tra remote track. Phiên này chưa có phép thử nghe và xác nhận lời nói từ đầu bên kia ở từng chiều. |
| Tài khoản EIU thứ ba | PASS trên Auth/Firestore Emulator. CHƯA KIỂM CHỨNG trên Cloud | Hai tài khoản trong allowlist vào được ở chế độ mặc định. Tài khoản EIU thứ ba bị từ chối mặc định và vào được khi bật chế độ nhiều tài khoản. Tài khoản chưa xác minh vẫn bị từ chối. Cloud chỉ có hai hộp thư thử đã cấu hình. |
| Logout A → login B | PASS trong kiểm thử Mobile. CHƯA KIỂM CHỨNG trực tiếp trên AVD | Test kiểm tra phản hồi muộn, token, draft và dữ liệu phòng của tài khoản cũ. Hai AVD chạy hai phiên khác nhau trong thử gọi, nhưng chưa đăng xuất rồi đổi tài khoản trên cùng AVD. |
| AI Moderation tiếng Việt/Anh | PASS qua API cô lập với worker ONNX thật | Bốn mẫu tổng hợp. Hai câu lành tính dưới ngưỡng 0,80 và được lưu. Hai mẫu xúc phạm VI/EN đạt khoảng 0,85 và 0,96, bị giữ ở `PendingReview`. Số vi phạm đã xác nhận vẫn bằng 0, không phát sinh hạn chế hoặc ban. |
| Report → Admin Review → Warning / Restriction / Ban → Appeal | PASS qua API với Firebase Emulator | Report đóng phòng được báo. Chỉ vai trò Admin đúng quyền được review hoặc ban. Kiểm tra cả Approve và Reject cho hạn chế và ban, khôi phục quyền khi duyệt và giữ lịch sử. Ngoài các kiểm thử backend, 13 test Admin client và build Vite đạt. Không chạy lại thao tác quản trị trên Cloud. |

Không ghi nhận crash hoặc ANR mới của EZone trong các phiên nghiệm thu trên. Buffer Android có một fatal signal lúc 18:11, trước khi bắt đầu kiểm thử hôm nay lúc 18:36. Các dịch vụ Cloud và emulator Firebase do đợt kiểm thử khởi động được dừng sau từng phiên. Dữ liệu và checkpoint quota được giữ lại.

## Số đo Firestore

Firebase Console cho project `ezone-afa80`, gói Spark, kỳ quota 04–05/12 theo GMT-8, hiển thị khoảng **1,8 nghìn → 3,1 nghìn reads** từ đầu đến cuối nghiệm thu. Chênh lệch hiển thị khoảng **1,3 nghìn reads**, gần tổng 1.346 reads ước tính trong log hai phiên. Console hiển thị **3 → 4 → 12 writes** ở ba lần quan sát. Số reads sau riêng pha một AVD vẫn hiện 1,8 nghìn ở ô 4 giờ, nên số tổng hợp và làm tròn không đủ để tách riêng đọc từ lần gửi ảnh. Truy vấn chỉ số Cloud Monitoring read-only trả HTTP 403. Không thay đổi IAM hoặc bật API/Billing để lấy thêm số liệu.

| Pha | Giờ Việt Nam | Số đo backend |
| --- | --- | --- |
| Idle, một AVD chưa mở app | 18:36:57–18:37:57 | 3 reads ước tính, 0 RPC nội dung ảnh |
| Một AVD, một phòng, một ảnh | 18:38–18:41 | 294 reads ước tính cộng dồn gồm idle và mở app. RPC thumbnail giữ nguyên 12 trong lần đo 35 giây sau khi ảnh hiện |
| Hai AVD, cùng phòng, gọi và nhận ảnh cũ | 18:44–18:51 | 1.052 reads ước tính. 3 cảnh báo 200 reads/phút, 0 lỗi quota, 0 lần chạm ngưỡng chặn. Có 36 RPC đọc gắn với StartCall và 432 gắn với UpdateCall trong toàn phiên |

Backend chặn lượt đọc mới ở 600 reads ước tính/phút hoặc 12.000 trong cửa sổ 24 giờ cục bộ, giữ checkpoint qua restart. Các mốc này độc lập với 50.000 document reads/ngày của Firebase. Số backend không gồm lưu lượng từ nơi khác hay đầy đủ index-entry charges. Với hai AVD, mỗi lần diễn tập chỉ chạy số cuộc gọi cần thiết rồi dừng launcher.

## APK và cách chạy demo

| APK trong `dist/realFirebase/` | SHA-256 |
| --- | --- |
| `app-realFirebase-two-AVD-39690A4E.apk` — bản chạy video hai chiều | `39690A4E0AFB530BD542AB2AF092B9B281309F620DA53ED5BC9E906EC5C80CB4` |
| `app-realFirebase-media-accepted-A01D191D.apk` — bản thử một ảnh | `A01D191DFC901887F3D75E5E3DBA0D7BF78D8434FBE235FD5D96077C770448FB` |
| `app-realFirebase-baseline-1EA151CB.apk` — bản dự phòng cũ | `1EA151CB5829B1C2FE519A01D29E2D3F506075945C3685596BBE9841473FB7B9` |

Các bản này là APK QA đã bundle JS, dùng `https://localhost:5443` qua ADB reverse. Launcher tạo CA riêng và build APK khớp với mỗi phiên. Cài riêng một APK lưu trữ sẽ cần backend có chứng chỉ tương ứng; dùng launcher để diễn tập lại. Thư mục `dist/` được Git bỏ qua, bàn giao APK riêng cùng checksum.

Trên laptop nghiệm thu, `-MediaToolsDirectory` nhận đúng thư mục sau. Đã chạy `ffmpeg.exe -version` và `ffprobe.exe -version`, cả hai là bản 9.1 essentials.

```powershell
$media = 'C:\Users\ASUS\.codex\visualizations\2026\11\03\01a1a050-d680-7563-ad6d-24673ec37966\ffmpeg-9.1\ffmpeg-9.1-essentials_build\bin'
pwsh -File Mobile/scripts/Start-RealFirebaseDemo.ps1 -OfflineBuild -SingleAvd -Serial emulator-5554 -MediaToolsDirectory $media

# Dừng phiên một AVD trước khi chạy dòng hai AVD. Giữ checkpoint quota.
pwsh -File Mobile/scripts/Start-RealFirebaseDemo.ps1 -Stop
pwsh -File Mobile/scripts/Start-RealFirebaseDemo.ps1 -OfflineBuild -Serial emulator-5554 -PeerSerial emulator-5556 -MediaToolsDirectory $media -Calling
```

Dùng các AVD hiện có `EZone_API35_Standard` và `EZone_API35_Standard_2`. Demo Cloud mặc định dùng hai inbox thử. Chỉ thử `-AllowVerifiedEiu` trong phiên riêng có tài khoản thử EIU thứ ba đã xác minh và được phép. Cờ này mở phạm vi tới tài khoản EIU hợp lệ, nên không dùng cho ca quay demo hai tài khoản. WebRTC foreground cần UDP trực tiếp giữa hai peer; chưa nghiệm thu TURN hay chuông gọi nền. Xem [thiết lập realFirebase](../Mobile/REAL_FIREBASE_DEMO.md) và [Admin demo cục bộ](../Frontend/Chat/ADMIN.md).

## Kiểm thử để tái lập

- Backend unit tập trung vào quota và Cloud demo account policy: 12 đạt. Bộ tích hợp cuối: 50 đạt, gồm Media, Call signaling, tài khoản EIU thứ ba, AI ONNX qua HTTP, Report và Admin/Appeal Approve–Reject. Mobile Jest cho session, Chat, runtime và i18n: 639 đạt. Admin client: 13 đạt. Build .NET, Android `realFirebase --offline` và Vite đều đạt.
- Dùng [bộ chạy Firebase Emulator đã khóa project](../Backend/FirestoreEmulator/README.md) cho các test HTTP/SignalR. Đặt `EZONE_MEDIA_TOOLS` tới thư mục FFmpeg hiện có để chạy nhóm Sharing. Test ONNX qua API chỉ chạy khi đặt `EZONE_RUN_REAL_MODERATION=1` và chạy worker [moderation_server.py](../Backend/SmartMatchingAI/moderation_server.py) từ runtime đã duyệt trên `127.0.0.1:5056`. Truyền đường dẫn runtime bằng `--directory`. Các test chỉ dùng Auth/Firestore Emulator `demo-ezone-regression`.
- Ca nghe thoại còn mở: bật đầu vào micro phù hợp trên hai thiết bị thử. Lần lượt cho A nói trong khi B tắt micro và nghe, rồi đổi chiều. Kiểm tra nghe mất khi mute và dừng khi bấm kết thúc. Không cần ghi âm hay kéo dài kết nối để xác nhận.

## Review code cho ba thành viên

1. **Android và session:** [OfficialApp](../Mobile/src/app/OfficialApp.jsx), [session adapter](../Mobile/src/app/session/sessionAdapter.js), [sharing hook](../Mobile/src/features/chat/integration/useSecureSharing.jsx), [call session](../Mobile/src/features/chat/data/callSession.js) và [native WebRTC](../Mobile/src/features/chat/data/nativeCallingMedia.js). Review vòng đời, tài khoản đổi giữa request, quyền micro/camera và cleanup.
2. **Backend và quota:** [Program](../Backend/WebChatEIU/Program.cs), [Read Guard](../Backend/WebChatEIU/Services/FirestoreReadGuard.cs), [checkpoint](../Backend/WebChatEIU/Services/FirestoreDemoBudgetFile.cs), [sharing](../Backend/WebChatEIU/Services/FirebaseSharingService.cs) và [call signaling](../Backend/WebChatEIU/Hubs/FirebaseCallSignaling.cs). Review số reads theo thao tác, transaction, quyền phòng và Revealed.
3. **Moderation và Admin:** [moderation service](../Backend/WebChatEIU/Services/FirebaseTextModerationService.cs), [Admin contracts](../Backend/WebChatEIU/Controllers/FirebaseAdminModerationController.cs), [web Admin](../Frontend/Chat/ADMIN.md) và [integration tests](../Backend/WebChatEIU.IntegrationTests/Moderation). Review quyền reviewer/enforcer, dữ liệu case tối thiểu, audit, Report và quyết định kháng nghị.

Trước khi chia sẻ code, đối chiếu `git status --short`, `git diff --stat` và `git ls-files --others --exclude-standard`. Tính cả các file nguồn chưa được Git theo dõi khi review. Loại khóa dịch vụ, .NET User Secrets, TLS private key, token, log có dữ liệu Chat, runtime model và thư mục build khỏi gói nguồn. Đợt này chưa commit hoặc push.
