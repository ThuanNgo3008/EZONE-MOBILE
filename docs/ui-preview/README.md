# EZone Lavender connection study

Open `index.html` directly in a browser. This existing standalone prototype uses HTML, CSS, inline SVG and plain JavaScript. It needs no server, packages, credentials or network access. Application and backend source remain unchanged.

## Review controls and boundaries

Choose Matching, Identity reveal, or Chat & safety. The single persistent **DEMO / SIMULATED DATA** notice is outside the phone. All names, photo thumbnails, maps, positions, messages, permissions and outcomes are fictional. There are no camera, gallery, GPS, Firebase, HTTP, upload or authentication calls. English is review copy; localization is not finalized.

Select individual gallery states or use Play/Pause for the two signature storyboards. External Demo partner actions advance mutual Ready or consent. Reduced Motion, Replay and 360/390/412 px sizing remain available. Reset demo conversations restores the original local data and returns the selected gallery to its first state. It is a reviewer tool, not a product feature.

Within Screen 20, use Sharing demonstration state to inspect permission and recovery variants. Advance demo time by 5 minutes changes the controlled live-sharing clock. It is not a real clock or expiration mechanism. Next message action can fail Edit or Unsend once; the following retry succeeds locally. These controls never grant production permissions.

The gallery still maps to the approved 26-screen scope. Media and Location are separate contextual views of Screen 20, not new product routes. Warning, restriction, appeal and message actions remain states/sheets inside existing chat screens.

## Authoritative animal identities

The active backend matching flow assigns exactly:

| Room role | Anonymous label |
| --- | --- |
| User1 | Anonymous Fox |
| User2 | Anonymous Panda |

Evidence inspected read-only:

- `Backend/WebChatEIU/Services/FirebaseMatchReservationService.cs:449` and `:450` assign these names when mutual Ready creates the Active room.
- `Backend/WebChatEIU/Controllers/FirebaseChatRoomsController.cs:120` returns the role-safe partner label in the room list. Room detail resolves the stored own/partner nicknames around lines 189–191. The development room-creation path also uses Fox/Panda.
- `Backend/WebChatEIU/Models/Firestore/FirebaseChatRoom.cs` stores the two participant nicknames. There is no generalized animal catalog or species-selection service in the inspected active backend.
- No animal asset mapping was found in `Mobile/src`. Legacy `Frontend/Chat/src/components/CartoonAvatar.jsx` randomly chooses from 12 emoji/name pairs; it is not authoritative for the Firebase role mapping and is not reused.

The approved Fox and Panda geometry is now preserved in portable, self-contained SVG master files. The prototype registry renders those same drawings in Matching, room rows, Anonymous Chat, room details, consent and pre-reveal cards. Each room fixture has an explicit `myRole`; connection-b reverses the current user's role to verify the correct partner animal. An animal is a room role, not a permanent user identity. Searching/reservation illustrations are hypothetical role fixtures: the backend writes room nicknames on successful mutual Ready, not a global animal assignment at search entry. Historical/custom nickname policy and any future expanded catalog need separate clarification; this prototype invents neither.

### Animal artwork registry and external gallery

| Exact backend identifier | Role | Original SVG master |
| --- | --- | --- |
| `Anonymous Fox` | User1 | `assets/animals/anonymous-fox.svg` |
| `Anonymous Panda` | User2 | `assets/animals/anonymous-panda.svg` |

The inspected backend defines only these two anonymous animals. Both already had approved illustrations, so no additional species was invented or substituted. The two master assets preserve those illustrations, with explicit portable Lavender colors, a common 120 × 120 canvas, matching eye/mouth positions and the existing face-stroke weights. They need no CSS, fonts, emoji, raster images or third-party assets to display independently. The alternate waiting mouth remains available to the prototype's existing expression styles.

`animal-artwork.js` is a prebuilt offline registry generated from the actual SVG master files. Keys are the exact nickname strings above: the backend has no separate AnimalId enum or broader catalog. `EZoneAnimals.render(identifier)` returns the registered SVG; `identifierForRole(role)` resolves the exact backend room role. Unknown identifiers/roles throw rather than silently becoming Panda, and `get` returns undefined for an unknown key. Registry entries are frozen. There is no random animal assignment or alias normalization.

