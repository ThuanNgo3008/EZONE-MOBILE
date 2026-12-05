# Local AI Smart Matching milestone

## Actual AI and scope

Smart Matching uses the pretrained `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` multilingual transformer, exported by the model author to quantized ONNX. Revision, Apache-2.0 license and SHA-256 hashes are pinned in `model_manifest.json`. CPU inference uses `onnxruntime==1.23.2`; no PyTorch repair, paid API, remote inference or mobile model is involved. The original model card is https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2 .

The model produces mean-pooled, normalized 384-dimensional embeddings independently for the explicitly submitted conversation purpose and interests. Candidate ordering uses the average of their two cosine similarities. This is genuine pretrained semantic inference. It is **not** a model trained to predict friendship, an AffinityScore, a compatibility percentage, or a validated recommendation-quality claim.

The explicit provisional retrieval policy requires each similarity to be at least 0.4 and their average at least 0.5. These are hand-set eligibility thresholds, not learned probabilities. Quality, fairness, thresholds and broader Vietnamese-language performance need evaluation with consented synthetic evaluation sets before a production rollout. The smoke test establishes cross-language semantic behavior only.

## Data and security

Only purpose (1–160 characters) and 1–10 interests (1–60 characters each) enter inference. No UID, email, name, gender, cohort, chat text, location or inferred profile preferences are sent to the worker. Users are instructed to provide non-sensitive preferences; arbitrary free text is not automatically proven free of sensitive information. Do not enter real student data in this demo.

The worker binds only `127.0.0.1:5055`, verifies model hashes at startup and makes no inference-time network calls. It does not log request bodies. It is a trusted, single-process local development service, **not an authenticated public inference endpoint**. Model download is a separate explicit setup operation. Model weights and the virtual environment belong outside the repository. Loopback is not protection from hostile local processes.

Production JWT validation, account eligibility and session revocation checks remain intact. Smart HTTP endpoints use the existing `FirebaseUser` authorization policy. The development token exchange and private signing key remain exclusively in the integration-test assembly, outside Mobile and production registration. No live Firebase access is needed.

## API and reservation reuse

- `POST /api/firebase-smart-match/find`: `{ "purpose": "...", "interests": ["..."] }`; returns the established status/reservationId contract.
- `POST /api/firebase-smart-match/heartbeat`: no preference body; preserves the Smart search.
- `POST /api/firebase-smart-match/cancel`: queue-scoped cancellation of the requesting user's Smart search.
- Ready uses the existing `/api/firebase-match-reservations/{reservationId}/ready` endpoint. Both participants must confirm within the actual 30-second reservation window.

Smart and Random share transactional reservation/session ownership, account eligibility, previous-pair exclusion, Ready and persistent Active-room creation. Queue `MatchMode` separates them; missing historical mode defaults to Random. Changing mode/preferences during a live search requires cancellation. Per-search tickets are checked in the reservation transaction so inference finishing after cancellation/rejoin cannot reserve an old search. Inference is always outside Firestore transactions.

Successful Smart Ready now deletes only queue entries owned by that reservation, just as Random does; this was necessary for immediate rematching and to avoid retaining completed Smart queue preferences. Terminal stale Reserved entries do not prohibit a new mode once no live PendingReady session exists. Existing rooms survive matching and cancellation. Historical data is not migrated.

No suitable candidate means Waiting, never a silent Random fallback. Disabled/unavailable inference produces a controlled 503; a pre-join failure creates no queue/session. A later outage can leave an existing recoverable Waiting entry. Existing heartbeat/stale-waiting cleanup still applies. Preferences live in the queue for the search; no new long-term profile collection is introduced. Existing reservation Purpose storage follows the current reservation model.

## Query and deployment limitations

The bounded retrieval query is collection `randomMatchQueue`, `Status == Waiting`, `MatchMode == Smart`, ordered by document ID ascending, limit 25. At most 24 other fresh candidates are ranked per request. If an explicit composite index is required in the target Firestore project, its specification is `Status ASCENDING`, `MatchMode ASCENDING`, `__name__ ASCENDING`. Equality indexes may be merged by Firestore; the emulator does not establish production index deployment readiness. No index or data migration was deployed.

