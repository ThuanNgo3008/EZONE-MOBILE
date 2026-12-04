# EZone mutual identity reveal — Unfold the Connection

## Scope and implementation boundary

Detailed UX proposal for Screen 17 Affinity & Identity Reveal and Screen 18 Revealed Chat. Consent, warning, pending, error and recovery states remain inside these screens through inline content, dialogs or sheets. Preserve exactly 26 product screens and the authorization gates in [PRODUCT.md](../PRODUCT.md) and the [navigation plan](FRONTEND_NAVIGATION_PLAN.md).

The backend currently stores reveal-related room fields but has no mutual consent workflow, authorized identity response, eligibility rules or reveal feature permissions. This specification defines future UX and required integration capabilities. It does not represent a functioning reveal feature, invent an API route or modify the backend. A live screen must currently show pending-backend availability and keep reveal actions unavailable with an explanation.

## Original visual concept

Unfold the Connection turns two generic role cards into authorized identities through one quiet, continuous reveal. Approach signals mutual connection; unfolding signals a deliberate change in disclosure. A short cyan connection stroke supports the movement. Personal content appears only after backend-confirmed authorization. Animation is an optional acknowledgment of an already committed fact.

Modern Ocean Blue is the owner's provisional direction. Explore sky field `#EAF6FF`, ocean action `#075A9C`, deep text `#12324A`, white content and cyan accent `#6BD4E5`. Use semantic aliases and shared typography/spacing. These candidate values have not undergone rendered contrast review. The existing [design-system plan](EZONE_DESIGN_SYSTEM_PLAN.md) still proposes lavender; reconcile the direction before implementation. Reference-inspired softness must use original EZone artwork and composition. Avoid collectible-card styling, percentage gauges, confetti or a romantic implication not established by the product.

## Wireframe and hierarchy

| Screen/state | Top-to-bottom layout |
| --- | --- |
| 17 Anonymous / pending backend | Back app bar; Affinity & Identity Reveal title; two generic anonymous cards; concise availability explanation; readable privacy statement; return to chat action. No functional Reveal button or invented score. |
| 17 Future eligible | App bar; two anonymous cards centered in a quiet field; verified eligibility explanation; disclosure summary listing exact permitted fields; Review reveal action; Keep chatting anonymously secondary action |
| 17 Consent confirmation | In-screen dialog/sheet with permanence notice, the room-specific scope, exact disclosure categories and Confirm reveal / Keep anonymous actions. No preselected consent. |
| 17 Waiting for partner | Same anonymous cards; You agreed to reveal heading; pending explanation; current server-confirmed consent status and Refresh/return action; withdrawal only if supported by future policy |
| 17 Confirmed animation / identity | Same field becomes the reveal stage; authorized details below or within expanded cards; Continue Chatting action; status and error region without layout jump |
| 18 Revealed Chat — future | Familiar chat structure; authorized participant display name/avatar and Revealed label; permission-gated actions; history and composer. Restriction/Closed states use existing shared patterns. |

The stage occupies approximately the middle third of a compact phone viewport. Keep text/actions below it reachable. At large font scale, use vertically stacked cards or a simple crossfade and scrollable details. Two cards are the core illustration, not a stack of panels surrounding every sentence. If a custom avatar is not authorized, use the approved generic fallback even after reveal.

Affinity is a separate future capability. Its score definition and computation are unimplemented. Omit the score rather than displaying the room model's default zero or a made-up percentage. A future score cannot prove consent or unlock reveal. Any explanation of score inputs must respect approved profile disclosure.

## State model and transitions

| State | Required evidence | UI and next action |
| --- | --- | --- |
| Anonymous | Authorized room access, no confirmed reveal | Neutral role labels and artwork. Remain in anonymous chat. |
| Reveal Eligibility | Future backend returns a current eligibility decision for this participant and room | Show eligible or a factual reason for unavailability; Review reveal only when allowed. |
| Consent Confirmation | User opens review from an eligible state | Explain permanence and exact fields, then explicit Confirm. Dismissing has no effect. |
| Consent submitting | Explicit confirmation and one in-flight request | Disable duplicate Confirm; show progress. Navigation cannot claim the request failed merely because it timed out. |
| Waiting for Partner Consent | Backend confirms own consent, mutual authorization incomplete | Keep partner anonymous. Return to anonymous chat remains possible. |
| Mutual Reveal Confirmed | Future backend atomically commits mutual consent and authorizes current room/user | Resolve allowed identity data through the future access contract. No local consent arithmetic. |
| Identity loading | Mutual authorization known but allowed payload unavailable | Keep generic identities and offer retry. Do not start a half-loaded reveal using cached private data. |
| Reveal Animation | Current membership and reveal authorization plus permitted payload are established | Run the 1700 ms acknowledgment, or skip/reduce motion. |
| Identity Display | Authorized fields remain valid after animation or recovery | Render only permitted values with fallback for absent fields; Continue Chatting. |
| Revealed Chat | Authorized room resolver confirms current revealed mode | Screen 18 uses actual capabilities and identity. Closed room instead opens Screen 14 read-only history. |

