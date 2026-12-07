# EZone 2.0

<!-- impeccable:product-schema 1 -->

## Platform

android

Android is the current mobile target. The existing React web client is secondary to this rebuild. iOS is a possible future expansion.

## Users and product purpose

EZone 2.0 is a mobile-first anonymous social connection application exclusively for EIU university students. Students use verified EIU accounts to discover partners, establish anonymous conversations, and maintain multiple independent connections.

The product must support a credible academic demonstration and technical defense. The product owner must personally understand and practice frontend-backend integration.

## Technical context and source authority

- The mobile application uses React Native CLI and JavaScript in `Mobile/`. JSX and JavaScript screens already exist, alongside scaffold TypeScript configuration and tests.
- The student-facing product UI is React Native in `Mobile/`. `Frontend/Chat/`
  retains the separate browser-based Admin moderation workspace; it is not a
  second student chat application.
- The backend uses ASP.NET Core 8 Web API, Firebase Authentication, Cloud Firestore, and SignalR in `Backend/WebChatEIU/`.
- Authentication uses Firebase. Verified business rules and current backend source take precedence over outdated README text and legacy frontend calls.
- The backend source inspected for initialization is commit `2bf77ddfedad7fa629f9580e1f03197f4e9d77f0`. The working branch at initialization is `codex/frontend-rebuild`.
- Product requirements below include future functionality. Model fields, dependencies, mock screens, or endpoint names alone do not establish feature completion.

## Official frontend scope

All 26 screens are mandatory design scope. Backend readiness affects integration scheduling and feedback states, while each screen remains part of the planned redesign.

| Number | Screen | Group |
| --- | --- | --- |
| 1 | Splash Screen | Authentication and onboarding |
| 2 | Welcome / Onboarding Screen | Authentication and onboarding |
| 3 | Login Screen | Authentication and onboarding |
| 4 | Register Screen | Authentication and onboarding |
| 5 | Email Verification Screen | Authentication and onboarding |
| 6 | Home Screen | Home and matching |
| 7 | Random Matching Screen | Home and matching |
| 8 | Smart Matching Screen | Home and matching |
| 9 | Ready Confirmation Screen | Home and matching |
| 10 | Match Success Screen | Home and matching |
| 11 | Chat Room List Screen | Chat and social connection |
| 12 | Anonymous Chat Screen | Chat and social connection |
| 13 | Chat Room Details Screen | Chat and social connection |
| 14 | Chat History Screen | Chat and social connection |
| 15 | Unmatch Confirmation Screen | Chat and social connection |
| 16 | Report User Screen | Chat and social connection |
| 17 | Affinity & Identity Reveal Screen | Chat and social connection |
| 18 | Revealed Chat Screen | Chat and social connection |
| 19 | Voice / Video Call Screen | Chat and social connection |
| 20 | Media & Location Sharing Screen | Chat and social connection |
| 21 | My Profile Screen | Profile, settings and information |
| 22 | Edit Profile Screen | Profile, settings and information |
| 23 | Settings Screen | Profile, settings and information |
| 24 | Logout Confirmation Screen | Profile, settings and information |
| 25 | Community Guidelines Screen | Profile, settings and information |
| 26 | About EZone Screen | Profile, settings and information |

## Confirmed business rules

- Students must have valid, verified EIU accounts. Current matching eligibility additionally requires an enabled Firebase Auth account and an active, non-banned, non-deleted Firestore profile.
- Random Match creates a reservation with a 30-second mutual Ready deadline. Both participants must confirm within the deadline to create a persistent Active anonymous room.
- A Waiting response during Ready confirmation preserves the existing reservation ID. Continue using that reservation ID to obtain the eventual room result.
- Active anonymous conversations persist without mandatory five-minute chat or two-minute continuation periods.
- A student can maintain multiple Active rooms and immediately search for another partner after successful mutual Ready.
- Unmatch closes only the selected room. Authorized participants retain read-only access to Closed-room history.
- Smart Match must never automatically fall back to Random Match.
- Planned Identity Reveal requires mutual consent and is permanent. Anonymous participant identities stay protected until reveal is authorized.
- Planned voice/video calls, images, camera use, and location sharing are available only after successful mutual Identity Reveal. Client presentation and backend authorization must both respect this gate when those workflows are implemented.

