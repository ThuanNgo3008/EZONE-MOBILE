# Triển khai EZone lên Google Cloud Run

Phương án này giữ ASP.NET Core 8, Firebase project `ezone-afa80`, Cloud Firestore và Firebase Cloud Messaging. Cloud Run cung cấp URL HTTPS cho Android và chuyển WebSocket đến SignalR. Bản đầu tiên phục vụ một nhóm demo được cấp phép.

## Trước khi tạo tài nguyên

1. Chọn project `ezone-afa80` trong Google Cloud Console. Kiểm tra **Billing** và chỉ liên kết tài khoản thanh toán sau khi chủ dự án duyệt ngân sách. Đặt cảnh báo chi phí trong **Billing → Budgets & alerts**. Cảnh báo không phải giới hạn chi tiêu. Cloud Build, Artifact Registry, Cloud Run, Secret Manager và Firestore đều có thể tính phí.
2. Sau khi được duyệt, bật Cloud Run, Cloud Build, Artifact Registry và Secret Manager trong **APIs & Services → Library**. Giữ Identity Toolkit, Cloud Firestore và Firebase Cloud Messaging API của project hiện tại. Chọn vùng Cloud Run gần vị trí cơ sở dữ liệu Firestore.
3. Tạo service account riêng cho runtime, ví dụ `ezone-run`. Gán quyền Firebase Authentication Admin, Cloud Datastore User và Firebase Cloud Messaging API Admin trong đúng project. Có thể dùng custom role chỉ chứa `cloudmessaging.messages.create` cho việc gửi FCM. Cấp người triển khai quyền dùng service account này. Cloud Run lấy Application Default Credentials từ service identity. Không tạo hoặc đưa key JSON vào container hay APK.
4. Trong Secret Manager, tạo `ezone-smtp-email` và `ezone-smtp-app-password` từ tài khoản SMTP demo đã duyệt. Chỉ cấp `roles/secretmanager.secretAccessor` cho runtime trên hai secret này. Dùng số phiên bản cụ thể khi gắn secret. Firebase Auth phải bật Email/Password và dùng mẫu email đúng project. Chuẩn bị hai hộp thư EIU có người kiểm thử kiểm soát.
5. Trong Cloud Logging, kiểm tra chính sách ghi request trước khi mở dịch vụ ra Internet. Không lưu URL có `access_token` của WebSocket và không bật log header `Authorization`, nội dung tin nhắn hoặc payload FCM. Nếu trình ghi request đưa query vào log, đặt exclusion cho request log chứa `access_token` trước khi chạy thử. Hiện tại Android SignalR hỗ trợ gửi bearer token qua header.

## Triển khai API tối thiểu

Các lệnh bên dưới dành cho người có quyền triển khai sau khi đã duyệt billing và cấu hình secret. Chạy Google Cloud CLI từ thư mục gốc repository. `asia-southeast1` là ví dụ. Đổi sang vùng đã chọn nếu cần.

```bash
PROJECT=ezone-afa80
REGION=asia-southeast1
SERVICE=ezone-api
RUNTIME_SA="ezone-run@${PROJECT}.iam.gserviceaccount.com"
SMTP_EMAIL_VERSION=1
SMTP_PASSWORD_VERSION=1

(cd Backend/WebChatEIU && gcloud meta list-files-for-upload)
gcloud run deploy "$SERVICE" --project "$PROJECT" --region "$REGION" \
  --source Backend/WebChatEIU --service-account "$RUNTIME_SA" \
  --port 8080 --allow-unauthenticated --min 0 --max 1 \
  --timeout 3600 --no-cpu-throttling \
  --set-env-vars 'ASPNETCORE_ENVIRONMENT=Production,Notifications__Enabled=false,ConversationInbox__UseActivityOrder=false,SmartMatching__Enabled=false,Moderation__Enabled=false' \
  --set-secrets "Gmail__Email=ezone-smtp-email:${SMTP_EMAIL_VERSION},Gmail__AppPassword=ezone-smtp-app-password:${SMTP_PASSWORD_VERSION}"

gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format='value(status.url)'
```

