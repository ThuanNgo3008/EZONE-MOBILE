# AI Moderation MVP and Android build restoration

## Scope and deployment boundary

This is a functioning **local, human-reviewed moderation MVP**, not approval for autonomous punishment or production deployment. Existing authentication, Chat storage/notification, Random Matching, Ready, room closure and Firebase contracts are retained. No mobile administration screen or Web Admin Dashboard was created. Production inference defaults to disabled; explicit review/confirmation is restricted to guarded local emulator data. Existing confirmed decisions and chat restrictions remain enforced even when new inference is disabled.

All data used for verification was synthetic, with disposable Firebase Auth/Firestore Emulator users in `demo-ezone-regression`. No production Firebase, real credentials, paid AI service, deployment or Git commit/push was used.

## Approved model and runtime

- Model: [Horizon-Labs/multilingual-toxicity-small](https://huggingface.co/Horizon-Labs/multilingual-toxicity-small), revision `a3c77222591af24ff81425c84146741c869f7835`.
- Task: genuine multi-label toxic-comment classification, based on mmBERT-small (141M parameters), with seven sigmoid outputs: toxicity, severe_toxicity, obscene, threat, insult, identity_attack, sexual_explicit. This is not MiniLM similarity or an AffinityScore.
- License: Apache-2.0. The downloaded LICENSE is retained with the external model files. Artifact hashes and revision are committed-source candidates in `SmartMatchingAI/moderation_manifest.json`.
- Download: 268,416,934-byte quantized ONNX model, 34,363,286-byte tokenizer, 2,317-byte config and 11,358-byte license; approximately 303 MB total (289 MiB). Weights and environments stay outside the repository.
- Runtime: separately approved moderation-only venv using `onnxruntime==1.23.2`, `tokenizers==0.22.2`, and existing NumPy. CPU provider, two intra-op threads, one inter-op thread. No PyTorch, Transformers import, new mobile/.NET package, or GPU is required. The old tokenizer 0.15.2 could not read the model tokenizer, so the separate environment was required; Smart Matching and global Python packages were not upgraded.
- The venv inherits existing system packages. Pip reported incompatible inherited Transformers/TRL versions; those packages are unused by this runtime and were not repaired. This is not a claim that that unrelated Python stack is healthy.
- Model startup checks SHA-256. Inference is loopback-only at `127.0.0.1:5056`, with a strict text-only request schema, bounded body/read timeouts and disabled message/access logging. No chat text leaves the computer. This trusted local service is not an authenticated public deployment endpoint.
- The model evaluates at most 256 tokens. Longer inputs are rejected before Chat persistence with `moderation_length`, rather than silently checking a prefix and accepting an unchecked suffix. The existing request limit remains 2,000 UTF-16 units. No reliable whole-worker resident-memory or capacity benchmark was collected; the tiny Python launcher-process sample is not a model RAM estimate.

## Workflow and policy

1. Existing JWT/session and account eligibility checks run on the HTTP or Hub entry point. The shared writer validates content, independently verifies current room membership/sendable status and reads the sender's restriction state before sending content to inference.
2. An existing private case is checked before any new inference. A confirmed case remains blocked; a pending case remains held. A dismissed exact-content case permits manual resubmission. Disabling the classifier does not discard previous decisions.
3. With `Moderation:Enabled=true`, the local classifier returns model/version plus scores. Wrong metadata, malformed/non-finite scores, inference failure or timeout reject the message without persistence or notification.
4. The provisional `Moderation:ReviewThreshold` defaults to **0.8** (valid range 0.5–1). Any of the seven labels at/above it creates a private PendingReview case and holds the message. Lower/uncertain signals are accepted without a confirmed violation or penalty. Thresholds are not calibrated confidence guarantees.
5. A model prediction **never confirms a violation**. The local operator must explicitly confirm or dismiss a case. Confirmation #1 records a warning; confirmation #2 and subsequent distinct cases apply a temporary **chat-sending-only** restriction, default 15 minutes. `Moderation:RestrictionMinutes` may be 1–60. No automatic Firebase disablement, account ban, room closure, history deletion or user-identity disclosure occurs.
6. Restriction state is reread inside the message-persistence transaction. Concurrent confirmation cannot race a prior inference result into an unrestricted write. Successful messages still use the existing atomic message/activity write, followed by the existing bounded best-effort SignalR notification. Held/rejected content is neither a Chat message nor a notification.

Private collections are `moderationCases`, `moderationStates` and `moderationAudit`. Cases store the submitted text, scores, pinned model/version, threshold and policy version. Audit records store the explicit reviewer/decision/time. These records never enter partner room lists, message history or ReceiveMessage payloads. Firestore client access to these collections must be denied in any eventual deployment; no production security rules were deployed here.

Case identity is SHA-256 of sender + room + trimmed content. Repeated same-content attempts in that owner/room share a case. Review transitions are transactional and idempotent, so duplicate confirmation cannot increment the count twice. Duplicate appeals do not overwrite their original reason. This deduplicates penalties, **not accepted Chat-message writes**; general message POST idempotency remains an existing limitation. Exact-content dismissal/dedup currently has no expiry and no conversation-context version. Define that lifecycle and retention before production rather than treating it as a universal permanent content approval.

## Student API, frontend and administrative boundary

- Existing `POST /api/firebase-chat-messages` successful response is unchanged. Explicit pre-persistence moderation rejection adds `{ code, caseId, rejected: true }` with 422 (`moderation_review`, `moderation_blocked`, `moderation_length`), 423 (`chat_restricted`) or 503 (`moderation_unavailable`). Only this allowlisted structured rejection is a definite rejected write; an unstructured 503 remains an uncertain outcome. No automatic send replay is added.
- The existing Hub send path throws a safe moderation code and never claims delivery. No new partner-visible moderation event was introduced.
- `GET /api/firebase-moderation/status` returns only the requesting user's confirmed count, chat-restriction boolean/UTC expiry, latest case ID, case status and appeal status; `restrictionScope` is ChatOnly, not a claim about full-account ban state.
- `GET /api/firebase-moderation/cases/{caseId}` is owner-only and returns status, not raw text, other UIDs, reviewer identities or model scores.
- `POST /api/firebase-moderation/cases/{caseId}/appeals` accepts `{ reason }` (1–1,000 characters), checks ownership, stores the first appeal and returns Pending. There is no fabricated approval or review outcome.

The existing session-owned Chat API/store now optionally owns moderation status and appeal requests. Account-generation fencing and logout clearing cover these resources. The local demo opts in; normal unmounted compositions remain opt-in and production startup is untouched. Rejected drafts remain intact, no rejected message is appended, and VI/EN notices distinguish a prediction-held message, a confirmed block, a warning, a temporary restriction and an unavailable check. History remains readable. Existing Settings renders the safety notice, appeal form and actual Pending status; no 27th screen was created. Chat's safety action opens that existing Settings route. Restriction status refreshes on entry, explicit retry and send completion; it is not a push notification or automatic expiry timer. A stale restriction notice may require re-entry/refresh after expiry; server time is authoritative.

There is **no production admin authorization API or Web Admin Dashboard yet**. `ReviewAsync` refuses non-demo/non-emulator/non-opted-in calls. The test assembly alone exposes `/api/test-dev-identity/local-moderation-review` for an explicit local operator, and it verifies the case belongs to its disposable test users. This test helper is not mobile administrative functionality or production admin authentication. Appeal submission/status works; final appeal adjudication, overturning confirmed decisions and production reviewer authentication/audit tooling remain separate Web Admin work. Full Firebase-disabled-account appeal recovery is not implemented by these Chat-only endpoints.

Report User/Message logic is unchanged: existing reporting still closes the selected room according to the current backend behavior and preserves evidence. Model holding, warning and restriction do not close a room or silently execute Unmatch.

## Existing lexical rule limitation

The legacy `ModerationService.IsSensitive` keyword/regex filter remains distinct from AI and does not create confirmed AI violations. It still blocks substrings such as `name`, `tên`, and `cc`; notably it rejects the benign word **accepted** because it contains `cc`. The initial new SignalR test used that word and failed (68 passed, 1 failed in the first 69-test selection). The fixture was corrected to `hello fixture`, and the rejection assertion was strengthened to require the actual `moderation_review` code. Production filter behavior and existing assertions were not weakened to obtain a pass. This inherited false-positive behavior needs a separately reviewed policy correction; a dismissed AI case cannot override a prior legacy rejection that never reached AI.

## Model-quality evidence and risks

`verify_moderation.py` runs 12 explicitly synthetic examples: four benign, four abusive/threatening and four context-dependent/quoted/frustrated messages across Vietnamese and English. At the provisional 0.8 hold threshold, all four abuse/threat fixtures were held and none of the four benign fixtures were held. **One quoted-evidence context fixture was also held** (a false-positive review hold). These are development probes used while choosing a demo threshold, not an independent held-out evaluation, statistical accuracy or validated safety claim. The earlier 0.9 probe missed the Vietnamese abuse/threat examples. No model prediction in the probe issued a warning or penalty.

The model card describes training on English comments and machine translations including Vietnamese. Culture-dependent meanings, Vietnamese slang/obfuscation, quotation, sarcasm, identity mentions and code switching need a representative independent evaluation. Scores are not sufficient evidence for punishment. Production thresholds, privacy/retention, appeals, reviewer procedures and rate/capacity limits are not approved by this MVP.

## Verification and build status

- Backend offline tests: 149 passed, 0 failed, 0 skipped (seven new policy/identity tests).
- Relevant guarded emulator regression selection: 69 passed, 0 failed, 0 skipped, covering moderation, real Hub transport, room listing, shared local realtime/Random flows and Smart Matching. Final focused moderation rerun separately verifies inference-disable and persistence-race safeguards; repeated tests are not added to the 69 unique-case total.
- Frontend selected regressions: 1,013 passed, 0 failed, 0 skipped: Chat data 196, Chat integration 69, Session 211, developer/release isolation 122, Matching 84, shared screens/components 235, Navigation 71 and localization 25. This includes eight new data tests and one bilingual moderation UI/draft/restriction test.
- Scoped ESLint, Babel (12 modified application modules) and the local launcher PowerShell parse passed. .NET API/unit/integration builds succeeded without warnings/errors.
- Real host-originated local HTTP smoke passed using the actual classifier: benign acceptance; held quoted-text false positive; appeal submission; explicit dismissal and resubmission; Vietnamese abuse held without a confirmed violation; first explicit review warning; duplicate review unchanged; second confirmation chat restriction; history still readable with exactly the two accepted messages. This is **not Android-originated traffic** and not a moderation-quality benchmark. The host's one-test lifetime harness is excluded from regression totals.
- Android `assembleDebug` succeeded online (1m39s), resolving existing artifacts from configured Google/Maven repositories. A subsequent `--offline assembleDebug` succeeded (18s). No Gradle, AGP, React Native or dependency version changed. Existing Gradle deprecation warnings remain.
- ADB showed no connected device. No Android moderation UI, keyboard, crash/ANR or live session behavior was verified in this milestone; no AVD was created or launched.
- Emulator runners sometimes printed a generic unexpected-error footer after their successful test child and shutdown. Test counts above come from the actual test runner, not that footer. Owned listener/process shutdown was checked separately. The known intermittent Random Match emulator lock timeout was not specifically stress-repeated or declared resolved in this phase.

## Reusable local demo

Prepare the approved model outside the repository if needed:

```powershell
python Backend/SmartMatchingAI/setup_moderation.py --directory '<external-moderation-directory>'
```

With the existing standard AVD running, launch the existing opt-in demo (Smart Matching is optional):

```powershell
pwsh -File Mobile/scripts/Start-LocalDemo.ps1 `
  -ModerationModelDirectory '<external-moderation-directory>' `
  -SmartModelDirectory '<external-smart-directory>'
# Another terminal:
pwsh -File Mobile/scripts/Start-LocalDemo.ps1 -Stop
```

The optional moderation argument starts its separately approved worker and enables moderation only in the guarded test backend. The launcher refuses occupied ports and stops only owned services. No credentials are persisted. The source App.jsx/index.js, release guard, default QA flags and normal Metro entry are unchanged by this phase. For local review, obtain the sender's own case ID from status and explicitly POST `{ "caseId": "...", "confirm": true/false }` to the test-only local review helper. There is no automatic operator confirmation.

Shortest next steps: start the existing standard AVD, run the local demo with both model directories, and review actual student notices/draft retention/Settings appeal submission. Then implement authenticated Web Admin review and appeal adjudication, evaluate moderation quality/legacy rules and approve enforcement/retention policy before any real rollout. The inherited single-backend-instance deployment restriction remains; no distributed SignalR infrastructure was added.

## Exact milestone paths (31)

New Backend paths:

1. `Backend/PHASE_AI_MODERATION_MVP.md`
2. `Backend/SmartMatchingAI/moderation_manifest.json`
3. `Backend/SmartMatchingAI/moderation_server.py`
4. `Backend/SmartMatchingAI/setup_moderation.py`
5. `Backend/SmartMatchingAI/verify_moderation.py`
6. `Backend/WebChatEIU/Services/FirebaseTextModerationService.cs`
7. `Backend/WebChatEIU/Controllers/FirebaseModerationController.cs`
8. `Backend/WebChatEIU.Tests/Services/TextModerationPolicyTests.cs`
9. `Backend/WebChatEIU.IntegrationTests/Moderation/TextModerationTests.cs`

Updated Backend paths:

10. `Backend/WebChatEIU/Program.cs`
11. `Backend/WebChatEIU/Services/FirebaseChatMessageService.cs`
12. `Backend/WebChatEIU/Controllers/FirebaseChatMessagesController.cs`
13. `Backend/WebChatEIU/Hubs/FirebaseChatHub.cs`
14. `Backend/WebChatEIU.IntegrationTests/HttpSecurity/HttpSecurityHost.cs`
15. `Backend/WebChatEIU.IntegrationTests/HttpSecurity/AndroidLocalBridge.cs`

New Mobile path:

16. `Mobile/src/features/chat/data/__tests__/moderation.test.js`

Updated Mobile paths:

17. `Mobile/src/features/chat/data/chatApi.js`
18. `Mobile/src/features/chat/data/chatStore.js`
19. `Mobile/src/features/chat/data/sessionChatIntegration.js`
20. `Mobile/src/features/chat/data/__tests__/integrationFixtures.js`
21. `Mobile/src/features/chat/integration/ChatContainers.jsx`
22. `Mobile/src/features/chat/integration/__tests__/chatUI.test.jsx`
23. `Mobile/src/features/chat/screens/AnonymousChatScreen.jsx`
24. `Mobile/src/features/profile/screens/SettingsScreen.jsx`
25. `Mobile/src/app/session/privateChatPorts.js`
26. `Mobile/src/dev/localAndroidPorts.js`
27. `Mobile/src/dev/IsolatedChatNavigationQA.jsx`
28. `Mobile/src/dev/chatRouteComponents.jsx`
29. `Mobile/src/shared/i18n/en.js`
30. `Mobile/src/shared/i18n/vi.js`
31. `Mobile/scripts/Start-LocalDemo.ps1`

Existing modified/untracked work from earlier milestones was preserved. Generated artifacts, test evidence, model weights, virtual environments and restored Gradle cache are not source changes.
