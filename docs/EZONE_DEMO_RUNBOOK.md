# EZone bundled local demo runbook

The bundled local demo uses disposable Firebase emulator data and runs without Metro. See the delivery report for the latest signed artifacts and Android acceptance results.

## 1. Prerequisites and artifact

Use PowerShell 7: `Get-Command pwsh` succeeded on this computer. The launcher uses .NET `ProcessStartInfo.ArgumentList`, so do not claim Windows PowerShell 5.1 compatibility. Open `pwsh` and run from the repository root:

```powershell
Set-Location 'D:\Quarter_3\Mobile Assignment\EZone'
$env:PATH = 'D:\Programs\AndroidSDK\platform-tools;' + $env:PATH
adb devices -l
adb -s emulator-5554 emu avd name
adb -s emulator-5554 shell getprop sys.boot_completed
adb -s emulator-5554 shell getconf PAGE_SIZE
```

The preferred existing AVD is EZone_API35_Standard, boot 1, page size 4096. Set `$deviceSerial` to an authorized device shown by ADB. A compatible ARM64 phone uses the same guarded endpoints over USB ADB reverse. Verify its ABI before installation. Retain logs if a crash occurs.

The two WebRTC builds are debug-certificate-signed, nondebuggable `localDemo` APKs with the package `com.mobile_frontend.localdemo` and bundled JavaScript. With `$assets` set to the directory below, choose the artifact that matches the device ABI:

- ARM64 phone: `$assets\ezone-final-localDemo-arm64-v8a-6BAE1795.apk` (SHA-256 `6BAE1795DE76F251D0C583CDFCC8E0B6EADD20EE2CB174356F88CDA43F9B3B92`). Signature, ABI and 16 KB ZIP alignment passed. Installation and runtime still need an ARM64 device check.
- x86_64 emulator: `$assets\ezone-final-localDemo-x86_64-86332CF7.apk` (SHA-256 `86332CF77D62FE0A829E66F5C005CC694005CCA1727C5BECA9977F0A270742F2`). Signature, ABI and 16 KB ZIP alignment passed. Installed on EZone_API35_Standard.
- Earlier Android-tested x86_64 fallback: `$assets\ezone-before-safety-refinement.apk` (SHA-256 `42D32FFE8A3872C91FC9568EA2E0963E862774F131E06AAEAD2C1C51BDE0A933`).

Build the guarded integration host once. Set the device serial and install the matching existing APK.

```powershell
dotnet build Backend/WebChatEIU.IntegrationTests/WebChatEIU.IntegrationTests.csproj --no-restore
$assets = 'C:\Users\ASUS\.codex\visualizations\2026\11\03\01a1a050-d680-7563-ad6d-24673ec37966'
$deviceSerial = 'REPLACE_WITH_ADB_SERIAL'
adb -s $deviceSerial shell getprop ro.product.cpu.abilist
$apk = Join-Path $assets 'ezone-final-localDemo-x86_64-86332CF7.apk'
# For ARM64, use 'ezone-final-localDemo-arm64-v8a-6BAE1795.apk'.
adb -s $deviceSerial install -r $apk
```

`install -r` preserves data for the same package. To rebuild inside `Mobile/android`, run `.\gradlew.bat assembleLocalDemo -PreactNativeArchitectures=arm64-v8a --offline`, or select `x86_64` for the existing AVD. Archive each ABI separately because Gradle reuses the same output path. Offline Gradle uses cached dependencies. Build the integration host before starting the launcher, which invokes it with `--no-build`.

## 2. Start guarded local services

The approved model runtimes and FFmpeg tools already exist outside the repository on this computer. Do not redownload them, use production credentials, or run the normal production API host with demo flags.

```powershell
$assets = 'C:\Users\ASUS\.codex\visualizations\2026\11\03\01a1a050-d680-7563-ad6d-24673ec37966'
pwsh -NoProfile -File Mobile/scripts/Start-LocalDemo.ps1 `
  -Bundled -Serial $deviceSerial `
  -SmartModelDirectory "$assets/smart-runtime" `
  -ModerationModelDirectory "$assets/moderation-model" `
  -MediaToolDirectory "$assets/ffmpeg-9.1/ffmpeg-9.1-essentials_build/bin"
```

Keep this terminal open. The script validates demo project/loopback configuration, removes production credential variables for child services, starts the existing Auth/Firestore emulators and integration-test ASP.NET host, starts both approved Python ONNX workers, maps Android ports and launches the APK. It does not edit App.jsx/index.js or start Metro in `-Bundled` mode. The fixture has a bounded 30-minute lifetime.

Required local ports: backend 5044, Firebase Auth 9099, Firestore 8085, Smart ONNX 5055, moderation ONNX 5056; Firebase tooling also uses 4405/4505/9150. Android uses ADB reverse for 5044 and 9099. No public Firebase project or paid service is involved. If any required port is occupied, identify its owner; do not kill unrelated processes.

