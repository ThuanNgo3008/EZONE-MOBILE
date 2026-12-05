# Phase 2B Final — presentation inventory and integration boundary

Exactly 26 approved product screen implementations exist. The existing navigation contracts remain unchanged and unmounted; `src/dev/productScreenCatalog.js` is a developer review inventory, not a navigator. App.jsx and all 16 existing screen implementations were preserved.

## Screen inventory

Paths below are relative to `Mobile/src/features/`.

| # | Route | Implementation |
|---|---|---|
| 1 | Splash | auth/screens/SplashScreen.jsx |
| 2 | Welcome | auth/screens/WelcomeScreen.jsx |
| 3 | Login | auth/screens/LoginScreen.jsx |
| 4 | Register | auth/screens/RegisterScreen.jsx |
| 5 | EmailVerification | auth/screens/EmailVerificationScreen.jsx |
| 6 | Home | home/screens/HomeScreen.jsx |
| 7 | RandomMatching | matching/screens/RandomMatchingScreen.jsx |
| 8 | SmartMatching | matching/screens/SmartMatchingScreen.jsx |
| 9 | ReadyConfirmation | matching/screens/ReadyConfirmationScreen.jsx |
| 10 | MatchSuccess | matching/screens/MatchSuccessScreen.jsx |
| 11 | ChatRoomList | chat/screens/ChatRoomListScreen.jsx |
| 12 | AnonymousChat | chat/screens/AnonymousChatScreen.jsx |
| 13 | ChatRoomDetails | chat/screens/ChatRoomDetailsScreen.jsx |
| 14 | ChatHistory | chat/screens/ChatHistoryScreen.jsx |
| 15 | UnmatchConfirmation | chat/screens/UnmatchConfirmationScreen.jsx |
| 16 | ReportUser | chat/screens/ReportUserScreen.jsx |
| 17 | AffinityIdentityReveal | chat/screens/AffinityIdentityRevealScreen.jsx |
| 18 | RevealedChat | chat/screens/RevealedChatScreen.jsx |
| 19 | VoiceVideoCall | chat/screens/VoiceVideoCallScreen.jsx |
| 20 | MediaLocationSharing | chat/screens/MediaLocationSharingScreen.jsx |
| 21 | MyProfile | profile/screens/MyProfileScreen.jsx |
| 22 | EditProfile | profile/screens/EditProfileScreen.jsx |
| 23 | Settings | profile/screens/SettingsScreen.jsx |
| 24 | LogoutConfirmation | profile/screens/LogoutConfirmationScreen.jsx |
| 25 | CommunityGuidelines | information/screens/CommunityGuidelinesScreen.jsx |
| 26 | AboutEZone | information/screens/AboutEZoneScreen.jsx |

## New screen contracts

Navigation hints remain those in `src/app/navigation/routeContracts.js`: roomId for screens 15–18; optional messageId for Report; roomId/kind for Call and Sharing; no profile objects, authorization flags, identities, credentials or messages in route params.

- Unmatch emits `onConfirm(roomId)` only for an exact, Active room with a valid participant role. Other rooms and local history are never mutated. Optional privateDisplayLabel is caller-owned and never generated from list order.
- Report emits `onSubmit(roomId, {reportType, reason, description, reportedMessageId?})`. Reason codes are stable; labels are localized. Optional evidence must match the exact room/message and counterpart role. No report success or room closure is inferred locally.
- Reveal consumes a room-scoped caller-owned access snapshot: membership `authorized`, revealStatus `eligible`, `ownConsentRecorded`, `uncertain` or `confirmed`, a policyVersion and explicit disclosedFields. Review acknowledgment is local and resets when room/policy/field scope changes. `onConsent(roomId, {policyVersion, disclosedFields})` does not authorize disclosure. Only a confirmed snapshot may display allowlisted displayName/majorCode/cohort. Animation is decorative, cancellable and reduced-motion-aware. No AffinityScore is computed or invented.
- RevealedChat requires exact room, membership and confirmed disclosure. It uses senderRole/myRole and existing transcript deduplication/pagination. Send, call, room actions and attachment controls emit intents only; no optimistic delivery or draft clearing. Closed member history has no composer/tools or disclosed identity. Chat restriction preserves a restriction-information entry point and blocks sending/sharing.
- Call uses kind voice/video, confirmed room reveal, explicit capability, microphone permission, and camera permission for video. All permissions are caller snapshots; the shell requests no device access and shows no successful/elapsed call state.
- Sharing uses kind image/camera/location. The RevealedChat `+` menu opens Media/Location intents. Camera needs a separate granted permission. Location additionally requires an explicit local opt-in per room and granted location permission. Route kind changes select the requested view and reset local location consent. No GPS, SDK, upload, map, image URI, live location or fabricated media result is used.
- MyProfile accepts only the caller-authorized current account summary, displaying allowlisted own-profile fields. It has no partner lookup. Future animal selection remains disabled.
- EditProfile requires profileKey to isolate account drafts, profile and explicitly granted canEdit; it emits a trimmed draft onSave, never a saved result. It preserves 3–10 unique interests and registration-style required/year validation; this proposed edit payload still needs an approved backend contract. Language switching does not recreate drafts.
- Settings uses the existing LanguageProvider and AsyncStorage preference. Applicable caller-provided warning/chat/account restriction notices and appeal status are separate states. Appeal is a callback-only draft. AI Smart Match, contextual AI moderation and appeal processing remain pending. Administrative review belongs to a separate web scope.
- Logout emits a confirmation callback; no token, credential, language preference or session storage is cleared.

