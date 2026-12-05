# Reusable local Android demo

Opt-in only. Normal `index.js`, `App.jsx` and `metro.config.js` are unchanged. No AI features are enabled by this milestone.

## Start / stop

Prerequisites: the existing EZone debug APK installed on the running **EZone_API35_Standard** AVD, existing npm dependencies, Java 21/Firebase emulator caches, .NET 8, ADB on PATH, and the existing integration-test host built. If its DLL is absent, build `Backend/WebChatEIU.IntegrationTests/WebChatEIU.IntegrationTests.csproj --no-restore` once with `dotnet build`.

Stop any normal Metro terminal with Ctrl+C first; port 8081 must be free. The launcher refuses occupied ports rather than stopping unrelated processes. From the repository root in PowerShell 7:

```powershell
pwsh -File Mobile/scripts/Start-LocalDemo.ps1
```

Use `-Serial emulator-5554` if needed. The launcher refuses another AVD name, occupied demo ports or an unfinished Android boot. It never creates, boots, reinstalls or reconfigures an AVD or APK.

Tap **Local test login** in the development rail. Existing Login/Register UI is not wired to a real registration workflow by this launcher. Use Home/Chats/Profile and the existing Chat/Matching routes. For matching, start Random Match and use **Local partner** to queue the disposable partner, then use the same control after reservation to confirm that partner. Confirm your own Ready within the real backend deadline. No authoritative countdown or synthetic Matched response is invented.

Stop from another terminal:

```powershell
pwsh -File Mobile/scripts/Start-LocalDemo.ps1 -Stop
```

The launcher signals the bounded test harness, waits for owned fixture cleanup and automatic Firebase emulator shutdown, stops only its Metro process and QA app, and restores the previous ADB reverse mappings. Logs and non-secret process metadata are under the printed `%TEMP%/EZone-local-demo/<run-id>` directory. Do not kill emulator/backend processes indiscriminately. If cleanup times out, inspect those logs before another run; occupied ports cause the next run to fail closed. Ctrl+C also enters the launcher's cleanup path; the separate `-Stop` command is preferred.

## Isolation

- Explicit local Metro **127.0.0.1:8081** uses `metro.local-demo.config.js`. Android Emulator connects to the Windows host at that port; ADB also maps device 8081 for loopback-based debug configurations. Normal Metro must be stopped first and is never killed by the launcher. To resume ordinary development after stopping the demo, run the normal `npm start` in Mobile.
- Only Android bundle requests explicitly containing `dev=true` select `index.local-demo.js`. Release requests are not rewritten. The alternate entry itself checks `__DEV__` before importing the local root; a release invocation falls back to the unchanged App.
- The existing test assembly supplies the loopback backend on **5044**, Auth Emulator on **9099**, and Firestore Emulator on **8085**, for **demo-ezone-regression** only. Production credentials are cleared from the child environment. Production Program.Main/authentication configuration is not modified or launched.
- Firebase emulator ID tokens remain unsigned. Only the guarded test host exchanges bootstrap-owned emulator identities for tokens signed by its ephemeral, process-local test key. No signer, arbitrary-token shortcut or test key is added to Mobile or production JWT configuration. This is trusted local development infrastructure, never a deployable authentication service.
- One existing VerifiedSessionProvider, Chat Store, Matching coordinator and SignalR manager are reused. Report/Unmatch mutations remain disabled in this local composition. AppState is real; user-generated text is not translated.

## Credential and restoration policy

Disposable passwords, ID tokens and refresh tokens are **not persisted** by this demo. Refresh storage is private process memory, still serialized and generation-checked by the existing session adapter. Logout clears it; integration disposal clears it even after cleanup failure and rejects late saves. A fresh app process deliberately restores **signed out**, without silently authenticating a fixture. Background/resume within the same process remains different from process restoration.

The earlier local-only Keychain namespace is no longer read or written. Production Firebase Keychain storage and its restoration architecture are unchanged. A backend/emulator restart creates a new disposable identity set and signing key; nothing promises cross-run session restoration. Do not export emulator data or credentials to turn this demo into persistent authentication.

## Remaining boundaries

This launcher makes previously verified local flows repeatable; it does not certify permanent emulator stability, complete missed-message recovery, idempotent sends, private-label persistence, distributed SignalR authorization or production readiness. Keep the single-instance restriction. Future AI Smart Matching and AI Moderation need separately approved backend contracts, authorization and tests; no mock AI success is connected here.

## Focused verification

Verified on EZone_API35_Standard: the launcher selected `index.local-demo.js` without entry edits, explicit Android login reached `/firebase-session/me` with HTTP 200, and an app-only process restart returned to Welcome without another authentication or eligibility request. Explicit login/logout returned to Welcome with SignalR disconnected. No new native crash or ANR was recorded in this bounded check. The documented `-Stop` command completed fixture/emulator cleanup and restored ADB mappings.

25 focused Jest cases passed (19 local-boundary/session-cleanup cases plus six existing release-preview gates), along with scoped ESLint, Babel compilation, PowerShell parsing and three text/binary/invalid Metro-readiness checks. No dependency installation, native build or broad regression suite was needed. Runtime testing corrected a byte-array status parsing issue and confirmed that this emulator needs host Metro port 8081; ADB reverse alone cannot redirect its direct host connection to a second Metro port.
