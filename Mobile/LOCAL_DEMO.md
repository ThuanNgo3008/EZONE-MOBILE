# Bundled EZone local development application

For the two-emulator demo using real Firebase Cloud and a laptop-hosted HTTPS backend, use [REAL_FIREBASE_DEMO.md](REAL_FIREBASE_DEMO.md).

Use [the final demo runbook](../docs/EZONE_DEMO_RUNBOOK.md) for the verified Windows commands and [delivery report](../docs/EZONE_FINAL_DELIVERY_REPORT.md) for actual results and limitations.

The `localDemo` Android variant runs the official root with bundled JavaScript and localhost Firebase, ASP.NET Core and ONNX services. It runs without Metro or source-entry edits. The `com.mobile_frontend.localdemo` package is debug-key-signed and nondebuggable, with separate ARM64 and x86_64 artifacts in the runbook.

Run the launcher in the installed PowerShell 7 on Windows. Pass an explicit ADB serial using `-Bundled -Serial <serial>`. For an authorized two-device rehearsal, add `-PeerSerial <second-serial>`. Add `-Calling` only for call testing. Both devices need the bundled APK installed first. ADB reverse forwards the local HTTP/auth ports. Direct WebRTC media needs a separate reachable peer path.

Normal debug/release configurations do not activate emulator authentication. All three `Mobile/App.jsx` QA/preview flags remain false.

The older [developer preview launcher documentation](src/dev/LOCAL_DEMO.md) describes the alternate Metro/development-only composition. That composition remains isolated and uses its existing memory-only test credentials. The bundled variant uses a separate encrypted Keychain namespace for same-run refresh-token restoration; passwords and signing keys are never stored in Mobile. A new backend run has new disposable identities/ephemeral signing; old sessions may require sign-out and a new sign-in.

## Disposable Android credentials

Keep the launcher running and wait for **Local demo running** before running the following command in a second PowerShell window. A connection error on port 5044 means the bootstrap could not reach the local backend, so check the launcher's startup output first.

```powershell
Invoke-RestMethod -Method Post 'http://127.0.0.1:5044/api/test-dev-identity/bootstrap' |
  Select-Object email, password
```

Use the returned email and password in the Local Demo app. For a new run use its new credentials. Stop the services from a second terminal using `pwsh -File Mobile/scripts/Start-LocalDemo.ps1 -Stop` from the repository root.

## Separate Firebase QA APK

1. In Firebase Console, open **ezone-afa80 → Project settings → General → Your apps**. Select the Android app whose package is exactly `com.mobile_frontend.firebaseqa`. If it does not exist, select **Add app → Android**, register that package, then download `google-services.json`. Save the file as `Mobile/android/app/src/realFirebase/google-services.json`. The file is ignored by Git. A service-account JSON is a different file and must never be put in Mobile.
2. Under **Authentication → Sign-in method**, enable **Email/Password**. Under **Authentication → Templates**, review **Email address verification** and **Password reset**. Firebase sends both emails. Keep the default hosted action handler unless you have configured an authorized custom action domain. Roll out the updated APK and backend together because older APKs call the retired resend endpoint.
3. After the ASP.NET Core HTTPS origin is reachable, set `ORG_GRADLE_PROJECT_EZoneBackendUrl` to that origin and run the following from `Mobile`.

```powershell
npx react-native run-android --mode realFirebase --appIdSuffix firebaseqa --no-packager --device emulator-5554
```

For a separate APK, run `gradlew.bat assembleRealFirebase -PreactNativeArchitectures=x86_64` from `Mobile/android`, or use `arm64-v8a` for an ARM64 device. The first build of the Firebase variant needs access to Google's Maven repository. Its debug-key-signed, bundled APK goes to `Mobile/android/app/build/outputs/apk/realFirebase/`.

Before the HTTPS backend exists, compile and check the Android Firebase SDK integration without producing an installable QA package:

```powershell
.\gradlew.bat :app:checkRealFirebaseAarMetadata :app:compileRealFirebaseKotlin '-PreactNativeArchitectures=x86_64'
```

The real build uses Firebase REST, secure refresh-token storage and the existing authenticated `/api/firebase-session/me` eligibility check. A Firebase Console user needs a verified enabled Auth account and an active Firestore profile with the same UID. App registration is the existing profile creation flow. Console-only accounts with missing profiles remain blocked. The real host requires server-side Application Default Credentials for the intended project and refuses emulator environment variables.

### Public ASP.NET Core host

For Google Cloud deployment, follow the [Cloud Run runbook](../docs/EZONE_CLOUD_RUN.md).

- Use an approved Linux host or container with managed HTTPS and WebSocket upgrade support for `/firebaseChatHub`. The existing Docker build context is `Backend/WebChatEIU`. Configure one application instance, `ASPNETCORE_ENVIRONMENT=Production`, an HTTPS reverse proxy, and a non-public backend listener. `GET /healthz` reports process liveness. A verified `/api/firebase-session/me` request checks application connectivity.
- Provide Application Default Credentials on the server through the hosting identity or a protected server-side credential mount. The current verification flow does not use backend SMTP: the app requests Firebase Authentication's `VERIFY_EMAIL` action and the backend independently syncs `EmailVerified` from Firebase Auth. Configure the Firebase Email/Password provider and verification-email template for the project; do not add Gmail SMTP secrets to the backend. Keep existing Firestore rules in place and deny mobile client access to `chatPushInstallations`. The Android app has no Firestore Admin access.
- The existing model workers must share the backend's loopback network namespace. MiniLM serves port 5055 and toxicity inference serves port 5056. Set `SmartMatching__Enabled=true` and `Moderation__Enabled=true` only after deploying the matching pinned workers and verifying their health. There is no remote inference dependency.
- Add the `chatPushInstallations` composite index from `Backend/FirestoreEmulator/firestore.indexes.json` without replacing live rules or existing indexes. Then turn on `Notifications__Enabled=true` on the real host. App foreground uses SignalR sound. Background FCM sends a generic private notification and a tap re-checks room access. Unregistered tokens are removed and registrations stop receiving after 30 days. Configure approved deletion for expired records separately.
- For global inbox order, budget a complete `InboxAt` migration and the two `chatRooms` composite indexes separately. The Cloud CLI requires `--audit-chat-inbox --max-docs N` (1–1000) for a bounded sample; a capped sample can never certify the whole collection. Only enable `ConversationInbox__UseActivityOrder=true` after verifying the migration and indexes are complete.
- Use two approved eligible test inboxes. On Android, register both users, open the verification links, sign in, match and exchange messages. Background the recipient, send a new message, open the notification, confirm the room, then log out and repeat with a second account. Confirm inbox and message-page traces in Firebase Performance. Device installation or an offline test does not verify Cloud delivery.
- Media and location endpoints still enforce the local-emulator boundary. Internet calling also needs an approved connectivity configuration and two-peer media acceptance.