```text
Anonymous -> verified eligibility -> review -> explicit consent submission
submission -> own consent recorded -> Waiting for Partner (still anonymous)
backend mutual confirmation -> authorized identity fetch -> optional reveal animation
authorized Identity Display -> Continue Chatting -> Revealed Chat
unavailable/unknown -> withhold private fields -> retry or anonymous return
membership lost -> clear protected content -> Chats
Closed -> authorized read-only ChatHistory(roomId)
```

Returning from Screen 17 does not imply withdrawal of submitted consent. Before submission, Cancel only dismisses confirmation. While a request is in flight or after own consent is recorded, explain the current or uncertain outcome. A withdrawal action must await an explicit backend contract defining whether and when withdrawal can win against mutual commit. No reverse-reveal action exists after a successful mutual transition.

## Animation timeline — proposed, optional and interruptible

The timeline begins after backend mutual authorization and permitted identity data are available. The server commit time is independent of this clock. The Continue action or accessible Skip animation is available immediately once authorized content can be presented.

| Phase | Time | Visual action | Privacy rule |
| --- | --- | --- | --- |
| A — Connection | 0–450 ms | Two anonymous cards translate toward center, preserving a small gap. A subtle cyan stroke appears between them. | Anonymous faces and labels remain until the authorized transition; no identifying initials or image previews. |
| B — Unfold | 450–1050 ms | Use opposing horizontal panel translations and crossfade to suggest unfolding. Generic overlays fade and authorized avatar treatment appears. Avoid costly perspective flips, live blur and masked private-image preloading. | Personal layers mount only after authorization. They are not hidden behind an anonymous cover during the pending state. |
| C — Identity Display | 1050–1700 ms | Settle cards into a stable layout. Show authorized name and any individually permitted cohort/major fields. Continue Chatting remains reachable. | Omit missing or unauthorized fields, including cached values. No automatic extra profile lookup. |

Use gentle deceleration and no overshoot. Keep the focal sequence to one reveal per observed transition. Local per-room acknowledgment can suppress replay but cannot grant reveal access. Reopening an already revealed room goes directly to authorized content. An authorization/membership change during animation cancels it and clears content. In the absence of a real push contract, the last authorization check has a freshness limit that must be defined during integration.

Reduced motion replaces movement with an immediate authorized identity state or a 100–150 ms crossfade. TalkBack announces the mutual reveal once and moves focus to the stable heading/actions, rather than narrating card phases. Skipping never changes stored consent. If backgrounded or interrupted, stop the animation and revalidate on resume before showing either identity or revealed-only actions. Never restart the ritual as a substitute for checking state.

## Proposed user-facing copy

English is review copy. UI language and Vietnamese localization remain undecided. Actual field names must be generated from the future backend's authorized disclosure policy.

| Context | Proposed text |
| --- | --- |
| Current unavailable feature | Identity reveal is being prepared. Your identities remain anonymous here. |
| Future eligible state | You can choose to share your identity in this conversation. Both people must agree. |
| Consent title | Reveal your identity in this room? |
| Consent explanation | If both of you agree, the information listed below will be shared permanently for this connection. Your other rooms stay anonymous unless you separately reveal there. |
| Confirm / dismiss | Confirm reveal / Keep anonymous |
| Own consent recorded | You agreed to reveal. Your partner remains anonymous until both of you agree. |
| Uncertain submission | We couldn't confirm whether your choice was saved. Check the status before submitting again. |
| Mutual confirmation | You both agreed to reveal. |
| Identity payload unavailable | Your reveal is confirmed, but the shared details couldn't be loaded. / Try again |
| Completion | Your connection is now revealed. / Continue Chatting |
| Membership lost | You no longer have access to this room. / Back to Chats |