In another `pwsh` terminal at the repo root:

```powershell
Invoke-RestMethod http://127.0.0.1:5055/health
Invoke-RestMethod http://127.0.0.1:5056/health
$fixture = Invoke-RestMethod -Method Post http://127.0.0.1:5044/api/test-dev-identity/bootstrap
$fixture | Select-Object email,password
adb -s $deviceSerial shell am start -n com.mobile_frontend.localdemo/com.mobile_frontend.MainActivity
```

The displayed credentials are disposable local fixtures; type them into the normal app Login. Do not save them, photograph them or enable browser password saving. The app has no bootstrap/fake-login button. Passwords/signing keys never enter navigation or logs. Local refresh tokens are encrypted in a separate Keychain service for same-run restoration; the original development-only launcher remains memory-only. After a new backend run, sign out of an old fixture and use the new credentials.

## 3. Rehearsal sequence

1. Show Welcome/Login, sign in, open Home/Chats/Profile. The bootstrap supplies one real disposable room. Explain session restoration by one bounded app force-stop/relaunch while the same services remain running, not by restarting the backend.
2. **Smart first:** open Smart Match, enter purpose “Find friends to discuss music” and interests “music, guitar”. Start search. In the host terminal:

   ```powershell
   $smart = Invoke-RestMethod -Method Post -ContentType application/json -Body '{}' `
     http://127.0.0.1:5044/api/test-dev-identity/local-partner-smart
   $smart | Select-Object status,reservationId
   ```

   If Waiting, this peer has queued before the phone; start the Android search and repeat this peer lookup only to observe its existing queue/reservation. Do not automatically repeat ambiguous Android matching writes. Once a reservation exists, press Ready on Android and submit the independent peer's Ready within the real 30-second window:

   ```powershell
   $body = @{reservationId=$smart.reservationId} | ConvertTo-Json
   Invoke-RestMethod -Method Post -ContentType application/json -Body $body `
     http://127.0.0.1:5044/api/test-dev-identity/local-partner-smart |
     Select-Object status,roomId
   ```

   Require server Matched and the verified Active room before entering Chat. There is no fabricated authoritative countdown or friendship percentage. The peer is a test-harness participant, not a second Android device. Smart ranking uses actual ONNX embeddings; the fixture's explicit music preferences are not an invented score.
3. Send benign text. Edit and Recall the sender's message within 15 minutes. Explain that owner role, room state and server checks remain authoritative. Reopen the room to show persisted history/draft isolation.
4. **Random with a different disposable peer:** start Random on Android before calling:

   ```powershell
   $random = Invoke-RestMethod -Method Post http://127.0.0.1:5044/api/test-dev-identity/local-partner-match
   $random | Select-Object status,reservationId
   ```

   Do not print the returned token. Android queued first so the new peer is the reservation's second participant. Press Android Ready, then immediately:

   ```powershell
   Invoke-RestMethod -Method Post -ContentType application/json `
     -Body (@{reservationId=$random.reservationId}|ConvertTo-Json) `
     http://127.0.0.1:5044/api/test-dev-identity/local-partner-ready |
     Select-Object status,roomId
   Remove-Variable random
   ```

   The peer helper creates disposable users only in this guarded test host. It is absent from production and is not an Admin authentication shortcut. No real student's account is used. Verify independent rooms remain in Chats; Unmatch one and show its Closed history. Do not blindly retry uncertain Ready/cancel/send operations.
5. **Moderation:** send only an explicitly synthetic evaluation sample. A sufficiently suspicious model result is held for PendingReview, not delivered and not a confirmed violation. Show the notice and Settings appeal. Use the separate Admin workflow below to inspect exact case evidence and explicitly confirm/dismiss. Prefer dismissal for normal rehearsals; enforcement demonstrations must remain separate deliberate Admin decisions.
6. Show the compact language icon, VI/EN choice and immediate copy updates without translating chat messages. Show self Profile/Edit and explain that chosen self avatar does not rewrite room identities.
7. Settings → Sign out → confirm. Verify Welcome returns and authenticated tabs disappear. The 30 November smoke observed the signed-out Welcome screen after the final APK was installed in place and reopened.

## 4. Admin and mutual reveal

The existing Admin interface is a separate web application. In a third terminal:

```powershell
Set-Location 'D:\Quarter_3\Mobile Assignment\EZone\Frontend\Chat'
$env:VITE_ADMIN_LOCAL_DEMO='true'
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 3000 --strictPort
```

Open `http://127.0.0.1:3000/admin.html`. Prepare a disposable local operator, then explicitly sign in. Never elevate the student account. Choose the exact Pending case, give an evidence-access purpose, inspect the minimal authorized evidence, and confirm or dismiss with the correct category. Ban/protective restriction are separate enforcement-authorized actions with reasons. Three credible reporters prioritize review; they never auto-ban. See `Frontend/Chat/ADMIN.md` and `Backend/MODERATION_PRIVACY_BOUNDARIES.md`.