Open **Anonymous animal artwork** in the external browser controls to choose either identifier. The panel previews the drawing individually at 160 px and at 36/55/104 px, offers Friendly/Waiting expressions, identifies the role and links to the portable SVG. It changes no room, matching state or product route. The approved 26-screen scope is unchanged.

For authoring, run from the repository root:

```text
node docs/ui-preview/build-animal-artwork.cjs --check
```

This read-only check compares current backend matching assignments and room-list mapping, scans the active application's C# anonymous-name literals, verifies identifier/asset uniqueness and species-specific shapes, checks shared face proportions and self-contained SVG structure, and compares the generated registry with its master files. A newly discovered or changed identifier fails the check for review; it never fabricates artwork. The check currently reports **2/2 covered, 0 missing**. It verifies the inspected source conventions, not arbitrary production Firestore values or a future catalog with a different representation.

After intentionally editing/reviewing a master SVG or the registry metadata, use `node docs/ui-preview/build-animal-artwork.cjs --build` to regenerate only the prototype bundle, then rerun `--check`. No dependency installation is needed. Opening the prototype itself requires neither Node nor a build step. `animal-gallery.js` owns the external reviewer panel; the main prototype uses the same registry without duplicating the artwork geometry.

## Lavender and the signature experiences

Lavender remains selected: primary `#6546C4`, accent `#9274F4`, lavender `#EDE7FA`, background `#F8F7FC`, teal `#37665F`, white reading surfaces and readable dark text.

Connecting Waves preserves visible search waves, reservation settling, explicit own-side Ready and a converging mutual-match result. There is no fabricated exact countdown, online count, match percentage or premature partner identity. A real Waiting response must retain the same reservation ID. Persistent rooms and immediate rematching remain product constraints; the prototype makes no real requests.

The shared EZone connection symbol is now an original pair of interlocking chat bubbles, one for each participant. Inward-facing tails and a clear overlap suggest a conversation beginning together. A solid primary bubble and a Lavender bubble with a primary outline remain legible as a static symbol; no refresh/swap arrows, diamond, heart or chain icon is used.

Match Success brings the bubbles together over 450 ms, then adds one short Lavender acknowledgment before settling. Both animal cards receive equal Ready checkmarks after mutual confirmation. Waiting still marks only the current user's card. The symbol does not appear before the simulated Matched result.

Unfold the Connection reuses the bubbles after simulated mutual consent, with their convergence delayed by 450 ms to accompany the card unfolding rather than repeat the match-success moment. The animal cards approach for 450 ms, unfold from 450–1050 ms and introduce fictional authorized Robin/Sage identities from 1050–1700 ms. The stable authorized display does not replay the bubble animation. No partner identity content mounts in pending states. Skip and Reduced Motion remain available; Reduced Motion displays the final interlocked icon immediately with no highlight animation. Animation never authorizes a real disclosure. Exact reveal fields and permissions remain pending backend work.

Status copy contains no leading dot or bullet, middle-dot separators or internal test tags. Functional More/message-action icons are semantic controls, not decorative status bullets. All demonstration labels remain outside the phone.

### Continuous connection stroke

The solid-to-dashed inconsistency came from explicit Ready (`stroke-dasharray: 5 8`) and Waiting (`4 8`) overrides. A legacy shared `180` dash pattern and animated reveal dash offset also remained. The original path measures approximately 227.2 SVG units, so a single 180-unit dash was not a full-path reveal and could leave a trailing gap. Success additionally changed thickness from 3 to 4, and other overrides changed the stroke color.

The connection now has one shared Lavender accent (`#9274F4`), 3 px non-scaling stroke, rounded caps/joins, no dash pattern and zero dash offset. It stays below the cards. Match Success gently relaxes the continuous Bezier curve over the existing 700 ms card-settling interval, with fixed endpoints under the cards; the interlocking chat bubbles remain unchanged. Browsers without CSS path interpolation retain the solid original SVG path. Reveal preserves its 1.7-second pacing through opacity only, without dash-based drawing. Reduced Motion keeps a static solid curve.