- Kiểm tra danh sách upload trước khi triển khai. `.gcloudignore` chỉ gửi Dockerfile và mã nguồn API. Hồ sơ cục bộ, cấu hình, ảnh tải lên, APK và tệp thông tin xác thực nằm ngoài build context gửi lên Cloud Build.
- Android cần quyền truy cập URL Cloud Run để đăng ký và đăng nhập. Quyền thành viên phòng, session Firebase và quyền Admin vẫn do ASP.NET Core kiểm tra. Kiểm tra `GET /healthz` trả 204 và `GET /api/firebase-session/me` không có bearer token trả 401 trước khi cấp APK. Dùng endpoint HTTPS từ `status.url`. Tránh bật HTTP/2 end-to-end cho cấu hình WebSocket này. [WebSockets trên Cloud Run](https://cloud.google.com/run/docs/triggering/websockets)
- SignalR hiện giữ kết nối và nhóm theo bộ nhớ tiến trình. Giới hạn một instance ở cấp dịch vụ, giữ 100% traffic trên một revision và tránh đổi revision khi đang có demo. Cloud Run có thể thay thế instance hoặc tạm thời vượt giới hạn, nên đây là cấu hình demo. WebSocket chịu timeout và cần kiểm thử kết nối lại. CPU luôn cấp khi instance còn chạy để worker dọn reservation có cơ hội chạy ngoài request. Với min 0, worker không chạy khi không còn instance. [Giới hạn instance](https://cloud.google.com/run/docs/configuring/max-instances)
- Bước triển khai tối thiểu giữ hai tính năng AI tắt cho đến khi hai container inference có sẵn. Đóng gói phiên bản ONNX hiện có, kiểm tra SHA-256 theo manifest của repo và chạy làm sidecar trong cùng instance Cloud Run. Smart Matching cần cổng 5055, Moderation cần 5056. Hai cổng chỉ dùng qua loopback. Xác minh cả hai `/health` nội bộ, đo cold start và bộ nhớ rồi mới bật `SmartMatching__Enabled=true` và `Moderation__Enabled=true`. Demo không nên mở rộng cho sinh viên ngoài nhóm kiểm thử khi chưa có moderation hoạt động.

## Bật FCM và nghiệm thu Android

1. Trong Firebase Console, kiểm tra Firestore Rules chặn truy cập trực tiếp từ ứng dụng vào `chatPushInstallations`. Tạo chỉ mục `UserId ASC, ExpiresAt ASC` cho collection này theo `Backend/FirestoreEmulator/firestore.indexes.json`. Chờ chỉ mục báo sẵn sàng trước khi bật `Notifications__Enabled=true`. Không thay toàn bộ Firestore Rules hay chỉ mục hiện hành.
2. Đặt `ORG_GRADLE_PROJECT_EZoneBackendUrl` thành URL HTTPS ở trên. Dùng bản `realFirebase` có `google-services.json` của `com.mobile_frontend.firebaseqa`. Xem lệnh cài Android trong [Mobile/LOCAL_DEMO.md](../Mobile/LOCAL_DEMO.md).
3. Từ hai thiết bị, đăng ký hai tài khoản EIU demo và mở link xác minh. Đăng nhập, kiểm tra phòng, ghép đôi và trao đổi tin nhắn. Kiểm tra thông báo foreground, đưa máy nhận ra nền, nhận FCM, nhấn thông báo rồi xác thực đúng phòng. Đăng xuất và thử lại với tài khoản khác để kiểm tra quyền truy cập. Lưu bằng chứng đã che thông tin cá nhân. Kiểm tra các trace trong Firebase Performance.
4. Nếu cần đổi thứ tự inbox trên toàn bộ dữ liệu, audit và bổ sung `InboxAt` theo runbook mobile trước khi bật `ConversationInbox__UseActivityOrder=true`. Duyệt chi phí đọc/ghi và chạy audit lại trước khi chuyển cờ. Media/Location hiện chỉ khả dụng ở local. NAT traversal qua Internet cho WebRTC cần cấu hình ICE/TURN và nghiệm thu hai thiết bị.

Để kết thúc buổi demo, đóng phiên trên hai thiết bị và kiểm tra usage trên Cloud Run, Cloud Build và Artifact Registry. Chỉ người quản trị được phép quyết định giữ hay thu hồi truy cập công khai và thời gian giữ các revision, ảnh container và secret.