The disclosure list must be explicit before consent. If avatar, name, cohort or major is not approved for sharing, remove it from both the consent summary and final identity UI. Permanence means the product's room-specific reveal state cannot be reversed by local navigation. It is not a promise that a user can force another person to forget viewed information or that legal retention/account-deletion policy is already defined.

## Privacy and capability boundaries

- Current Firebase identity, app eligibility and room membership are required before reading room state. A route parameter `revealed=true`, a local toggle, an AffinityScore, two local checkmarks or animation completion cannot grant disclosure.
- A future atomic mutual-consent transition must bind room ID, participant UIDs, disclosure-policy version and explicit consent. The client never obtains the partner UID or private profile fields through an anonymous route merely to prepare an animation.
- Authorize every identity payload and privileged mutation on the backend. Gate Screen 18 on server state, not just on `IsRevealed` sent as a navigation hint. Firestore fields alone do not implement these guarantees.
- A reveal in room AB cannot change room AC. Cache authorized data per account and room, invalidate on logout/account switch or membership denial, and keep it out of URLs, navigation parameters, diagnostic logs and generic notification previews.
- Calls, images, camera and location require mutual reveal plus their own backend capability and user/device permissions. Their buttons stay pending/unavailable until implemented. A microphone permission does not grant call authorization.
- Reconnect and resume recheck membership/status/capabilities. Temporary network loss never reverses permanent reveal or grants offline access to an uncertain private payload. Exact cache retention and screenshot/app-switcher policy remain open.
- Closed history remains available to authorized participants, but it does not grant calls, sharing or new messages. Identity display inside Closed history requires its own future authorized contract; do not infer it from historical message access.
- A future chat-only restriction blocks sending under its policy while leaving applicable information and appeal access reachable. Full account bans use the navigation plan's distinct account-ineligible flow. Reveal eligibility during restriction needs explicit policy.

## Future backend capabilities required

The following describes capabilities, not routes that exist today.

1. Authenticated eligibility and authoritative current reveal/consent status for the room, including stable state/revision identifiers and safe reasons for denial.
2. Explicit consent submission with a disclosure-policy version, idempotency/retry behavior and transactionally enforced participant ownership.
3. Atomic mutual commit and permanent room-specific reveal state. Define concurrent Unmatch/Report, account disablement and consent races.
4. A minimal allowlisted identity response, with authorized avatar delivery and per-field consent semantics. Never return raw user documents or private storage URLs by default.
5. Status reconciliation after interrupted requests, plus an optional authorized notification/push contract. Define ordering, duplication and reconnect behavior before relying on events.
6. Defined cancellation/withdrawal rules before mutual commit, and explicit rejection once the permanent transition has committed.
7. Server-enforced call/media/location capability permissions and interaction with Closed rooms, moderation restrictions and account bans.
8. Auditable consent records, retention, privacy review and guarded regression tests covering two participants, retries, unauthorized access and independent rooms.

Reuse Firebase bearer authentication, Firestore transaction ownership and SignalR security conventions when these are approved. Preserve the existing single-instance deployment restriction until coordinated authorization is implemented. Existing backend test results do not prove any future reveal behavior.

## Errors, races and recovery

| Scenario | Required behavior |
| --- | --- |
| Double tap / response duplication | One local in-flight intent and future server idempotency. Render one transition using room/revision identity. |
| Consent request times out | Preserve uncertain state; recheck status before another submission. Never tell the user consent was withdrawn. |
| Partner declines or is ineligible | Show only the reason/status the backend permits. Stay anonymous; no guessed identity or blame. Exact decline semantics await policy. |
| Partner consents while screen is closed | On next authorized focus, reconcile server state. Offer current revealed conversation without requiring another ritual or consent. |
| Unmatch/Report races with consent | Future backend determines the legal terminal state transactionally. Closed response routes to read-only history; withheld identity stays withheld. |
| Payload loads partially / avatar fails | Wait for an adequate authorized summary before focal motion. Use a generic avatar fallback if allowed; never fetch private data from another room. |
| Connection loss during animation | Stop, show recovery and revalidate before continuing. Backend reveal permanence survives interrupted presentation. |
| Token revoked or account disabled | Session owner handles denial, cancels work and clears protected content. No animation exception bypasses auth. |
| Account switch / process death | Drop prior account identity state and re-fetch using the current account. Persist no identity payload in route restoration. |
| Already revealed | Show authorized state directly; do not ask for consent again or reset the room to anonymous. |