### State-owned connector presence

The Searching residue came from the scene renderer inserting the connector unconditionally. Its single-card CSS hid the partner but did not hide the connector, leaving a visible curve behind Fox. Matching now derives partner presence directly from its presentation state: Reserved, Ready, Waiting and Matched have a partner; Searching, canceled search and the existing single-card recovery view do not. The unpaired views omit both the partner-card markup and all connector/symbol markup entirely. They do not depend on opacity, animation progress or a CSS visibility rule. Their accessible scene description also describes only the current user's animal.

Reserved introduces the partner and the solid connection. Ready/Waiting keep the subdued continuous line without the mutual symbol; Waiting still marks only the current user as Ready. Matched alone adds the interlocking bubbles and equal Ready marks. Every render recomputes these conditions, including Replay, Back and Reduced Motion changes. Searching waves, decorative motion, animal assignment, layout and product copy are unchanged. The existing paired Reveal scenes remain unchanged.

## Chat, rooms and safety

Revealed Chat keeps a single compact header: Back, avatar/name, Voice, Video and More. Icon targets are 48 px. More retains Details, Report User and Unmatch. The composer is `+`, multiline input, Send. The expandable Media/Location group is in normal layout flow immediately above the composer. Toggle, outside interaction, Escape, focus traversal and reduced motion are supported. Drafts survive contextual sharing views. Transcript anchoring keeps the newest message visible when the input/menu expands without jumping when reading older messages.

Anonymous Chat uses the correct animal and has no revealed-only calls or attachments. Closed history is a specific room transcript with no Send, Edit, Unsend or sharing controls. The room list retains All/Active/Closed filters, independent conversations and no fabricated unread, online or last-message fields. A revealed-name row is a future authorized storyboard; the current real listing API continues returning anonymous animal labels.

Future warning, restriction, restriction-information and appeal examples remain. Restrictions disable sending and message changes while preserving history and appeal access. Chat-only restrictions remain distinct from full account bans. No contextual AI classifier, duration policy or appeal service is implemented.

## Media picker within Screen 20

Media opens only the media view. The baseline uses a system-photo-picker-oriented explanation and does not demand full library access. The correct eventual implementation depends on Android version and workflow; the Android system photo picker should be preferred where supported. A selected-photo/limited-access branch demonstrates restricted availability without treating it as permission to enumerate a whole library.

Variants: not requested, picker available, selected-photo access, denied, photo settings guidance, camera not requested, camera granted, camera denied and camera settings guidance. No system settings page is actually opened.

After access, a compact three-column grid begins with Camera. Six original vector still-life thumbnails are safe placeholders, not real photos. A selected tile has a check and `aria-pressed`; Send Photo is unavailable until selection. Camera access is considered only when the Camera tile is chosen. The camera frame and capture are static vector demonstrations. Sending appends a local photo example to the selected conversation, never uploading anything.

## Location sharing within Screen 20

Location opens its own view, with no media grid or media/location mode strip. The map is original SVG geometry with an accessible simulated-current-location label, no real coordinates, street names, GPS or map service. The external notice explicitly identifies maps/positions as fictional. It is not displayed in unrequested, denied, settings or unavailable states.

Permission/recovery variants: not requested, granted/available, denied, unavailable and settings guidance. Contextual Back returns from duration/confirmation/settings to the prior view; Back to conversation leaves the sharing context without claiming a stop.

Send Current Location appends a one-time snapshot. It does not create continuous tracking. Share Live Location offers the proposed 15 minutes / 1 hour / 8 hours durations, shows the selected value and requires an explicit Start Sharing confirmation. These are prototype proposals, not approved server rules.

Live sharing has active, remaining-time, Stop, stopped, expired and interrupted/recovery states. Sessions are local and room-scoped. The external clock advances in five-minute steps. Stop and expiry update the corresponding visible chat item without closing the room. No background permission is requested. Production must separately define precision, retention, foreground/background behavior, authoritative expiration, interruption semantics and server-acknowledged Stop revocation. A client timer or local stopped label is never proof of actual revocation.

