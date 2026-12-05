# EZone matching experience — Connecting Waves

## Scope and design status

Detailed UX proposal for Screens 07 Random Matching, 08 Smart Matching, 09 Ready Confirmation and 10 Match Success. Use the existing 26-screen route map and Firebase eligibility rules. Error, recovery and cancellation are states inside these routes. This specification adds no product screens and implements no integration.

Read alongside [PRODUCT.md](../PRODUCT.md), [navigation plan](FRONTEND_NAVIGATION_PLAN.md) and [design-system plan](EZONE_DESIGN_SYSTEM_PLAN.md). The new owner brief proposes Modern Ocean Blue. That direction is provisional and conflicts with the earlier lavender proposal. For this experience, explore sky blue, ocean blue, white and subtle cyan through semantic color aliases; the earlier plan remains unchanged. Owner approval must resolve the shared palette before components are implemented.

## Experience thesis

Connecting Waves makes searching feel like reaching outward and a confirmed match feel like a connection settling into place. Expanding rings communicate an ongoing search; two anonymous cards become a pair only when the server confirms Matched. Keep one animated focal area and a stable status/action area. Avoid dashboards, invented statistics, compatibility meters, repeated cards and ornamental gradients.

Proposed exploration colors are ocean action `#075A9C`, sky field `#EAF6FF`, white surface `#FFFFFF`, deep text `#12324A` and cyan accent `#6BD4E5`. These are candidates, not finalized tokens or verified rendered contrast. Use white/deep text and a tested dark action foreground pair. Cyan is decorative emphasis, never small-text foreground or the sole status signal. Share spacing, type roles, touch targets and semantic warning/error roles with the design-system plan.

## Screen layouts and hierarchy

| Screen | Wireframe from top to bottom | Primary responsibility |
| --- | --- | --- |
| 07 RandomMatching | Safe app bar with Back and Random Match title; sky-toned illustration field; up to three expanding rings around one neutral avatar; concise status heading and two-line explanation; persistent recovery/status area; full-width outlined Cancel in the safe bottom action region | Show real search state and let the user leave safely |
| 08 SmartMatching | App bar; purpose and preference form using approved inputs; short AI capability explanation; contextual illustration; primary Start Smart Match when backend exists; Home return action | Collect future Smart inputs and communicate availability truthfully |
| 09 ReadyConfirmation | App bar; two anonymous role cards with a calm connecting line; Potential match found heading; mutual-Ready explanation; own consent state and neutral partner state; Ready primary button; Cancel secondary action | Obtain explicit readiness for the current reservation |
| 10 MatchSuccess | Minimal app bar/Back support; paired anonymous-card animation; You're connected heading; Persistent anonymous chat explanation; Continue to chat primary action and Chats return | Open an already confirmed room without trapping the user in animation |

The action region remains stationary when status text changes. On a small-height screen or large font scale, shrink the decorative field first and allow the body to scroll. Cards contain original generic speech/animal artwork and role labels only. During Searching, a second floating card may be a decorative placeholder marked as illustration, without a name, profile or implied real candidate. Reserved states represent an actual reservation but still display no partner identity.

SmartMatching currently shows an informational pending-backend state and preserves any local draft as a draft. It cannot run fabricated search or success. Future Smart search may reuse the wave presentation after an approved contract exists. Offer Random Match only as a separate, explicitly selected Home action; no automatic mode switch.

## UI states and data transitions

| State | Entry evidence | Presentation and permitted transitions |
| --- | --- | --- |
| Searching | find/heartbeat says Waiting and there is no owned reservation | Waves, one anonymous anchor, Searching for a connection. Continue heartbeat; Cancel requests cancellation. |
| Candidate Reserved | Server returns Reserved with reservationId | Stop searching loop; show Potential match found; store the ID and replace search with ReadyConfirmation. This is not Match Success. |
| Ready Confirmation | Existing owned reservation awaiting user's consent | Ready button plus Cancel. Explain the 30-second server window; no exact remaining countdown without server deadline. |
| Submitting Ready | Explicit Ready tap starts one request | Disable duplicate Ready, retain label/progress, keep reservationId. Back/Cancel coordinates with this request. |
| Waiting for Partner | Ready endpoint returns Waiting | Keep the same reservationId and route. Show You're ready. Waiting for your partner. Retry Ready through bounded polling after user consent. |
| Match Success | Ready endpoint returns Matched and roomId, followed by room access validation | Paired-card motion, success copy, Continue to chat. Do not require another find request. |
| Expired / terminal unavailable | Server reports Expired or identifies reservation as unavailable | Stop pending operation, show The connection wasn't confirmed in time. Offer Find another match or Home. A generic 409 alone is not proof of expiration. |
| Canceling | User requests exit | Stop launching further polling, wait for relevant in-flight outcome and cancel response, show Canceling search. |
| Canceled | Server confirms cancellation or no active search, with matching race reconciled | Clear operation and return Home. Do not close existing rooms. |
| Network uncertain | Timeout/disconnect leaves mutation outcome unknown | Freeze progress claims, preserve reservationId, show Connection interrupted. Offer Retry and safe exit/reconciliation. |
| Access denied | Invalid credentials, participant denial or account ineligibility | Delegate session routing or return Home with controlled feedback. Never reveal candidate identity. |