Fresh final QA exercised these decisions through authorized HTTP operator calls, not a new browser walkthrough. Review the browser workflow before presenting it. Do not use the unauthenticated historical test-only review helper as evidence of Admin authorization.

Mutual Reveal requires both real room participants' explicit consent through `/api/firebase-chat-rooms/{roomId}/reveal/consent`. The phone can demonstrate its first consent and Pending state alone. Completing the reveal requires a separately authenticated local peer using that contract; there is no auto-consent button. Fresh final QA used an independent authenticated HTTP peer to consent and then verified authorized aliases in the phone. Until that peer is prepared, present Pending honestly. Revealed media/location controls are gated by actual server mutual consent.

## 5. What not to promise

Use the report to distinguish previously observed Android behavior from current acceptance. The reliable fallback is Login → Random Match → Ready → Chat → Edit/Recall → mutual Reveal → AI Smart Matching → AI moderation → Admin review → Appeal. Leave calling disabled if the rehearsal cannot demonstrate media between two peers. Media storage is local/private and demo-gated. Production signing, public hosting, push delivery and institutional retention approval remain outside this rehearsal.

### Foreground calling rehearsal

1. Build the integration test host and run the bundled launcher command above with `-Calling -PeerSerial $peerSerial` appended. Set `-Serial` to the first device. Calling is off by default. Install the matching ABI build on both devices. The launcher preflights both serials, maps only demo ports on each, and restores the prior mappings on shutdown.
2. From the host, run `POST http://127.0.0.1:5044/api/test-dev-identity/bootstrap` followed by `POST http://127.0.0.1:5044/api/test-dev-identity/calling-partner` using `Invoke-RestMethod -Method Post`. Sign in on each device using its own disposable credentials and open the common room. Both peers must consent to Identity Reveal in the app.
3. While both apps are active, start a voice call from the Revealed Chat header and answer on the second device. Verify audible speech in both directions, then check mute and hang-up. Repeat using video and check both remote views, camera off/on, and front/rear switching. The Connected label is gated on WebRTC connection, arrival of the expected remote tracks, and both peers reporting readiness. SDP/ICE exchange alone is insufficient evidence.
4. The current ICE configuration uses local host candidates. Put both peers on a trusted Wi-Fi network that allows direct client-to-client UDP. ADB reverse carries the two HTTP ports. WebRTC media needs its own reachable path between the phones. An emulator may be behind a virtual NAT even when its Windows host is on the same Wi-Fi. STUN can discover external addresses. Networks that block direct paths need approved TURN infrastructure and short-lived credentials. Background ringing and push notifications are unavailable.
5. Check Decline and let one invitation time out. Deny microphone or camera permission on a disposable test device, then verify capture stays off. For cleanup, hang up, background the app, and close the room from a participant session. Confirm the camera and microphone indicators go off and no stale call remains after sign-out. Restore any second-device ADB mappings added for this rehearsal when finished.

Identify the second peer and its ABI first:

```powershell
adb devices -l
$peerSerial = 'REPLACE_WITH_SECOND_ADB_SERIAL'
adb -s $peerSerial shell getprop ro.product.cpu.abilist
adb -s $peerSerial reverse --list
```

The localDemo records ICE and peer states, selected candidate types, track types, inbound counts and release events. Capture just the EZone diagnostics from each app process:

```powershell
$appProcessId = (adb -s $peerSerial shell pidof com.mobile_frontend.localdemo).Trim()
adb -s $peerSerial logcat --pid=$appProcessId -d -s ReactNativeJS:I '*:S' |
  Select-String '\[EZone WebRTC\]'
```

Use the state logs to diagnose negotiation alongside two independent observations of audible speech and live camera frames. The logs contain no SDP, candidates, device IPs, identifiers, or credentials.

If a crash/ANR occurs, capture `adb -s emulator-5554 logcat -d` and crash buffer into a private temporary folder. Record package, timestamp, focus/window and Activity state; do not run uncontrolled restart loops or make speculative Hermes/Fabric changes.

## 6. Stop owned services safely

Sign out in the app first when possible. In a separate root terminal:

```powershell
pwsh -NoProfile -File Mobile/scripts/Start-LocalDemo.ps1 -Stop -Bundled -Serial emulator-5554
```

Wait for the owning launcher terminal to finish. It shuts down its test host/emulators/workers, removes its ADB mappings and bounded private media artifacts, and force-stops only its app package. It leaves the AVD and unrelated services intact. Stop the Admin Vite terminal with Ctrl+C. Do not delete shared caches or kill arbitrary node/java/adb processes. If the backend was already stopped before logout, the separate encrypted disposable refresh token can remain until normal sign-out; do not mistake app force-stop for credential deletion.

Before the defense, rehearse once using this APK rather than rebuilding unnecessarily. Keep a recording/screenshots of actual successful local operation as a fallback, clearly labeled as recorded evidence.