## Own-message Edit and Unsend

Own text messages in both chat modes support a 500 ms long press and a named 48 px message-action button for mouse/keyboard access. Scrolling/moving cancels the long press. Incoming messages have neither action. Closed rooms and sending-restricted rooms have no message-mutation controls.

Edit loads the selected text into the composer, preserves any prior draft, identifies the editing state and offers Save/Cancel. Cancel preserves the original message and draft. Save updates the existing local row once, keeps its timestamp/order and adds Edited. A consumed one-shot failure leaves the original text untouched and supports retry. The local edit session is cleared on success/navigation; production concurrency/idempotency still needs a backend contract.

Unsend requires confirmation explaining the limits. Cancel changes nothing. Confirmation replaces the visible text with This message was unsent, preserving order and timestamp. It never closes a room. A one-shot failure leaves the original message unchanged and offers retry. Raw text/revisions remain in local objects; local report snapshots are copied separately and are not erased by the visible placeholder. This is not a test or implementation of server evidence retention.

Only text Edit/Unsend is demonstrated. Media mutation, live-location-message removal, time limits, revision visibility, moderation/evidence retention and multi-device conflicts remain policy decisions. No new API route or SignalR event name has been invented.

## Read-only backend contract audit

`FirebaseChatMessage.cs` currently stores MessageId, SenderId, Content and CreatedAt. The REST message controller exposes text send/history (including a 2000-character validation rule), and the Firebase hub exposes JoinRoom, SendMessage and LeaveRoom with existing authorization/revalidation. The inspected active contracts provide no Edit/Unsend endpoint/event, revision/tombstone schema, photo attachment/upload model or current/live-location sharing contract. Room reveal fields alone do not implement mutual consent or authorized identity delivery.

Required future work includes server ownership checks, revision/concurrency/idempotency rules, evidence-preserving mutations, authorized storage/delivery, room-scoped sharing sessions, revocable access, authoritative expiration/Stop and per-capability reveal gates. None is implemented here. The existing backend remains unchanged and its single-instance deployment restriction still applies.

## Verification and remaining review

Impeccable polish guidance informed hierarchy, original role-safe artwork, restrained motion, semantic controls, natural copy, responsive grouping, focus and recovery.

The consolidated local headless-Chrome pass completed **486 checks with zero failures, zero JavaScript exceptions and zero external HTTP requests**. It covered all 24 gallery states at exact 360/390/412 px phone widths in the desktop review shell; every media/camera and location scenario at those widths; corresponding compact-browser layouts; natural copy; role-correct Fox/Panda names and SVGs; own-message menu ownership; a real browser-pointer long press and movement cancellation; Edit/Cancel/failure/retry and Unsend/Cancel/failure/retry; duplicate Save behavior; Revealed Chat mutations; report/Closed-history protection; retained messages through reveal; header targets and attachment layout; independent room-scoped live sharing, permission loss, explicit confirmation, Stop, controlled expiry and interrupted recovery; 150%/200% root-text layouts; keyboard-layout composition, reduced motion, replay and storyboard Play/Pause. JavaScript syntax checks passed for both script files. Seven rendered compositions were visually reviewed, including the narrow keyboard layout. The browser was shut down after testing.

The subsequent interlocking-chat-bubble refinement passed **528 browser checks with zero failures, zero JavaScript exceptions and zero external HTTP requests**. This reran the consolidated coverage and added 42 focused checks across 360/390/412 px: no symbol before mutual confirmation, own-only Waiting readiness, equal Match Success checkmarks, convergence, bounded Lavender acknowledgment, settled overlap, unchanged Fox/Panda roles, static Reduced Motion, reveal-specific pacing and no replay on the stable authorized display. Match and Reveal compositions were visually inspected at the requested widths. The test browser shut down after verification.