```text
Home -> RandomMatching --Reserved(id)--> ReadyConfirmation(id)
ReadyConfirmation --Ready tap--> submitting --Waiting--> same ReadyConfirmation(id)
same id --Ready result Matched(roomId)--> MatchSuccess(roomId) -> authorized chat
search / reservation --confirmed cancel or expiry--> Home / explicit new search
uncertain response -> recovery -> current server outcome
```

Animation completion never advances the business state. A wave can finish while the backend remains Waiting. A Matched response takes precedence over a cosmetic pending transition. Replace completed matching routes so Android Back cannot return to an old reservation.

## Actual backend boundary and polling proposal

Current endpoints are bodyless POST `/api/firebase-random-match/find`, `/heartbeat`, `/cancel` and `/api/firebase-match-reservations/{reservationId}/ready`. Firebase bearer authentication and eligible account/profile are required. Find/heartbeat return status and reservationId. Ready returns status and roomId. The deadline is 30 seconds on the server; neither response exposes the authoritative expiration timestamp. Source references are the [queue controller](../Backend/WebChatEIU/Controllers/FirebaseRandomMatchController.cs), [Ready controller](../Backend/WebChatEIU/Controllers/FirebaseMatchReservationsController.cs) and [reservation service](../Backend/WebChatEIU/Services/FirebaseMatchReservationService.cs).

For later guided integration, propose a five-second heartbeat cadence while foreground searching, and a two-second Ready retry cadence after the user confirms. Serialize requests, stop on terminal outcomes and back off after failure, for example 2/4/8 seconds capped at 8. These intervals are client scheduling proposals, not backend requirements. Do not retry a failed initial find indefinitely or start another reservation without reconciling the current operation. Pause loops in the background; on resume, recheck using the existing reservation or a nonjoining heartbeat. The server can expire a background reservation or remove a stale Waiting user after its presence rules.

Cancellation has an existing response limitation. Cancel may return Matched without roomId, or NotSearching after a successful Ready already removed queue entries. Keep the known reservationId and any pending Ready result. A subsequent Ready call on an already Matched reservation can recover roomId. The room list can recover completed rooms when the reservation ID is unavailable. There is no general reservation status endpoint, so an ambiguous lost response must stay a recovery state. Do not claim that Cancel definitely prevented a match or that a newly listed room belongs to a particular lost operation without evidence.

Before user consent, never invoke Ready merely to poll: that action records consent. Future authoritative deadline/status recovery is a separate backend enhancement. Multiple Active rooms remain independent, and find does not require Unmatch.

## Motion score

| Event | Timing | Presentation / interruption policy |
| --- | --- | --- |
| Enter Searching | 0–220 ms | Fade in the stable status and original illustration; no staged delay to Cancel |
| Wave loop | 1800 ms per ring, three starts spaced 600 ms | Expand a thin ring from about 0.65 to 1.25 scale, fading 0.25 to 0 opacity. Clip to illustration field and pause offscreen. |
| Anonymous floating art | 2400 ms cycle | At most two low-amplitude 4–6-unit vertical movements. No moving target controls or real-person carousel. |
| Reserved transition | 180–240 ms | Settle waves and introduce second neutral card. Ready becomes available immediately on route readiness. |
| Ready acknowledgment | 120–180 ms | Own role receives text plus check icon; partner remains Waiting unless verified by a future response |
| Confirmed Matched | 0–450 ms | Translate two anonymous cards toward a shared center, retaining a gap. Add a restrained cyan connection line. |
| Success settling | 450–700 ms | Cards settle without elastic bounce; heading appears. Continue is usable immediately and can skip motion. |

Use transform and opacity with built-in Animated first, native driver where supported. Avoid animating layout/shadows or adding a shader/particle dependency. Native navigation owns route transitions. One animation controller consumes state and owns stop/reset cleanup. No animation callback sends Ready, joins a queue or creates a room. On reduced motion, use static rings and a paired illustration with a short fade or immediate state change. Success copy and Continue are identical.

## Copy specification

English is review copy only; localization is undecided. Keep strings separate in implementation and allow Vietnamese expansion.

| Situation | Suggested text / action |
| --- | --- |
| Searching | Looking for your next connection / Your existing chats stay open. / Cancel |
| Reserved | Potential match found / Both of you need to confirm within the server's 30-second Ready window. / I'm ready |
| Waiting after consent | You're ready / Waiting for your partner to confirm. / Cancel |
| Confirmed | You're connected / Your anonymous chat is ready. / Continue to chat |
| Expiration | This connection wasn't confirmed in time / You can try again when you're ready. / Find another match |
| Recovery | We couldn't confirm the latest status / Your request may have reached the server. Let's check before trying again. / Check status |
| Smart pending | Smart matching is being prepared / Personalized matching will appear here when its service is available. / Back to Home |
| Cancel/match race confirmed | Your match was confirmed before cancellation / You can open the room or find it in Chats. / Open chat |