## Current functionality and planned backend work

| Capability | Source-backed status at initialization |
| --- | --- |
| Firebase account creation, verification, resend and session eligibility | Implemented, with emulator and HTTP regression coverage. Real SMTP delivery and production token discovery/rotation and refresh exchange retain verification gaps. |
| Random Match, heartbeat, reservations and mutual Ready | Implemented with eligibility, ownership, repeat-match prevention and emulator transaction tests. The API does not expose an authoritative Ready deadline/status lookup for client recovery. |
| Persistent anonymous text chat and multiple Active rooms | Implemented through protected REST and SignalR paths, with history, Unmatch and reporting evidence. |
| Authenticated room list | Implemented at `GET /api/firebase-chat-rooms` with cursor pagination and anonymous summaries. Required indexes and deployment constraints are documented in the Phase 2F report. |
| Message pagination | Implemented by the backend. The existing Firebase mobile chat loads the first 20 messages and needs older-page integration. |
| Smart Match AI | Pending backend implementation. A Smart reservation mode and profile interests/purpose foundations exist. Candidate selection, AI ranking and preference logic are unfinished. |
| AI chat safety and moderation | Pending backend implementation. Current `ModerationService` uses keyword and regular-expression checks. Contextual AI decisions, warning progression, temporary restriction policy, appeals and review are unfinished. |
| AffinityScore and Identity Reveal | Schema foundations exist. Scoring, mutual consent and permanent reveal transitions are pending backend implementation. |
| Revealed chat, calls, chat media and location sharing | Pending backend implementation, including reveal-based authorization and privacy controls. |
| Profile management | Registration creates profile information and session lookup exposes an identity summary. Full profile retrieval/editing requires backend work. |
| Logout | Local Firebase credential clearing exists. A user-triggered server logout/revocation API is pending. |
| Historical Temporary / AwaitingDecision documents | Compatibility handling remains. Existing data requires a separately approved migration decision. |

The existing mobile navigation still uses legacy login, queue, chat and account API paths. `FirebaseChatRoomScreen.js` and Firebase session utilities provide reusable integration foundations, but that screen is not registered in the current navigator. The rebuild needs guided integration of room discovery, role-based message ownership, Ready polling, reconnect history reconciliation and explicit closure actions.

## Mandatory AI product goals

### Smart Match

Provide AI-powered matching that considers interests, conversation purposes, cohort and relevant compatibility information. Respect user preferences, existing matching constraints and the prohibition on automatic Random Match fallback. Model selection, inputs, consent, ranking policy and failure behavior require explicit design before implementation.

### AI chat safety and moderation

- Detect harassment, bullying, threats, hate speech, scams, privacy violations and other harmful behavior using conversation context.
- Support Vietnamese language and slang where applicable.
- Issue a warning for a sufficiently established first violation.
- Apply temporary chat restrictions for sufficiently established repeated violations under an explicit policy.
- Provide appeal and review mechanisms.
- Permanent bans must not be based solely on an unreviewed AI prediction.
- Respect student privacy and secure message processing.

Both AI capabilities remain mandatory product goals. The current keyword moderation service does not satisfy the contextual AI requirement. Enforcement thresholds, restriction duration, reviewer responsibilities, provider choice and data-retention rules remain open decisions.

## Brand commitments and design direction

The product owner specifies a modern, friendly, youthful and student-oriented EZone identity, with a soft purple/lavender-inspired visual language, rounded cards and controls, clean typography, comfortable spacing and attractive matching and chat animations. These are confirmed direction constraints. Detailed design tokens and screen layouts will be established separately.

