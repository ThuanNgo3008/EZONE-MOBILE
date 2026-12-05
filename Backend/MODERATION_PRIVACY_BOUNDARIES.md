# Moderation evidence privacy boundaries

## Implemented access rules

Student Firebase authentication never grants moderation privileges. Fresh verified Firebase sessions and an active server-side administrator role remain mandatory. A moderator may review one specified case at a time; an enforcement administrator may additionally request captured report context and read the enforcement audit queue. No administrator role bypasses participant membership on student chat-history APIs.

Queue responses contain allowlisted status, time and enforcement summary fields, never message content, raw Firebase user/room IDs, reporter identity, free-text report descriptions or appeal text. Subject-keyed queues use opaque references and authenticated encrypted pagination cursors (ASP.NET Core Data Protection); persist/protect its key ring during deployment. Case references and captured message references are operational references, not student identity labels.

`POST /api/firebase-admin/moderation/{cases|reports|account-appeals}/{id}/evidence-access` requires a 10–500 character case-specific purpose. The service rechecks the current administrator record, reads only that case, and commits an audit event before returning any evidence. Audit failure releases no evidence. Audit events record authenticated reviewer, case kind and ID, timestamp, purpose, and whether context was requested. Do not paste message contents or student identities into the purpose.

An AI case exposes its held content and classification provenance, case/appeal status and appeal explanation. A report exposes its submitted reason/description and only the explicitly reported message; user-level reports initially expose no messages. A separately requested `additionalContext:true` requires enforcement permission and exposes at most ten previously captured report-evidence messages. It never queries the live conversation. Sender UID and reporter UID are excluded. Free-text submissions may themselves contain identifying information; reviewers must use them only for this case and must not copy/export them unnecessarily. No model prediction is a confirmed violation.

Subject enforcement summary is obtained from the selected case's stored subject, not an arbitrary caller-supplied UID. Historical per-user case browsing and unaudited report evidence GET routes return 410. There is no Admin full-chat-history endpoint or UI. Mutation authorization and human-reviewed Warning/Restricted/Banned policy are unchanged; reporting still closes only the reported room.

## Retention and deletion boundary

The MVP applies a provisional **30-day resolved-evidence access window**, measured from the most recent review or appeal review. Missing review dates fail closed. Pending appeals and explicit server-managed legal holds preserve authorized case access. Pending review cases remain available for their review purpose; they must not become an indefinite archive through operational neglect.

This access cutoff is not physical deletion, a legal retention determination, or an approved university policy. No automatic production deletion or migration is introduced. Before deployment, the institution must approve retention periods, maximum pending-review age, hold authority/review cadence, appeal windows, audit retention, backup expiry, access requests and privacy contacts. A controlled deletion job/procedure is still required: delete held content/classifier scores/free-text submissions and report evidence only after the approved deadline, no pending appeal, no legal hold and no dependent open case; record a content-free deletion audit. Retain only approved minimum enforcement counters/decision references/audit metadata under their separately approved schedule. Never delete student chat history merely because a moderation copy expires. Firestore parent deletion does not delete evidence subcollections. Backups/exports require equivalent controls and expiry. Do not enable Firestore TTL on whole moderation records as a substitute for these checks.

Server SDK credentials bypass Firestore client rules: infrastructure credentials, exports and audit storage therefore require operational IAM restrictions. Moderator APIs are not protection against an infrastructure superuser. Audit storage is not yet tamper-evident/WORM, and there is no reviewer assignment workflow. Role-authorized reviewers can explicitly access any valid case, not arbitrary conversations. Additional case assignment/approval requirements need a separately approved workflow.

## Student disclosure

Community Guidelines includes a Privacy Policy safety-processing section in Vietnamese and English. It explains server-side automated screening, human case review, audited context access, appeals and room-specific reporting closure. The server can inspect content: do not advertise end-to-end encryption. Transport/storage encryption depends on deployment configuration and is not a substitute for this evidence authorization.

The institution must review/publish the final privacy notice, lawful basis, processor/model disclosures, student rights/contact, retention schedule and incident response policy before real student data is processed. The in-app text is a technical MVP disclosure, not institutional legal approval.

## Verification for this refinement

- Focused guarded moderation suite: 28 passed, 0 failed, 0 skipped (includes case access, server authorization, scoped capture-only context, access auditing, expiry/appeal hold, opaque queue pagination and existing enforcement policy).
- Native presentation/localization: 262 distinct selected tests passed (235 UI + 27 i18n); the final two affected screen suites were rerun after compact Settings alignment: 93 passed. Admin client: 11 passed. Scoped Mobile/Admin ESLint and Babel checks passed. Integration-project/API build and Android offline debug build passed. Admin production Vite build passed.
- Separate expanded reporting run: 31 passed, 6 failed initially. Three failures were corrected privacy-contract test/fixture expectations and pass in the final focused suite. Three **unchanged lifecycle report-retry tests** still expect InvalidOperationException although the existing report implementation returns the same deterministic report ID. Those tests/service were deliberately not changed; this is not a clean full-regression claim.
- Actual Android EZone_API35_Standard API35/4096-byte pages: globe menu rendered on Welcome at 411dp, 100% font scale; VI-to-EN translation immediate; English preference survived app-process stop/start. No new crash/ANR observed during this bounded preview check. Native TalkBack and full keyboard navigation, 360dp and increased font scale were not newly verified. No backend/Firebase services were accessed by this preview. Settings reuse is covered by presentation tests, not a separate native walkthrough. Admin globe keyboard Enter selection, Escape dismissal and saved-language reload were verified in the browser.
- No production Firebase, source entry activation changes, dependency updates, commit or push. Emulator test services stopped; task-owned Metro/Vite stopped after checks. Existing dirty/untracked work retained.

## Exact source/document paths changed in this refinement

Created:
- Backend/MODERATION_PRIVACY_BOUNDARIES.md
- Mobile/src/shared/i18n/LanguageSelector.jsx

Modified:
- Backend/WebChatEIU/Controllers/FirebaseAdminModerationController.cs
- Backend/WebChatEIU/Services/FirebaseAdminModerationService.cs
- Backend/WebChatEIU.IntegrationTests/Moderation/AdminWorkspaceTests.cs
- Backend/WebChatEIU.IntegrationTests/Moderation/EnforcementPolicyTests.cs
- Frontend/Chat/src/admin/AdminApp.jsx
- Frontend/Chat/src/admin/adminClient.js
- Frontend/Chat/src/admin/adminClient.test.js
- Frontend/Chat/src/admin/copy.js
- Frontend/Chat/src/admin/admin.css
- Frontend/Chat/ADMIN.md
- Mobile/src/features/auth/components/EntryLayout.jsx
- Mobile/src/features/profile/screens/SettingsScreen.jsx
- Mobile/src/features/information/screens/CommunityGuidelinesScreen.jsx
- Mobile/src/shared/i18n/en.js
- Mobile/src/shared/i18n/vi.js
- Mobile/src/shared/ui/__tests__/screenShells.test.jsx
- Mobile/src/shared/ui/__tests__/remainingShells.test.jsx

Generated debug/build output and screenshots are verification artifacts, not additional source changes. The whole working tree contains earlier uncommitted/untracked milestones; this inventory does not claim ownership of them.