This bounded UID ordering is not a fairness policy and can miss suitable candidates outside the window. There is no waiting-time fairness guarantee, caching, inference batching across requests, rate limiter or production capacity benchmark. Each search/heartbeat can cause bounded queue reads, CPU inference and transactional candidate checks. The single-threaded worker can queue requests; the backend times out after 10 seconds and fails closed. CPU latency and abuse/rate limits need measurement and hardening before broader use. Cancellation cannot cancel already running CPU work. Existing account-check TOCTOU and Firestore emulator concurrency risks remain.

**The existing single-backend-instance deployment restriction remains in force**, including SignalR process-local session and room-subscription tracking. This phase does not implement distributed coordination. The backend exposes no authoritative Ready deadline or reservation-status GET; the UI does not invent either. Ambiguous POST outcomes are not automatically retried. Private room labels remain unpersisted. Smart Matching does not enable Identity Reveal or AI Moderation.

## Setup and local demo

Setup requires the existing Python 3.12 installation with `tokenizers` and `numpy` available and an AVX2-capable CPU. The isolated venv reuses those existing system packages and installs only the approved ONNX runtime and its transitive dependencies. It does not modify global Python packages. Run explicitly:

```powershell
python Backend/SmartMatchingAI/setup_runtime.py --directory '<external-model-directory>'
```

The script downloads only the two pinned public model artifacts and verifies SHA-256; it executes no remote model code. A different Python environment requires separate dependency review rather than automatic extra installs.

With the existing `EZone_API35_Standard` emulator running, an already-built integration-test assembly, and required demo ports free:

```powershell
pwsh -File Mobile/scripts/Start-LocalDemo.ps1 -SmartModelDirectory '<external-model-directory>'
# Separate terminal, after review:
pwsh -File Mobile/scripts/Start-LocalDemo.ps1 -Stop
```

The optional argument starts the owned local AI worker and enables Smart capability **only in the guarded test backend**. Omitting it preserves the existing AI-disabled demo. Smart capability appears after Local test login. Submit local fictional preferences, use the existing Local partner control to start the partner's English music/guitar search, then confirm both Ready actions. The same matching coordinator verifies the authorized Active room before offering Chat handoff. No duplicate session, Chat store or SignalR manager is created. Preferences are not placed in navigation parameters.

The launcher refuses occupied ports and never stops unrelated services. Shutdown stops owned AI/Metro processes, signals the guarded host for disposable fixture cleanup and shuts down its Firebase emulators. Normal application entry and release routing are untouched; all local authentication remains explicitly opted-in and development-only. Refresh credentials remain memory-only and logout clears them.

## Verification notes

Real ONNX smoke checks are run with `verify_model.py` against a separately started worker. The service/emulator tests use clearly named fake inference to exercise concurrency and authorization deterministically; frontend fake transports verify wiring, not model quality. Neither those tests nor the local host harness are Android-originated results.

The first focused run found a completed-Smart queue cleanup defect (44 passed, 1 failed). The ownership-preserving fix above resolved it. Subsequent runs passed 47 tests and, after adding cancellation/expiry and requester-race coverage, 50 tests. The first successful Firebase CLI run printed an unexpected-error footer after its successful test child and emulator shutdown; the final run shut down normally and all owned listener ports were verified released. The previously documented intermittent Random Match emulator lock timeout did not recur in these focused runs; it is not declared resolved.

A real ONNX-to-backend HTTP smoke check then exposed a transport defect that fake inference could not catch: `PostAsJsonAsync` used chunked transfer, whereas the bounded Python handler requires Content-Length. The backend now sends explicit length-delimited UTF-8 JSON. `SmartInferenceProtocolTests` protects the request framing and preference-only schema using a clearly labeled protocol stub. A restart action in the cancelled Smart presentation was also corrected to retain Smart preferences rather than defaulting to Random.

After correction, an actual host-originated local HTTP flow passed: Firebase Auth Emulator sign-in, test-only token exchange, production JWT/account eligibility middleware, Vietnamese preference submission, real ONNX comparison with the English partner fixture, shared reservation, first Ready -> Waiting, mutual Ready -> Matched, authorized room retrieval and room listing. It created room `YXO6foVOVmh34bGnOGv0` and retained the prior Active room (two rooms returned). These are disposable local identifiers, not production data. This was **not an Android-originated check**. Earlier local HTTP attempts timed out and a later partner request returned HTTP 500 before the framing defect was identified; those attempts are not counted as passes.