ChatAIya screenshots supplied by the product owner are intended inspiration. Create original EZone branding, assets and layouts adapted to student privacy and functionality. The screenshots were not available in the material inspected for this initialization, so no screenshot-specific visual claims are recorded.

Use Impeccable for design-system consistency, design reviews and quality audits across all 26 screens. Loading, empty, error, disabled, pending and recovery states belong in the design scope alongside successful states.

## Accessibility and inclusion

Follow appropriate Android mobile accessibility guidance. Plan readable contrast, text scaling, accessible labels and focus order, usable touch targets, reduced-motion alternatives and clear feedback that remains understandable without color alone. UI language and localization strategy remain undecided. Vietnamese/slang support for moderation is a separate confirmed requirement.

## Development and learning workflow

The confirmed React Native workflow is code-first. Establish product context, frontend architecture and the design system before screen implementation. Review visual quality with Impeccable. Keep backend integration as a separately approved, guided learning process.

For each major module, explain its purpose, rationale, project location, implementation, frontend-backend data flow, tests and error handling. Proceed in reviewable steps so the owner can implement and defend the integration personally. Repository audits, UI assistance and code reviews are supported. Broad autonomous backend integration requires explicit approval.

Preserve verified business logic and reusable integration utilities where appropriate. Initialization creates this product record only. Application source edits, architecture changes, commits, pushes, merges, branch resets and source deletion require separate authorization.

## Evidence and operational constraints

- [Backend comprehensive audit](Backend/EZONE_BACKEND_COMPREHENSIVE_AUDIT.md) records feature readiness and integration gaps at its audited baseline. Later source and phase reports supersede earlier findings where explicitly verified.
- [Phase 2F room-list contract](Backend/PHASE_2F_CHAT_ROOM_LISTING.md) defines pagination, anonymous summary fields and Firestore indexes. Its final recorded regression result is 431 passed, zero failed and zero skipped, with all three builds successful. These are prior verified results rather than a new initialization test run.
- [SignalR security review](Backend/PHASE_2D_3B_SIGNALR_SECURITY_REVIEW.md) retains the single-active-backend-instance deployment restriction and documents authorization timing, account lookup costs and process-local subscription tracking.
- [Worker review](Backend/PHASE_2D_4_BACKGROUND_WORKER_REVIEW.md) records cancellation and cleanup limitations. The intermittent Random Match Firestore Emulator lock timeout remains unresolved despite passing reruns.
- [Mobile navigator](Mobile/src/navigation/AppNavigator.jsx), [Firebase session utilities](Mobile/src/services/firebaseSession.js), [Firebase chat screen](Mobile/src/screens/FirebaseChatRoomScreen.js) and [backend moderation](Backend/WebChatEIU/Services/ModerationService.cs) support the current-state distinctions above.
- Use guarded local Firebase emulators for approved integration development. Production Firebase access and historical-data migration need explicit authorization.

## Open product decisions

1. Primary UI language, bilingual behavior and localization rollout.
2. The relationship between Chat Room List and Chat History, including filtering and Closed-room organization.
3. Smart Match preferences, purpose taxonomy, AI inputs and behavior when no suitable match is available.
4. AI moderation evidence thresholds, warning/restriction progression, duration, appeals, reviewers and secure processing/retention policy.
5. AffinityScore meaning, mutual reveal eligibility and the exact identity fields disclosed after consent. Permanence and mutual consent are already confirmed.
6. Call, media and location permission, sharing and retention policies after reveal.
7. Profile fields, editable fields and logout scope for the redesigned product.
8. ChatAIya reference images for later visual review, plus EZone-owned logo and asset choices.

These open decisions do not reduce the mandatory 26-screen scope or either AI goal. Future screens can be designed with clearly identified pending integration states while backend business logic is developed and approved separately.
