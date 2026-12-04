# Finalized moderation enforcement implementation

Review date: 26 November 2026. Uncommitted local implementation. This supersedes the local-review-only enforcement boundary in `PHASE_AI_MODERATION_MVP.md`; that document's historical model/runtime evidence is not a fresh test result.

## Implemented policy

| State | Authoritative behavior |
|---|---|
| AI pending review | Private message held; no confirmed violation or automatic account penalty. |
| First human-confirmed incident | One warning. Authentication, existing rooms, sending and matching remain available. |
| Repeated human-confirmed incidents | Temporary sending and new Random/Smart matching restriction; default 15 minutes, configurable 1–60 minutes. A later confirmed incident can extend it. Reading, receiving, Settings, sign-in and appeals remain available. |
| Protective restriction | Separate enforcement-admin decision after confirmed evidence, documented reason and operation ID; bounded 1–60 minutes. |
| Ban | Separate enforcement-admin decision after confirmed evidence and documented reason; rejects normal Firebase-policy social HTTP requests with `403 account_banned`, including old valid tokens. Existing SignalR authorization revalidation excludes/aborts banned recipients and senders. No Firebase Auth disable/delete and no room/history deletion. |

JWT signature, issuer, audience, lifetime, original authentication time and Firebase revocation/account validation remain unchanged. The new authorization requirement runs after the existing validated-session guard. Missing profiles retain existing controller/eligibility semantics. Firestore authorization lookup failures fail closed. Restrictions are enforced inside queue/reservation/message transactions, including rechecking before message persistence. Cancel remains available; cleanup does not unmatch existing rooms.

Expiration is based on backend UTC `RestrictedUntil > DateTime.UtcNow`; no mobile timer grants authorization. Existing mounted local-demo Chat/Home/Settings bindings refresh authoritative status every five seconds. This is eventual UI refresh, not a push or foreground scheduling guarantee. Network failures can leave the last confirmed notice visible until a successful refresh; server enforcement is authoritative.

Repeated-violation and per-case protective deadlines are stored independently. An approved case appeal decrements that confirmed incident once, clears repeated-violation restriction when fewer than two confirmed incidents remain, and removes only that case's protective decision. Independent protective decisions survive. Account appeals reference a specific ban decision; a stale appeal cannot lift a newer ban. Replayed submissions return actual stored appeal status, not invented success.

## Reports and administrative authority

- Identical reporter/room/type/message incidents use deterministic report IDs. Retrying after report-triggered closure returns the existing report and does not create additional evidence or penalties.
- Existing behavior remains: successful Report closes only the selected room and preserves captured evidence/history. Account restriction/ban does not itself close rooms.
- A human marks each report credible or dismissed. Three distinct **human-reviewed credible reporters** for a target make its review priority High. The priorities endpoint returns High targets only. One reporter contributes at most once to that target, even across rooms. Counts never confirm guilt, restrict or ban.
- Confirming a report violation is a separate explicit decision. Incident keys are independent of report document IDs, protecting against duplicate penalties from historical duplicate reports. Historical records are not migrated automatically.
- No suitable EZone 2.0 Admin dashboard was found. The fallback is a backend administrative API, not a student/mobile Admin screen or a claimed completed dashboard.
- Every Admin request uses the existing Firebase bearer validation, current verified Firebase email and a fresh server-managed `administrators/{firebaseUid}` document with `IsActive: true` and `Roles` array. `moderator` can review; `enforcement_admin` additionally bans, applies protective restrictions and resolves account-ban appeals. Student token claims/body actor IDs do not grant these roles. There is no self-provisioning endpoint. Role removal applies to the next request.
- Bootstrap roles through a separately controlled operator process. Production rules/IAM must deny client writes to role, case, state, appeal-decision, priority and audit collections. The repository's deny-all emulator rules are not proof of deployed production rules. No production role/data changes were made.

### Administrative contracts

Base `/api/firebase-admin/moderation`:

- `GET cases`, `reports`, `priorities`, `account-appeals`; `GET reports/{id}/evidence`. Bounded 1–50 items, document-ID cursor; malformed page requests return 400. The High-priority query uses `Priority == High`, ordered by document ID; verify/deploy required Firestore index before production use.
- `POST cases/{id}/review`: `{ confirmed, category }`.
- `POST reports/{id}/review`: `{ credible }`; `POST reports/{id}/confirm-violation`: `{ confirmed: true, category }`.
- `POST cases/{id}/restrict`: `{ operationId, reason, minutes }`; `POST cases/{id}/ban`: `{ operationId, reason }`. Deterministic operation records prevent duplicate enforcement and reject conflicting operation reuse.
- `POST cases/{id}/appeal-review`, `POST account-appeals/{appealId}/review`: `{ approved }`.
- Categories: CommunityGuidelines, Harassment, Threat, Hate, Privacy, Scam, SexualContent, Other. Audit records retain actor, evidence reference, decision and time; enforcement decisions retain reasons and operation fingerprints.

Review decisions are immutable/idempotent; appeal review is the explicit reversal path. Admin UI, operator provisioning tooling, case search/retention, evidence access auditing and administrative MFA deployment remain separate work. This API is not claimed to be a complete production moderation operations system.

## Mobile behavior and privacy

