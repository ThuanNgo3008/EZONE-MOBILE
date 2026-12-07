# EZone 2.0 — Anonymous Campus Social & Peer Connection Platform

**EZone 2.0** is an anonymous peer-to-peer social connection platform designed for Eastern International University (`@eiu.edu.vn`) students. Students sign in with verified university accounts, match randomly or semantically by conversation topic under anonymous animal personas, chat in real time, reveal registered profile names **only upon server-enforced mutual consent**, and communicate within a human-reviewed AI safety framework.

> **Product Scope:** EZone is a **friendship and campus social connection** platform—not a dating app and not end-to-end encrypted (`Backend/WebChatEIU` processes messages for safety classification and case-scoped moderation evidence). Current verification covers the **guarded Local Demo stack** (Firebase Auth/Firestore emulators, local Kestrel host, local CPU ONNX workers, and Android `localDemo` APK); production Firebase deployment remains a separate milestone.

---

## Table of Contents

1. [Implemented Features & Verification Status](#1-implemented-features--verification-status)
2. [AI Architecture](#2-ai-architecture)
3. [Technology Stack](#3-technology-stack)
4. [Repository Structure](#4-repository-structure)
5. [Prerequisites](#5-prerequisites)
6. [Configuration & Environment Isolation](#6-configuration--environment-isolation)
7. [Running the Project Locally](#7-running-the-project-locally)
8. [Building the Android APK](#8-building-the-android-apk)
9. [Testing](#9-testing)
10. [Known Limitations](#10-known-limitations)

---

## 1. Implemented Features & Verification Status

EZone strictly separates verified local-stack capabilities from partially verified workflows and planned production work:

### Implemented & Verified on the Local Demo Stack
- **Authentication & Session Security:** Firebase REST sign-in, `@eiu.edu.vn` email validation, email verification enforcement, backend account eligibility validation (`/api/firebase-session/me`), Keychain-backed refresh-token restoration, and generation-fenced logout/account switching across a single root `NavigationContainer` (`OfficialApp.jsx`).
- **Random & AI Smart Matching:** Queue-based Random Matching and ONNX-backed Smart Matching sharing transactional 30-second reservations, heartbeat, and dual Ready confirmation before authorized `chatRooms` creation and `roomId`-only handoff.
- **Real-Time Chat & Reconciliation:** ASP.NET Core SignalR (`/firebaseChatHub`) room-scoped notifications paired with Firestore persistence and authoritative REST reconciliation/deduplication across multiple simultaneous active rooms.
- **Real-Time Typing Indicators:** Ephemeral, room-scoped `SetTyping` / `RoomTypingChanged` SignalR events throttled on input, debounced after ~2.3s inactivity, cleared immediately on message send/room leave/disconnect, and never persisted to Firestore or leaked outside the active room.
- **Message Edit & Recall:** Sender-owned 15-minute edit/recall window enforced server-side with version checking and preservation of immutable moderation/report evidence.
- **Mutual Identity Reveal (`registered-profile-visual-v4`):**
  - Each participant previews their own registered name and can explicitly include their major code, cohort, birth year or profile photo when those values are available. Optional fields start off. The app displays the registered major code.
  - The server validates the profile version and consent epoch, snapshots the selected values, and returns the partner's disclosure only after mutual consent in the authorized Active room. Email, phone, UID and full birth date are excluded. An authorized profile photo is delivered through the protected room endpoint. Otherwise the app uses initials.
  - The Lavender thread, resting card borders and staged reveal carry through to the authorized Conversation, Chat, Room Details and Call surfaces. Existing version 1–3 disclosures keep their original scope. Changing a profile does not upgrade or expand a prior consent.
- **Profile & 13 Original Animal Avatars:** Profiles support 13 custom SVG animals (`Fox`, `Panda`, `Cat`, `Bear`, `Owl`, `Koala`, `Bunny`, `Hamster`, `Penguin`, `Shiba`, `Raccoon`, `Red Panda`, `Capybara`). New reservations snapshot the server-allowlisted selections. Only the reservation members see the paired animals, and room creation carries the same selections into Chat. `User1` and `User2` still determine message ownership. For older records and accounts without a selection, the role defaults are Fox and Panda.
- **AI Moderation and Safety & Support:** Local toxicity inference holds flagged messages for review. Settings links to My Reports and My Appeals. Report history is paginated by the caller's authenticated identity and projects only the reason category, date, reference and a neutral review status. Appeals shows recent submitted cases and retains the existing support-only account appeal route for banned users.
- **Admin Moderation Web Workspace (`/admin.html`):** Separate React/Vite case-review dashboard for `PendingReview` AI flags, user reports, 3-reporter priority review, case-scoped audit logs, restriction/ban actions, and appeal adjudication.
- **Bilingual Localization (VI / EN):** Settings shows the saved language in a list row, with a compact choice menu and immediate updates. The language preference persists in `AsyncStorage`. First launch uses device locale detection with Vietnamese as the fallback.
- **Voice & Video Calling UI + WebRTC Signaling:** Opt-in authenticated SignalR call signaling (`FirebaseCallSignaling`), `react-native-webrtc` peer session management (`callSession.js`), `CallAudioModule.kt`, light-Lavender `LiveCall` voice interface with 3 concentric rings and speaker/end/mute circular controls, connection-lost recovery (`Return to chat` / `Retry call`), and edge-to-edge remote video with PiP local preview.

### Implemented / Partially Verified
- **Protected Media & Location Sharing:** In authorized Revealed Chat, the attachment sheet offers Camera & Photos and Share Location. The in-app Android Camera2 screen opens with a shutter, a close control, and a camera switch when both lenses are available. Camera and the system photo picker return to the same image review. Camera permission is requested when launching capture. Android's picker grants access to the selected file.
  - Location checks the device switch and foreground permission, then waits for a new provider fix. It shows the coordinates and reported accuracy. The user confirms that point before sending or waits for a new point if the preview is older than one minute. Emulator location is simulated, so configure a test point before requesting a fix. The sender can stop an active share in its chat bubble. The foreground lease expires without continued background collection. No map tiles are bundled. The coordinate preview can hand off to an installed map app through the explicit **Open in maps** action.
  - Edit Profile uses the same capture and review flow. Photo selection remains a draft until **Save**. See the Local Demo runbook for the FFmpeg/FFprobe configuration required by protected media and profile-photo processing.
  - Two Android API 35 x86_64 emulators verified camera capture and retake, Gallery review, authorized delivery and reopening an image, one-time location, and stopping a live location from its message card. Camera availability depends on the device and its Android camera provider.
- **End-to-End Voice Speech & Two-Peer Live Calls:** WebRTC signaling, two-way video rendering, camera switching, and RTP transport have been exercised on Android emulators in prior runs; audible two-way voice speech on physical audio hardware and ARM64 physical-device qualification remain open.
- **Full Native Registration & Report Submission Smoke:** Endpoints and UI screens are implemented and tested offline/integration-tested, while end-to-end email-link verification and fresh native report submission were not re-executed in the final device smoke.

### Planned / Production-Blocked
- **Production Firebase Deployment (`ezone-afa80`):** Production service-account credentials, Firestore composite indexes, security rules, IAM roles, Admin MFA, and HTTPS hosting are intentionally unprovisioned in this repository.
- **Production Calling & Scaling Infrastructure:** TURN relay servers (current WebRTC relies on host ICE candidates), SignalR multi-instance backplane, push notifications, institutional data-retention/legal-hold policy, and production Android release keystore signing.

---

## 2. AI Architecture

EZone runs **two isolated local CPU Python ONNX inference services** outside Firestore transactions (`Backend/SmartMatchingAI/`), avoiding external paid APIs and ensuring AI never acts as an unreviewed authority:

| Service | Port | Model & Format | Role & Policy Guardrails |
| --- | --- | --- | --- |
| **Smart Matching Worker** (`server.py`) | `127.0.0.1:5055` | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (`onnx/model_quint8_avx2.onnx`, `onnxruntime==1.23.2`) | Generates mean-pooled, L2-normalized **384-d embeddings** separately for conversation `purpose` (1–160 chars) and `interests` (1–10 items). Ranks up to 24 waiting same-mode candidates by average cosine similarity (`>= 0.4` each, `>= 0.5` average). Never receives UIDs, emails, names, or chat history; does not fabricate compatibility percentages. |
| **Text Moderation Worker** (`moderation_server.py`) | `127.0.0.1:5056` | `Horizon-Labs/multilingual-toxicity-small` (`onnx/model_quantized.onnx`) | Classifies chat text and produces review signals (`PendingReview` holds) for human moderators. **AI predictions never automatically warn, restrict, or ban users**—only explicit human Admin decisions issue enforcement. |

Both workers verify pinned SHA-256 checksums (`model_manifest.json`, `moderation_manifest.json`) on startup and make zero inference-time external network calls.

Smart Match currently takes a conversation purpose and interests together. The API requires both fields and ranks both embeddings. Separate registered-interests-only and conversation-topic-only modes would require a server-owned mode contract and mode-specific scoring and validation. Local MiniLM checks ranked Vietnamese and English paraphrases and cross-language equivalents above an unrelated control. Commercial intent and explicit negation could still admit a candidate in the tested examples, so both participants still make the final choice through Ready.

---

## 3. Technology Stack

| Layer | Technologies & Key Packages |
| --- | --- |
| **Mobile (Android)** | React Native CLI `0.86.0`, React `19.2.3`, React Navigation (`@react-navigation/native` `^7.3.8`, `native-stack`, `bottom-tabs`), `@microsoft/signalr` `^10.0.0`, `react-native-webrtc` `124.0.8`, `react-native-svg` `15.16.1`, `react-native-keychain` `^10.0.0`, `react-native-safe-area-context` `^5.5.2`, `react-native-image-picker` `^8.2.1`, AsyncStorage `^3.1.1`, Kotlin native modules (`CallAudioModule.kt`, `EZoneEnvironmentModule.kt`, `SecureSharingModule.kt`) |
| **Backend API & Realtime** | ASP.NET Core 8 (`net8.0`), SignalR, `FirebaseAdmin` `3.7.0`, `Google.Cloud.Firestore` `3.13.0`, `Microsoft.AspNetCore.Authentication.JwtBearer` `8.0.8`, Swashbuckle Swagger `6.6.2` |
| **Admin Web Workspace** | React `^18.3.1`, Vite `^7.3.1`, Tailwind CSS `^3.4.17`, Radix UI primitives, `@microsoft/signalr` `^10.0.0`, `lucide-react` `^0.469.0`, ESLint `^9.39.4` |
| **AI Services** | Python 3.12, `onnxruntime==1.23.2`, `tokenizers`, `numpy`, Hugging Face ONNX quantized models |
| **Testing & Tooling** | xUnit (`WebChatEIU.Tests`, `WebChatEIU.IntegrationTests`), Jest `^29.6.3` + `react-test-renderer`, Node built-in test runner (`node --test`), Firebase Auth & Firestore Emulators, Gradle `9.3.1`, ADB |

---

## 4. Repository Structure

```text
EZone/
├── Backend/
│   ├── WebChatEIU/                    # ASP.NET Core 8 Web API, SignalR Hubs, Services, Controllers
│   │   ├── Controllers/               # Auth, Session, Matching, Chat, Reveal, Sharing, Profile, Admin
│   │   ├── Hubs/                      # FirebaseChatHub, FirebaseChatConnections, FirebaseCallSignaling
│   │   ├── Models/                    # Firestore & domain models
│   │   └── Services/                  # Business logic, transactions, moderation & reveal enforcement
│   ├── WebChatEIU.Tests/              # Offline backend unit & protocol tests (xUnit)
│   ├── WebChatEIU.IntegrationTests/   # Guarded localhost Kestrel + Firebase emulator integration tests
│   ├── SmartMatchingAI/               # Local Python ONNX workers, manifests, setup & verify scripts
│   └── FirestoreEmulator/             # Local Firebase emulator configuration & rules
├── Mobile/                            # React Native Android application
│   ├── android/                       # Gradle config (localDemo / debug / release), Kotlin native modules
│   ├── scripts/                       # Start-LocalDemo.ps1 guarded stack orchestrator
│   └── src/
│       ├── app/                       # OfficialApp root, navigation (26 routes + Appeals), session, runtime
│       ├── features/
│       │   ├── auth/                  # Splash, Welcome, Login, Register, EmailVerification
│       │   ├── home/                  # Home entry hub
│       │   ├── matching/              # Random & Smart Matching, MatchingScene, ReadyConfirmation, MatchSuccess
│       │   ├── chat/                  # Chat rooms, Typing, Edit/Recall, Mutual Reveal, Voice/Video Call, Sharing
│       │   ├── profile/               # MyProfile, EditProfile (13 animals), Settings, Appeals, Logout
│       │   ├── information/           # CommunityGuidelines, AboutEZone
│       │   └── shared/                # Shared PresentationScreen helpers
│       ├── shared/                    # UI primitives, Lavender theme, 13 SVG animals, VI/EN i18n
│       └── dev/                       # Development-only QA wrappers & local Android bridge helpers
├── Frontend/
│   └── Chat/                          # React/Vite project hosting the separate Admin workspace (/admin.html)
├── docs/                              # Delivery report, runbook, defense guide, UX specs & UI prototypes
└── README.md                          # Project documentation (this file)
```

---

## 5. Prerequisites

- **Windows PowerShell 7 (`pwsh`)** (required by `Mobile/scripts/Start-LocalDemo.ps1`)
- **.NET 8 SDK** (`dotnet --version` 8.x)
- **Node.js `>= 22.11.0`** & `npm`
- **JDK and Android SDK**. The Windows build was exercised with JDK 21. Install platform-tools (`adb`), SDK Platform 36, Build Tools `36.0.0`, NDK `27.1.12297006`, and CMake `3.31.6` to match the Gradle configuration. The Local Demo has been tested on the standard API 35 Google APIs x86_64 emulator image.
- **Firebase CLI** (for local Auth emulator on port `9099` and Firestore emulator on port `8085`)
- **Python 3.12** with `tokenizers` and `numpy` (AVX2-capable CPU for ONNX runtime)
- **FFmpeg / FFprobe** (external binary directory, required only when testing media attachment upload/validation)

---

## 6. Configuration & Environment Isolation

EZone enforces **strict fail-closed separation** between local development and production:

- **Backend (`Backend/WebChatEIU/Program.cs`):** Refuses to start against production project `ezone-afa80` if `FIREBASE_AUTH_EMULATOR_HOST` or `FIRESTORE_EMULATOR_HOST` is set. Local emulator runs must use the guarded integration host (`Backend/WebChatEIU.IntegrationTests`).
- **Mobile (`Mobile/android/app/build.gradle` & `Mobile/src/app/runtime/environment.js`):**
  - Normal `debug` / `release` builds use `EZONE_LOCAL_DEMO=false` with blank service configuration. The separate `realFirebase` QA variant accepts `EZoneBackendUrl`, `EZoneFirebaseKey`, and `EZoneFirebaseProject`; it requires an approved HTTPS origin and public Auth API key for `ezone-afa80`. See [Mobile/LOCAL_DEMO.md](Mobile/LOCAL_DEMO.md) for the QA build command.
  - The `localDemo` build type targets `com.mobile_frontend.localdemo`, bundles JS, and communicates strictly over ADB-reversed loopback ports (`5044` backend, `9099` Firebase Auth emulator).
- **Admin Web (`Frontend/Chat/vite.config.js`):** Local Vite proxy to `127.0.0.1:5044` and `127.0.0.1:9099` activates **only** when `VITE_ADMIN_LOCAL_DEMO=true`. Production builds strip local bootstrap helpers and require explicit HTTPS `VITE_ADMIN_BACKEND_URL` and `VITE_ADMIN_FIREBASE_API_KEY`.
- **No secrets in Git:** Service account credentials, private signing keys, and downloaded ONNX weights live strictly outside source control.

---

## 7. Running the Project Locally

### 7.1 Install Dependencies & Set Up Local AI Runtimes

1. **Backend dependencies & build:**
   ```powershell
   dotnet restore Backend/WebChatEIU.IntegrationTests/WebChatEIU.IntegrationTests.csproj
   dotnet restore Backend/WebChatEIU.Tests/WebChatEIU.Tests.csproj
   dotnet build Backend/WebChatEIU.IntegrationTests/WebChatEIU.IntegrationTests.csproj --no-restore
   ```

2. **Mobile, Admin and Firebase Emulator JS dependencies:**
   ```powershell
   npm --prefix Mobile ci
   npm --prefix Frontend/Chat ci
   npm --prefix Backend/FirestoreEmulator ci
   ```

3. **Download & verify local ONNX models (external directories outside Git):**
   ```powershell
   python Backend/SmartMatchingAI/setup_runtime.py --directory "<path-to-smart-runtime>"
   python Backend/SmartMatchingAI/setup_moderation.py --directory "<path-to-moderation-model>"
   ```

### 7.2 Start the Guarded Local Demo Stack (Android Emulator + Backend + AI + Emulators)

With an Android emulator running (e.g., `EZone_API35_Standard`) and `app-localDemo.apk` installed:

```powershell
pwsh -NoProfile -File Mobile/scripts/Start-LocalDemo.ps1 `
  -Bundled -Serial emulator-5554 `
  -SmartModelDirectory "<path-to-smart-runtime>" `
  -ModerationModelDirectory "<path-to-moderation-model>" `
  -MediaToolDirectory "<path-to-ffmpeg-bin>"
```

- Required loopback ports: `5044` (Backend), `9099` (Auth Emulator), `8085` (Firestore Emulator) and Firebase CLI ports `4405`, `4505`, `9150`. Ports `5055` and `5056` are needed when starting the corresponding AI workers. The model and media flags are optional. For the authorized two-device call demo, add `-Calling -PeerSerial <second-adb-serial>` and install the APK on both devices first.
- To generate disposable local test credentials for manual sign-in on the emulator (after stack startup):
  ```powershell
  Invoke-RestMethod -Method Post http://127.0.0.1:5044/api/test-dev-identity/bootstrap | Select-Object email, password
  ```
- Stop all stack-owned processes cleanly when finished:
  ```powershell
  pwsh -NoProfile -File Mobile/scripts/Start-LocalDemo.ps1 -Stop
  ```

### 7.3 Start the Admin Moderation Web Workspace

In a separate terminal while the Local Demo backend/emulators are running:

```powershell
Set-Location Frontend/Chat
$env:VITE_ADMIN_LOCAL_DEMO='true'
npm run dev -- --host localhost --port 3000 --strictPort
```

Open `http://localhost:3000/admin.html` and use the **disposable local operator** available only in `VITE_ADMIN_LOCAL_DEMO=true` mode. The current Vite build contains only this Admin workspace; the old student-facing web chat is retired.

---

## 8. Building the Android APK

To build the standalone bundled x86_64 Local Demo APK (signed with the Android debug certificate; runs without Metro):

```powershell
Set-Location Mobile/android
.\gradlew.bat assembleLocalDemo -PreactNativeArchitectures=x86_64 --offline
```

Output path:
`Mobile/android/app/build/outputs/apk/localDemo/app-localDemo.apk`

Verify the APK and record its checksum from the repository root. Set `$androidBuildTools` to the installed Android SDK build-tools version.

```powershell
$apk = 'Mobile/android/app/build/outputs/apk/localDemo/app-localDemo.apk'
& "$androidBuildTools/apksigner.bat" verify --verbose $apk
& "$androidBuildTools/zipalign.exe" -c -P 16 4 $apk
Get-FileHash -LiteralPath $apk -Algorithm SHA256
```

Use `adb devices -l` to confirm the intended emulator serial before installing.
```powershell
adb -s emulator-5554 install -r Mobile/android/app/build/outputs/apk/localDemo/app-localDemo.apk
```

---

## 9. Testing

Offline unit, UI, localization, navigation, session, matching, chat and Admin tests run without Firebase emulators. The guarded integration suite uses the separate commands below.

```powershell
# 1. Backend offline unit & protocol tests (149 tests)
dotnet test Backend/WebChatEIU.Tests/WebChatEIU.Tests.csproj --no-restore

# 2. Mobile Jest suites (run per feature/area config)
npm --prefix Mobile test -- --config src/shared/ui/__tests__/jest.config.cjs
npm --prefix Mobile test -- --config src/shared/i18n/__tests__/jest.config.cjs
npm --prefix Mobile test -- --config src/features/chat/integration/__tests__/jest.config.cjs
npm --prefix Mobile test -- --config src/features/chat/data/__tests__/jest.config.cjs
npm --prefix Mobile test -- --config src/features/matching/data/__tests__/jest.config.cjs
npm --prefix Mobile test -- --config src/app/navigation/__tests__/jest.config.cjs
npm --prefix Mobile test -- --config src/app/session/__tests__/jest.config.cjs
npm --prefix Mobile test -- --config src/app/runtime/jest.config.cjs

# 3. Admin Web unit tests, lint, and Vite production build
node --test Frontend/Chat/src/admin/adminClient.test.js
Push-Location Frontend/Chat
npx --no-install eslint -c admin.eslint.config.js src/admin
npm run build
Pop-Location
```

For a focused Reveal and typing integration run, stop the Local Demo first. In a dedicated PowerShell terminal, run the following with the `demo-ezone-regression` Firebase emulator project. Other guarded suites may have additional prerequisites, such as `EZONE_MEDIA_TOOLS` for sharing tests.

```powershell
$env:EZONE_TEST_PROJECT_ID = 'demo-ezone-regression'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085'
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
$env:GOOGLE_APPLICATION_CREDENTIALS = $null
$env:FIREBASE_TOKEN = $null
Set-Location Backend/FirestoreEmulator
node node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --only firestore,auth --project demo-ezone-regression --config firebase.json 'dotnet test ../WebChatEIU.IntegrationTests/WebChatEIU.IntegrationTests.csproj --no-build --no-restore --filter "FullyQualifiedName~IdentityRevealTests|FullyQualifiedName~TypingSignalTests"'
```

> **Note:** `Mobile/src/dev/__tests__/` contains legacy development-gate checks (`navigationQA.test.jsx`, `sessionIntegration.test.jsx`) that pre-date `App.jsx` mounting `OfficialApp` directly, and `localAndroid.test.jsx` lacks native module mocks in its isolated config.

---

## 10. Known Limitations

- **Single-Instance SignalR Coordination:** Connection and typing/room-group state is process-local (`FirebaseChatConnections`); horizontal scaling requires an external SignalR backplane and distributed revocation coordination.
- **Bounded REST & AI Queries:** Smart Matching ranks up to 24 waiting candidates ordered by document ID; SignalR message reconciliation is bounded and does not guarantee arbitrary offline gap replay.
- **No End-to-End Encryption:** Messages are stored in Firestore and checked by local moderation ONNX / human case review.
- **WebRTC Host Candidates & Audible Audio Qualification:** Peer calling currently lacks TURN servers for restrictive NATs, and audible two-way speech on physical mobile hardware remains unverified in emulator testing.
- **Intermittent Local Emulator / Native Risks:** Prior Android test runs documented a historical intermittent React Native Fabric startup SIGSEGV and an intermittent Firestore emulator transaction lock timeout during concurrent Random Matching stress runs.
- **Production Readiness:** Production Firebase deployment (`ezone-afa80`), composite indexes, institutional retention policies, and release keystore signing remain open prerequisites before public release.

---

## Related Documentation

- [Final Delivery Report](docs/EZONE_FINAL_DELIVERY_REPORT.md)
- [Demo acceptance and team handoff — 04/12/2026](docs/FINAL_HANDOFF.md)
- [Local Demo Runbook](docs/EZONE_DEMO_RUNBOOK.md)
- [Architecture & Defense Guide](docs/EZONE_DEFENSE_GUIDE.md)
- [Admin Workspace Guide](Frontend/Chat/ADMIN.md)
- [Mutual Identity Reveal Specification](Backend/PHASE_MUTUAL_IDENTITY_REVEAL.md)