The later stroke-only correction passed **207 frame/state samples** at 360/390/412 px with normal and Reduced Motion, including Match Success sampled at 60 fps through 700 ms, Reserved/Ready/Waiting states and the shared Reveal curve. Every sample retained a solid Lavender 3 px stroke, zero dash offset, rounded caps, correct stacking and matching endpoints under the cards. No phone/page horizontal overflow, JavaScript exceptions or external HTTP requests were observed. Cropped Ready and Match Success frames at 0/350/700 ms were visually reviewed. The local browser shut down after the check. This focused pass did not rerun the earlier full gallery suite.

The subsequent Searching-state correction passed **348 browser checks with zero failures, JavaScript exceptions or external HTTP requests**. It exercised all five matching states at 360/390/412 px in normal and Reduced Motion, Replay in every state, Back through every prior state, every direct state-to-state transition, cancellation/restart, recovery, delayed replay, Play/Pause and return from an animating Reveal. A forced CSS display/opacity probe could not expose a Searching connector because no corresponding node exists. The checks also confirmed the animated/static searching waves and card, solid pending connectors, mutual-only symbol/readiness, and phone/page bounds. Searching was visually reviewed at each width, alongside Reserved and Success. The test browser shut down after verification. This was a focused matching-state pass rather than a full gallery rerun.

One prototype defect was fixed during review: a global location-view state could otherwise carry an active-sharing presentation into another room. The view state, duration selection and live session now restore per room; switching rooms does not inherit sharing or selected photos. No production behavior was changed. The compact browser constrains wider phone frames to available space; all three exact widths were exercised separately in the wide review shell.

Actual Android photo-picker/permission APIs, TalkBack, native long press, IME/safe areas, device performance, background location behavior, cross-browser checks and production authorization are not established by this browser artifact. Backend feature policies, disclosure fields, duration proposals and localization still require owner approval. Do not proceed to React Native implementation without separate approval.

The animal-asset pass completed **111 browser checks with zero failures, zero JavaScript exceptions and zero external HTTP requests**. It verified both exact identifiers and role mappings, rejection of unknown IDs/roles, unique immutable artwork entries, every gallery size/expression at 360/390/412 px with normal/Reduced Motion, gallery isolation from phone state, Matching and Waiting expressions, room-list and Chat role reversal, pre-reveal anonymity, narrow gallery bounds and both standalone SVG documents without app styles. Both master drawings and both gallery selections were visually reviewed. The source/asset checker independently passed 2/2 coverage, shape/proportion checks and bundle parity. Only prototype files were written; backend and application sources were read-only. The local test browser shut down after verification.

## Eight-animal design collection (owner-approved concept set)

The gallery now contains **eight original SVG masters**. Production matching still assigns only `Anonymous Fox` (User1) and `Anonymous Panda` (User2); the backend does not define a closed animal catalog. The final approved future artwork concepts are **Rabbit, Owl, Cat, Bear, Koala and Deer**. Other earlier proposals are not part of this collection.

| Animal | SVG master | Status / gallery key |
| --- | --- | --- |
| Fox | `assets/animals/anonymous-fox.svg` | Production-assigned / `Anonymous Fox` |
| Panda | `assets/animals/anonymous-panda.svg` | Production-assigned / `Anonymous Panda` |
| Rabbit | `assets/animals/concept-rabbit.svg` | Future concept / `concept:rabbit` |
| Owl | `assets/animals/concept-owl.svg` | Future concept / `concept:owl` |
| Cat | `assets/animals/concept-cat.svg` | Future concept / `concept:cat` |
| Bear | `assets/animals/concept-bear.svg` | Future concept / `concept:bear` |
| Koala | `assets/animals/concept-koala.svg` | Future concept / `concept:koala` |
| Deer | `assets/animals/concept-deer.svg` | Future concept / `concept:deer` |

Fox and Panda master files are unchanged. New characters share the 120 × 120 canvas, baseline shadow, eye placement, rounded four-unit eye strokes and three-unit mouth strokes. Species recognition comes from silhouette, ears, facial discs, muzzle, nose or antlers rather than extra detail. Lavender and pale cream distinguish shapes without introducing a new brand palette.