Never display a made-up compatibility percentage, estimated wait, online count, candidate identity or mutual readiness not supplied by the backend. A server-persisted room survives choosing Chats instead of opening it immediately.

## Android, accessibility and edge cases

- Hardware/predictive Back uses the same cancellation intent as Cancel during search/reservation. Keep feedback responsive and expose retry on failed cancellation. An explicit uncertain-exit confirmation may return Home while preserving recovery state; never leave a permanent Back trap. All confirmations stay inside the existing screen scope.
- MatchSuccess Back returns Chats after completed task-stack cleanup. Opening chat validates membership/status. A room already Closed routes to Screen 14 with required roomId.
- Use 48×48 minimum targets, high-contrast copy, text scaling and a visible Cancel. Wave visuals are inaccessible decoration. Announce Potential match found, Ready submitted and Matched once; no repeated loop announcements or second-by-second urgency.
- Distinguish network failure, account ineligibility and server conflict. A future chat-only restriction must follow explicit matching policy rather than being silently treated as an account ban.
- Repeated taps, repeated responses, rotation, rapid route entry and account switching cannot create duplicate client operations. Key the operation by account and reservation, ignore stale operation responses, clear private state on account change and cancel pending effects.
- Process death may lose local state. Any later recovery record stores only the minimum account-bound identifier and requires server revalidation. Never persist passwords or tokens in route parameters.
- A historical room, a removed participant, or a failed JoinRoom is an access/recovery state, never a reason to simulate another successful match.

## Proposed modules for later implementation

| Proposed path | Responsibility and academic explanation |
| --- | --- |
| `Mobile/src/features/matching/screens/RandomMatchingScreen.jsx` | Screen 07 renders search state and delegates intents. Explain why UI does not own transactions. |
| `Mobile/src/features/matching/screens/SmartMatchingScreen.jsx` | Screen 08 owns preference presentation and pending-service feedback. Explain why it cannot substitute Random. |
| `Mobile/src/features/matching/screens/ReadyConfirmationScreen.jsx` | Screen 09 renders explicit consent and pending partner state for required reservationId. |
| `Mobile/src/features/matching/screens/MatchSuccessScreen.jsx` | Screen 10 renders confirmed room success and navigation intent. |
| `Mobile/src/features/matching/components/ConnectingWaves.jsx` | Stateless illustration/motion input; loops only when requested and supports reduced motion. |
| `Mobile/src/features/matching/components/AnonymousPair.jsx` | Role-safe cards reused for Reserved/Ready/Success; cannot accept identity payloads. |
| `Mobile/src/features/matching/hooks/useMatchingSession.js` | Account-bound search/reservation state, serialized requests, cancellation and stale-response handling, consistent with the navigation plan. |
| `Mobile/src/features/matching/hooks/useMatchingMotion.js` | Animation sequencing, interruption and accessibility. Consumes presentation states only. |
| `Mobile/src/features/matching/api/matchingApi.js` | Future wrapper over existing authenticated transport for actual endpoints; preserves status and failure category. |

State flow is UI intent -> matching state owner -> approved API adapter -> Firebase-authenticated backend -> state result -> presentation and root navigation. Preserve existing Firebase session and SignalR utilities. Chat owns JoinRoom after a confirmed room is opened. Illustrations must be original EZone assets, without copied ChatAIya faces or layout.

## Review acceptance criteria

1. All four experiences use Screens 07–10 and introduce no additional product route.
2. Searching and Candidate Reserved cannot display Match Success without Matched and roomId.
3. Repeated Waiting responses preserve reservationId and user consent; polling before consent never invokes Ready.
4. No exact deadline countdown appears without authoritative data. Client animation never controls expiry.
5. Cancel, lost response, expiry and Matched races have recoverable, explicitly distinguished states; existing rooms remain Active.
6. Smart backend-pending state never performs fake search or Random fallback.
7. Reduced motion, large text and TalkBack convey the same result with usable Cancel/Continue actions.
8. Success remains usable without waiting for the animation; resume and process interruption preserve or safely recover the room.
9. Future component tests cover motion state inputs; integration tests separately cover actual status transitions and guarded backend calls. Device review verifies Back, insets, low-end frame performance and interruption cleanup.

## Open decisions and next checkpoint

Confirm the provisional Ocean Blue direction against the lavender plan, original illustration treatment, copy language and whether the proposed polling budget is acceptable. Exact countdown and complete reservation recovery require an approved backend contract. Smart preferences and AI behavior remain pending. Review a four-screen storyboard plus searching/Ready/error/reduced-motion variants before shared-component implementation. Demonstrations must label fixture-only Smart states explicitly. No production or emulator verification was run to create this document.