Real CPU model checks: 5 passed. Vietnamese music vs English music produced purpose cosine 0.7576 and interests cosine 0.9872, compared with unrelated programming 0.1206 and 0.0763. These synthetic comparisons are smoke evidence, not a quality benchmark.

Frontend verification: 1,004 passed, 0 failed, 0 skipped across Matching (84), Session (211), Chat data (188), Chat integration (68), Navigation (71), localization (25), developer preview/release isolation (122) and shared screens/components (235). Scoped ESLint and Babel compilation passed; the updated launcher parsed successfully. No dependency or Android native source changes were required.

Backend offline verification: 142 passed, 0 failed, 0 skipped, including the final Content-Length protocol regression. Guarded matching/Ready/HTTP emulator regression: 50 passed, 0 failed, 0 skipped. API, unit-test and integration-test projects compiled successfully with no warnings or errors. The additional one-test host harness is excluded from these regression totals; it only owned the real-model smoke environment. The existing room DTO's legacy `affinityScore: 0` field was not changed and must not be represented as an AI compatibility result.

The offline Android debug build was attempted but blocked before app compilation by an existing uncached Gradle dependency, `com.android.tools.lint:lint-gradle:31.12.0`. No dependency versions were changed or forced. This milestone therefore does not claim a successful fresh Android build. ADB reported no connected device, so Android UI, native stability and the new Smart flow were not exercised on an emulator.

Android Smart Matching runtime verification requires the existing standard AVD to be running. A successful debug build is not Android interaction evidence. Do not claim runtime results when ADB reports no device.

## Milestone source inventory

37 source/documentation paths were added or updated in this milestone (including this README and the Python bytecode ignore file). Model files, virtual environment, smoke scripts, output evidence and generated bytecode are not source additions.

Backend additions: `SmartMatchingAI/{.gitignore,README.md,model_manifest.json,setup_runtime.py,server.py,verify_model.py}`, `WebChatEIU/Services/FirebaseSmartMatchService.cs`, `WebChatEIU/Controllers/FirebaseSmartMatchController.cs`, `WebChatEIU.Tests/Services/{SmartMatchingPolicyTests.cs,SmartInferenceProtocolTests.cs}`, `WebChatEIU.IntegrationTests/Matching/SmartMatchingTests.cs`, `WebChatEIU.IntegrationTests/HttpSecurity/SmartMatchingHttpTests.cs`. Generated Python bytecode is ignored; no model weights or virtual environment are added to Git.

Backend updates: `WebChatEIU/Program.cs`, `WebChatEIU/Models/Firestore/FirebaseRandomMatchQueueEntry.cs`, `WebChatEIU/Services/FirebaseRandomMatchQueueService.cs`, `WebChatEIU/Services/FirebaseMatchReservationService.cs`, `WebChatEIU.IntegrationTests/HttpSecurity/{HttpSecurityHost.cs,AndroidLocalBridge.cs}`.

Mobile updates: `src/features/matching/data/{matchingApi.js,matchingCoordinator.js}`, `src/app/session/privateChatPorts.js`, `src/features/matching/screens/{SmartMatchingScreen.jsx,RandomMatchingScreen.jsx,ReadyConfirmationScreen.jsx,MatchSuccessScreen.jsx}`, `src/features/matching/components/MatchingLayout.jsx`, `src/features/matching/integration/{MatchingExperience.jsx,__tests__/matchingRoutes.test.jsx,__tests__/matchingUI.test.jsx}`, `src/features/home/screens/HomeScreen.jsx`, `src/shared/i18n/{en.js,vi.js}`, `src/dev/{IsolatedChatNavigationQA.jsx,localAndroidPorts.js,matchingRouteComponents.jsx}`, `scripts/Start-LocalDemo.ps1`. New Mobile test: `src/features/matching/data/__tests__/smartMatching.test.js`. Existing unrelated working-tree changes are preserved.