Open `index.html` locally and expand **Anonymous animal artwork** in the external browser controls. Choose any animal and Friendly/Waiting expression; the selected preview always includes 36, 55 and 104 px samples. Expand **Compare all eight animals** for a side-by-side family view and choose a common comparison size. The expression selector affects both views. These controls are outside the mobile product interface and never modify matching, chat roles or backend assignment rules.

`EZoneArtwork` is the immutable, design-only catalog for all eight assets. `EZoneAnimals` remains the strict two-entry backend identity registry. Concept keys are explicitly namespaced and have no backend role. Unknown identifiers and concept keys passed to the production renderer throw instead of silently selecting another species. Future React Native reuse requires a separately approved implementation; no React Native components or dependencies were added. The portable SVGs are the artwork masters; regenerate the dependency-free inline browser bundle with:

```text
node docs/ui-preview/build-animal-artwork.cjs --build
node docs/ui-preview/build-animal-artwork.cjs --check
```

The checker reads production source without connecting to Firebase, verifies exact Fox/Panda role assignments, eight unique assets, common geometry and both expressions, self-contained SVG content, and generated-bundle parity. Concept selection never implies backend support. Friendly uses `.smile`; Waiting swaps to `.thinking-mouth` within the gallery. Searching and Connected continue to use scene-level motion and status rather than separate drawings.

Collection verification: **111 browser checks passed, zero failed**, including every animal/expression at 360/390/412 px in normal and Reduced Motion, all requested sample sizes, all-eight comparison sizes, production/concept separation, finite rendered SVG paths and page bounds. No JavaScript exceptions or external HTTP requests were observed. Rendered comparison sheets were visually inspected at 36, 55 and 104 px, including Friendly and Waiting examples. Small-size secondary markings naturally simplify, while the distinguishing silhouettes remain visible. The isolated test browser shut down and its listener was released. These are browser artwork checks, not native-device or backend end-to-end tests. Final aesthetic approval remains with the product owner; no approved animal is missing artwork.

## Waiting reservation countdown and progressive status

The Waiting for Partner visual state displays **Holding this match for 00:30** immediately below the headline and before the existing supporting explanation. Its tabular numeric value counts down using a monotonic, local sample deadline. This is explicitly a visual demonstration, not a server-synchronized expiration value. The external demo notice explains that limitation; no technical notice is added inside the phone.

Replay and explicit re-entry into Waiting reset the sample to 30 seconds. Reduced Motion changes preserve the current deadline. Leaving Waiting cancels its interval; the next entry starts a fresh demonstration. At zero, the prototype shows that the connection was not confirmed in time, preserves other chats, and offers a new search. It never authorizes success. Automatic flow playback stops at Waiting; only the external partner-confirmation fixture action can advance to Match Success before sample expiry. No API requests or reservation identifiers are created or changed.

The partner status progressively reveals one, two and three dots at 500 ms intervals using a 1.5-second CSS cycle. A fixed-width wrapper prevents text movement. Reduced Motion shows static Waiting... while the numeric time continues without decorative transitions. Decorative dots are hidden from accessibility semantics; the stable label is Waiting for partner confirmation. The timer has aria-live off, and its quarter-second refresh changes only the numeric text, avoiding full-screen rerenders or per-tick announcements. Expiration is announced once through the existing external live region.

Verification: **32 focused browser checks passed, 0 failed** across 360/390/412 px phone frames. Checks covered placement, time progression, Replay, controlled monotonic-clock advancement past expiration, prevention of expired partner completion, explicit success, cancellation cleanup, ellipsis keyframes/loop/wrapper stability, Reduced Motion without resetting the timer, accessibility attributes, phone bounds, and the external notice. Rendered Waiting screenshots were visually reviewed at all three sizes. No runtime exceptions or external HTTP requests were observed. The test browser was closed after testing. Clock advancement tested the boundary without waiting 30 real seconds; no production constant or source clock was altered by the test. Native TalkBack and device testing remain future work. The real application still needs an approved authoritative backend deadline/status contract; this sample must not be reused as production matching logic.