## Proposed React Native modules

| Future path | Responsibility and rationale |
| --- | --- |
| `Mobile/src/features/chat/screens/AffinityIdentityRevealScreen.jsx` | Screen 17 composes availability, consent, pending, authorized display and errors. It displays only state supplied by the access owner. |
| `Mobile/src/features/chat/screens/RevealedChatScreen.jsx` | Screen 18 reuses chat transcript/composer presentation and exposes only allowed identity/tools. Preserve existing room-specific messaging protections. |
| `Mobile/src/features/chat/components/RevealConsentSheet.jsx` | Exact disclosure, permanence and explicit choice within Screen 17; no additional route. |
| `Mobile/src/features/chat/components/RevealStage.jsx` | Original anonymous cards, connection stroke and animated unfolding. Receives authorized display data only after the gate. |
| `Mobile/src/features/chat/components/AuthorizedIdentitySummary.jsx` | Allowlisted fields and fallback/avatar error handling; shared with the authorized header where appropriate. |
| `Mobile/src/features/chat/hooks/useRoomReveal.js` | Future state/status/consent reconciliation, request generation and account/room ownership. No animation timing. |
| `Mobile/src/features/chat/hooks/useRevealMotion.js` | 1700 ms sequence, interruption, skip and reduced-motion state. Cannot approve consent. |
| `Mobile/src/features/chat/api/revealApi.js` | Future contract adapter using approved transport. Existing legacy `services/revealApi.js` routes are not compatible backend evidence. |

The proposed reveal state owner composes with `useRoomAccess` and the session provider from the navigation plan. Data flow is explicit user consent -> future authenticated API -> authoritative mutual status -> authorized identity -> presentation -> navigation. The reveal animation receives that result and never triggers backend commit. `firebaseSignalR.js` remains the connection factory for approved chat behavior; no reveal event name is invented here.

For academic defense, explain why identity cannot be prefetched while anonymous, how retries differ from repeat consent, why room-scoped state prevents cross-room disclosure, and why animation completion cannot authorize a capability. Test presentation with clearly labeled fixture data separately from future guarded authorization integration.

## Accessibility and acceptance criteria

1. Screens 17 and 18 remain inside the existing 26-screen map; consent, errors, details and appeal feedback add no new product screens.
2. Current backend-pending mode never produces a real successful reveal. Fixture demonstrations are isolated and visibly labeled.
3. No partner identity reaches the component tree, accessibility tree or network preloading before backend-confirmed mutual authorization.
4. Consent copy names the actual fields, explicit mutual choice and permanence for this room. Waiting keeps both sides anonymous to each other until authorized.
5. The 0–450 / 450–1050 / 1050–1700 ms sequence is optional and interruptible. Reduced motion, TalkBack and Skip provide equal access to confirmed content.
6. Actions have 48×48 minimum targets, readable contrast and scalable text. Focus moves to stable headings/actions after transitions. Color alone never communicates eligibility or reveal state.
7. Unmatch, member removal, revoked credentials, interrupted requests and account switching cannot leak identity from cached or stale responses.
8. Other rooms stay anonymous and available under their own policies. A revealed room cannot locally revert or grant other rooms access.
9. Continue Chatting resolves current room state; Closed goes to authorized read-only history. Calls/media/location remain gated by their own future backend permissions.
10. Future backend tests must prove atomic consent and disclosure authorization; motion tests cannot establish those security properties. Android review covers low-end performance, large text, Back, app background/resume and reduced motion.

## Open questions and design-review checkpoint

The Ocean Blue palette is provisional and differs from the earlier lavender proposal. Reveal eligibility thresholds, authorized identity fields, avatar delivery, consent withdrawal, decline semantics, retention and screenshots/app-switcher privacy are unresolved. Calls/sharing and reveal interaction with restrictions need explicit future policy. Cohort and major are examples awaiting approval, not guaranteed disclosure fields.

Next review should assess Screen 17's anonymous, consent and waiting storyboard; the three animation keyframes; the reduced-motion alternative; and Screen 18's authorized header using clearly synthetic examples. Approve copy, privacy boundaries and visual direction before component work. Backend design and integration approval are separate checkpoints. No runtime security or visual performance validation was performed in this documentation step.