- Warning and restriction information remain private to the affected user. Restriction copy includes policy category and authoritative expiry where supplied, with existing Settings appeal entry.
- Both Home matching actions are disabled for confirmed active restriction; server checks also protect direct/deep route calls. Existing conversations remain available.
- Room-scoped availability returns only `partnerTemporarilyUnableToSend`. The UI displays exactly the approved neutral VI/EN notice. Warning, pending prediction and ban do not produce that temporary-restriction notice. No reason, count, scores, reporters or internal case data are returned to the partner.
- A specific `account_banned` response revalidates the existing session owner and clears protected Chat state; generic 403 is not reinterpreted as ban or verification required. Logout/account-generation fences reject late support/room status responses.
- Existing Login route presents a banned support panel with own account appeal status/submission, explicit access refresh and logout. Its private session-adapter port permits only the two support paths; it cannot authorize Chat or put tokens in navigation/snapshots. Disposable demo credentials are still memory-only; no new persistence was added.
- The support path requires an otherwise valid Firebase account. Disabled/deleted Firebase accounts need an out-of-band support mechanism, not an auth bypass. Ban policy does not disable those accounts.

## Verification and limits

- Fresh backend unit run: 149 passed, 0 failed, 0 skipped.
- Guarded localhost regression run: 90 passed, 0 failed; final affected enforcement rerun: 8 passed, 0 failed, 0 skipped (seven overlap plus one additional historical-duplicate/admin-verification test): 91 distinct emulator tests, 240 distinct backend tests including units. The final run also checks the actual High-priority queue. These are software tests with fake inference, not model-quality measurements.
- Fresh selected frontend groups: session 213; Chat data 199 (197 group run plus two new focused cases); Chat integration 71; localization 27; navigation 71; matching 84; developer/release-boundary 122. Total 787 distinct selected tests passed. Prior 1,013 full-suite results are not represented as freshly rerun.
- Scoped ESLint passed; Babel compiled 88 relevant source modules. .NET API/integration/unit projects built through their normal dependency graphs without errors.
- Fresh Android build attempt was blocked before compilation by access denied to `D:/Programs/GradleHome/.../gradle-9.3.1-bin.zip.lck`. No native configuration/cache changes or dependency upgrades were made. No new Android policy runtime verification is claimed. Earlier emulator inspection was blocked by automatic approval review's usage-limit failure, not by an unsafe-action determination; it was not bypassed.
- Firebase test assertions completed successfully and logs show Firestore/Auth/hub/logging shutdown. The Firebase CLI then emitted `An unexpected error has occurred` after teardown; this wrapper error remains distinct from passing test assertions. Listener checks found no remaining task service listeners. No unrelated process or AVD was stopped.
- Inherited single-instance SignalR deployment restriction remains. No distributed authorization coordination was implemented. Existing extra Auth/Firestore request costs, five-second status polling reads, moderation-service outage fail-closed behavior and best-effort realtime/missed-message recovery limits remain.
- Existing legacy keyword/regex filtering remains, including overly broad substring matches. Its policy was not silently replaced. Content-based AI case fingerprints, long-term case/report retention and multi-device notification delivery require later review.
- Known intermittent Random Match emulator transaction lock timeout is not declared resolved by these focused passing runs.

No production Firebase, real credentials, paid API, model downloads, deployment, commit or push occurred. The shortest next step is bounded local Android policy QA once Gradle/emulator inspection permissions are available, then an authorized web Admin review client and a separate release-readiness review.

## Exact task source paths

Existing changes from earlier milestones remain preserved. This task touched the following 39 paths, including this report:

```text
Backend/WebChatEIU/Program.cs
Backend/WebChatEIU/Services/FirebaseAccessPolicy.cs
Backend/WebChatEIU/Services/FirebaseAdminModerationService.cs
Backend/WebChatEIU/Services/FirebaseTextModerationService.cs
Backend/WebChatEIU/Services/FirebaseChatMessageService.cs
Backend/WebChatEIU/Services/FirebaseRandomMatchQueueService.cs
Backend/WebChatEIU/Services/FirebaseMatchReservationService.cs
Backend/WebChatEIU/Services/FirebaseSmartMatchService.cs
Backend/WebChatEIU/Services/FirebaseReportService.cs
Backend/WebChatEIU/Controllers/FirebaseAdminModerationController.cs
Backend/WebChatEIU/Controllers/FirebaseModerationController.cs
Backend/WebChatEIU.IntegrationTests/Moderation/EnforcementPolicyTests.cs
Backend/WebChatEIU.IntegrationTests/HttpSecurity/HttpJwtSecurityTests.cs
Backend/PHASE_MODERATION_ENFORCEMENT_POLICY.md
Mobile/src/app/session/sessionAdapter.js
Mobile/src/app/session/responses.js
Mobile/src/app/session/providerContract.js
Mobile/src/app/session/privateChatPorts.js
Mobile/src/app/session/VerifiedSessionProvider.jsx
Mobile/src/app/session/__tests__/sessionAdapter.test.js
Mobile/src/features/chat/data/chatApi.js
Mobile/src/features/chat/data/chatStore.js
Mobile/src/features/chat/data/sessionChatIntegration.js
Mobile/src/features/chat/data/__tests__/integrationFixtures.js
Mobile/src/features/chat/data/__tests__/chatApi.test.js
Mobile/src/features/chat/data/__tests__/moderation.test.js
Mobile/src/features/chat/integration/ChatContainers.jsx
Mobile/src/features/chat/integration/moderationNotice.js
Mobile/src/features/chat/integration/__tests__/chatUI.test.jsx
Mobile/src/features/chat/screens/AnonymousChatScreen.jsx
Mobile/src/features/home/screens/HomeScreen.jsx
Mobile/src/features/matching/data/matchingApi.js
Mobile/src/features/matching/integration/MatchingExperience.jsx
Mobile/src/features/auth/components/BannedSupportPanel.jsx
Mobile/src/features/auth/screens/LoginScreen.jsx
Mobile/src/dev/IsolatedChatNavigationQA.jsx
Mobile/src/shared/i18n/en.js
Mobile/src/shared/i18n/vi.js
Mobile/src/shared/i18n/__tests__/localization.test.jsx
```