All new screens support optional safeAreaEdges so future navigators can own their insets. Defaults retain safe-area protection; developer controls own the top inset in the preview.

These presentation gates are not backend authorization. A future verified session/room adapter must obtain fresh trusted data, invalidate it on account/room/access changes, remount private draft state on account changes, and enforce all operations server-side. They must never be populated from untrusted route hints.

## Developer review

The existing development-only activation in App.jsx was not changed. Open its screen selector and choose any of the ten final labels. External fixture controls start with unavailable authorization. Eligible, waiting, authorized, restricted, Closed, loading and error are explicitly synthetic. Call/media permissions are a separate external fixture toggle. Hide final fixtures to inspect the product surface; VI/EN switching remains in the existing top controls. Buttons log an intent outside the product UI without performing operations or transitioning to a successful state.

## Integration blockers and owner-guided order

1. Approve these shells and the production navigation activation separately. Prepare the missing React Navigation bottom-tabs dependency with compatible peers; it was not installed here. Keep one NavigationContainer and one app-wide LanguageProvider. Coordinate native/custom headers and safeAreaEdges to avoid duplicated headers or insets. Revalidate the existing RN 0.86 native-screens workaround on Android before activation; it was preserved here.
2. Build/verify a real Firebase session adapter (verified EIU eligibility, disabled/deleted/revoked handling, restoration, cleanup). Legacy custom JWT state cannot substitute for this contract. Wire signed-out/verification/authenticated routing only after explicit approval.
3. Integrate authorized room listing, pagination/private-label boundaries, Closed history and message ownership before SignalR send/receive/reconnect. Respect the backend's documented single-instance SignalR restriction.
4. Integrate Random Match, presence, 30-second reservation/Ready/cancel ownership and multiple persistent Active rooms using the existing backend contracts.
5. Integrate selected-room Unmatch and reporting evidence with explicit error/result handling. **Contract mismatch:** current FirebaseReportService closes the room after successful reporting and rejects Closed-room reports. The requested UI does not automatically close locally. Product/backend reconciliation is required before connecting this shell; do not promise the server leaves it open or add Closed reporting without approval.
6. Approve own-profile edit and logout adapters. Cohort remains text (including K22 examples); no backend schema was changed. Disabled custom-animal selection requires separate backend validation, persistence and existing-room policy. Only original Fox/Panda native artwork is available; do not substitute the other 11 target designs.
7. Design/approve mutual reveal eligibility, consent, policy versioning, allowlisted disclosure, capabilities and restriction contracts before enabling reveal or future call/media/location implementations. The access snapshot here is a proposed presentation API, not an existing backend response. There is no AffinityScore, AI decision, edit/recall, media or call implementation.
8. Integrate future AI Smart Match/AI moderation, student notices and appeals only after backend contracts and privacy review; no mobile administration screens are added.

## Verification notes

Automated checks use isolated mocks for native components and no external service calls. Native verification uses only local Metro and fictional preview data. Device rendering is distinct from production authorization or backend integration coverage. Full TalkBack reading order, real permission prompts, live devices/services, production navigation and future feature implementations remain outside this phase.

## Exact task file inventory

Existing workspace changes outside this list predate this phase and were preserved.

Modified this phase:

- `Mobile/src/dev/ScreenReview.jsx`
- `Mobile/src/dev/__tests__/screenReview.test.jsx`
- `Mobile/src/features/chat/components/ChatPresentationHeader.jsx`
- `Mobile/src/shared/i18n/en.js`
- `Mobile/src/shared/i18n/vi.js`

Created this phase:

- `Mobile/src/dev/additionalPreviewRoutes.js`
- `Mobile/src/dev/AdditionalScreenReview.jsx`
- `Mobile/src/dev/productScreenCatalog.js`
- `Mobile/src/features/SCREEN_SHELLS.md`
- `Mobile/src/dev/__tests__/additionalScreenReview.test.jsx`
- `Mobile/src/dev/__tests__/productScreenCatalog.test.jsx`
- `Mobile/src/features/shared/PresentationScreen.jsx`
- `Mobile/src/features/chat/components/ChatToolButton.jsx`
- `Mobile/src/features/chat/components/presentationAccess.js`
- `Mobile/src/features/chat/components/RoomIdentity.jsx`
- `Mobile/src/features/chat/screens/AffinityIdentityRevealScreen.jsx`
- `Mobile/src/features/chat/screens/MediaLocationSharingScreen.jsx`
- `Mobile/src/features/chat/screens/ReportUserScreen.jsx`
- `Mobile/src/features/chat/screens/RevealedChatScreen.jsx`
- `Mobile/src/features/chat/screens/UnmatchConfirmationScreen.jsx`
- `Mobile/src/features/chat/screens/VoiceVideoCallScreen.jsx`
- `Mobile/src/features/profile/screens/EditProfileScreen.jsx`
- `Mobile/src/features/profile/screens/LogoutConfirmationScreen.jsx`
- `Mobile/src/features/profile/screens/MyProfileScreen.jsx`
- `Mobile/src/features/profile/screens/SettingsScreen.jsx`
- `Mobile/src/shared/ui/__tests__/remainingShells.test.jsx`

## Automated verification result

- Shared UI / screen suites excluding the unchanged preview-default gate: 225 passed.
- Developer preview/catalog: 74 passed.
- Localization: 25 passed (including key parity and preference behavior); Vietnamese and English each contain 284 keys.
- Navigation contracts: 34 passed.
- Selected relevant regression total: 358 passed, 0 failed, 0 skipped; includes 50 new tests.
- Running the entire shared UI configuration additionally executes previewGate.test.jsx: its two branch tests pass, while its default-disabled assertion fails because App.jsx already has ENABLE_SHARED_UI_PREVIEW = true for owner review. Full combined configured results are therefore 360 passed, 1 failed, 0 skipped. App.jsx and the gate assertion were preserved; the failure was not suppressed or fixed by changing production startup.
- Scoped ESLint and Babel compilation pass for all 25 added/modified JavaScript files. This is JavaScript presentation work; native verification uses the existing debug APK with the approved SVG dependency and local Metro. No new dependency or production integration was introduced.

## Native review boundaries

The existing local Android AVD initially contained an older debug app without the SVG native module. Installing the existing workspace debug APK resolved that deployment mismatch without changing source or dependencies. Local Metro supplies the current JavaScript.

All ten additional screens were captured in both VI and EN at 360dp and 412dp / 100% font scale. The original Fox/Panda artwork renders. Native inspection led to optional safe-area ownership, bounded header text when call actions are present, and adequate sizing/stretching of the Vietnamese sharing tabs. Controls remain at least 48dp. Longer forms require vertical scrolling; developer controls intentionally consume part of the viewport and are not product UI.

These are screen-shell rendering checks, not visual approval for all future interactions. Reveal uses a restrained approach/fade presentation; full prototype morph choreography, real calls/media/maps, remaining animal artwork, real server permissions/results and production navigation are not claimed. Full TalkBack and docked-keyboard behavior require dedicated validation.

Additional native checks completed: representative RevealedChat, Sharing, EditProfile and Settings surfaces at 150% font scale at both 360dp and 412dp, including lower-field scrolling. No unintended horizontal overflow was observed in those product areas; the external developer selector intentionally scrolls horizontally. Attachments opened/closed, input accepted a local draft, and changing EN to VI retained that draft without app-state reset. The input capture did not show a docked software keyboard, so keyboard avoidance is not certified.

The final native consent-dialog/waiting/Reduced Motion drill could not be captured reliably: asynchronous modal/fixture transitions produced stale accessibility observations, and subsequent emulator interaction became unresponsive. Do not count those final native transitions as passing or use the early `360-consent-review.png` as a dialog capture; it shows the eligible screen before the modal appeared. Consent/authorization, policy-scope reset and Reduced Motion/animation cleanup are covered by the passing component tests. Further native confirmation remains a review item. The verification scripts restored viewport/density/font settings in finally blocks; captures and helpers are outside the repository under `C:/Users/ASUS/AppData/Local/Temp/ezone-26-review/`.

No source under Backend, browser-prototype masters, artwork, authentication/services, app navigation, App.jsx, dependency manifests, or approved product specifications changed in this phase. Previous modified/untracked work was retained. No commit or push was performed.

Final device check confirmed physical 1080×2424, density 420 and font scale 1.0 restored. Final affected-shell rerun: 34 passed, 0 failed, 0 skipped. Final scoped ESLint/Babel: all 25 JavaScript files passed. Task scope audit: 21 created files and 5 modified existing files; protected snapshot hashes unchanged.
