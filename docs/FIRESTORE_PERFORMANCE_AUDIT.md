# Firestore Performance Audit — Call Signaling

**Updated:** 2026-12-07
**Scope:** SignalR `StartCall`, `ResumeCall`, `UpdateCall`, authorization reads, and offline FirestoreReadGuard accounting. No Firebase Cloud project, emulator, or user data was accessed in this pass.

## Findings

### Why a log line showed one read

`FirestoreReadGuard` records each Firestore RPC separately. Its `estimated` value is the number of returned document records for that RPC (with a minimum of one for a successful empty read). A single log line showing one estimated read describes one RPC, not an aggregate `UpdateCall` operation. A transaction can return multiple document records; its read total is represented by the responses counted by the interceptor. Earlier logs also lacked the new call-action operation label, so historical lines cannot be reliably grouped into one hub invocation. Current logs label Firestore RPCs with `SignalR UpdateCall <action> authorization`; concurrent calls can still interleave.

Firebase Auth Admin lookups do not count as Firestore document reads. Firestore profile reads used by `FirebaseChatConnections.AuthorizeAsync` do.

### Call read path and source-derived estimate

For a successful call operation while both sessions have a Firebase revocation cutoff (`ValidAfter`):

| Operation | Read components | Estimated document reads before | After |
|---|---|---:|---:|
| `StartCall` with an already-connected recipient | caller profile (1), room availability/membership (1), Reveal authorization (initial room + transaction: room, 2 profiles, 2 moderation states = 6), recipient profile (1) | 9 | 8 |
| `ResumeCall` | both account profile checks (2), Reveal authorization (initial room + transaction = 6) | 8 | 7 |
| `UpdateCall` (`heartbeat`, offer/answer, ICE, accept/reject, connected) | both account profile checks (2), Reveal authorization (initial room + transaction = 6) | 8 | 7 |
| `UpdateCall` (`end`) | ends the server-owned call without reauthorization reads | 0 | 0 |

The Reveal transaction validates the active room, both current profiles, both moderation states, mutual consent, and the participant binding. Transaction retries can add reads. Auth lookups and non-read Firestore RPCs are excluded from these counts.

The client sends call heartbeats every 8 seconds from both participants. At the normal cadence, the source-derived estimate for heartbeat authorization alone is **120 reads/minute per active call before** and **105 after** the change (15 heartbeat operations/minute × 8 or 7). ICE candidates and other signaling actions add their own checks. This rate is an estimate, not an observed Cloud measurement.

## Implemented optimization

`FirebaseCallSignaling` already holds the server-authorized participant pair in its in-memory call record. The call path now passes that pair to `FirebaseIdentityRevealService`; the service obtains both Firebase account statuses, then validates the pair against the room read inside the authoritative Firestore transaction. It no longer performs a separate preflight room read before that transaction. An unexpected, changed, missing, or duplicate room member still fails closed. Non-call Reveal reads and actions retain their existing preflight behavior.

This removes exactly one room-document read per successful `StartCall` Reveal check, `ResumeCall`, and authorized `UpdateCall` action. It does not cache authorization or skip account, profile, restriction, room, or consent checks.

Call signaling Firestore operations are now attributed to the operation label for Start, Resume, or the specific UpdateCall action. No call ID, UID, room ID, token, SDP, ICE payload, or message content is logged.

## Offline measurements and tests

The mocked FirestoreReadGuard regression test dispatched synthetic document responses through the actual interceptor and summed its operation logs:

- Baseline read shape: 8 returned documents → **8 guard-estimated reads**.
- Optimized expected-peer read shape: 7 returned documents → **7 guard-estimated reads**.
- Measured reduction in that mock: **1 read per authorized UpdateCall operation (12.5%)**.

This is a guard-accounting measurement using a mock transport and the source-derived read shape. It is **not** an end-to-end SignalR/Firestore measurement and is **not** a Firebase Cloud before/after result.

Unit coverage verifies that the optimized transaction accepts the same two call participants in either room-field ordering and rejects a replaced or duplicate participant. Integration regressions were added for active-call room membership changes, profile bans, Firebase token revocation, both participants disconnecting/reconnecting, and expired sessions. The integration test project compiles, but those tests were not executed because they require local Firebase Auth/Firestore emulators; this task did not start services.

## Security decision on heartbeat and ephemeral signaling

Repeated heartbeat authorization cannot be safely removed with the current architecture. Firestore and Firebase Auth changes do not provide an existing server-side invalidation stream to this in-memory call coordinator. A local cache or heartbeat-only liveness check could keep a call alive after token revocation, ban/restriction, room closure or membership change. Therefore every `UpdateCall` continues to revalidate both participants and Reveal/room authorization. State remains fail-closed if Firebase or Firestore is unavailable. WebRTC SDP and ICE payloads remain ephemeral SignalR data; they are not written to Firestore.

The current supported enforcement mechanism has a measurable read cost. A broader reduction would require an explicitly bounded authorization lease plus a reliable server-side invalidation design and acceptance criteria for revocation latency. Neither was introduced here.

## Verification status and limitations

- Backend unit tests: **169 passed, 0 failed**.
- Backend integration test project: **build passed**; emulator-backed call tests **not run**.
- Firebase Cloud reads and actual AVD call signaling: **not measured**.
- The read estimates above are per successful document response; failed requests, transaction retries, and any additional application reads are not included.

## Read consumption: operation summaries, sharing events, and cleanup cadence

**Updated:** 2026-12-07. This section was validated with mocked Firestore transport and Mobile fake HTTP/SignalR ports only. No Firebase Cloud or emulator data was queried.

The demo entrypoints were inspected and left unchanged: `npm run demo` passes the AI model and FFmpeg/FFprobe directories (and enables Calling only with two AVDs); `npm run demo:auth` intentionally omits them, so `Sharing:Enabled`, AI inference, and Calling remain off in that auth-only profile. The photo/GPS button visibility difference follows the room capability DTO; it is not caused by this optimization.

### Operation-level statistics

The Firestore interceptor retains the existing local minute/window counters and durable checkpoint behavior. On minute-window rollover it now emits a bounded summary for each operation/RPC pair: RPC count, guard-estimated reads, returned documents, error count/status codes, average latency, and maximum latency. Existing per-RPC logs remain available. Operation labels are restricted to code-owned route templates/hub operation labels; request paths, document paths, UIDs, room/message IDs, tokens, chat text, and raw error bodies are not included. The aggregate map is capped at 128 labels and excess labels are grouped as `other`.

The summary is emitted when the next Firestore RPC observes a minute rollover; a completely idle process does not create a timer or extra Firestore work solely to flush metrics. Successful empty queries continue to use the existing minimum-one estimated-read rule. These are guard estimates, not Firebase billing export measurements, and do not include index-entry charges.

### SharingChanged and Live Location

Previously, each accepted `SharingChanged` signal caused the mobile connection manager to reconcile a full recent message page and then read the changed message again. The client now treats the SignalR payload strictly as an invalidation hint and fetches only that message through the existing authenticated API. The store can append that server-returned row only when its transcript page is already loaded; a notification cannot create room authorization or supply message contents. Repeated message/version events are deduplicated, concurrent reads are coalesced, a newer version gets at most one bounded re-read, and disconnect/logout fences remain in effect.

When SignalR is healthy, the existing message-version event drives the focused location metadata read; the 10-second and 5-second REST polling loops are retained only as bounded fallbacks while the room transport is disconnected or interrupted. The sender's 10-second GPS update cadence is unchanged. Each REST read still performs the existing server-side account, room-membership, Active-room, and Reveal checks; mutation paths retain their existing restriction checks. The sharing event itself is never used as a coordinate or authorization response.

Source-derived savings per event:

- Old path: separate room GET (at least one document), message-page reconciliation (room + query, up to 21 returned documents at the default page size 20; an empty query is estimated as one), and single-message GET (room + message).
- New path: single-message GET (room + message).
- Estimated saving: **3–23 guard-estimated reads per `SharingChanged` event**, assuming those source read shapes and no transaction retries. The bounded Mobile regression measured a reduction from three client GETs to one targeted GET and verified no message-page request occurs on the event path. It did not measure Firestore emulator or Cloud bills.
- For one sender updating Live Location every 10 seconds, the upper-bound source estimate is six events/minute, or **18–138 estimated reads/minute saved per receiving client** from avoiding the page reconciliation. Actual savings depend on returned page size, event delivery, and overlapping requests. Sender writes, authorization checks, and the required protected location read remain in place.

The preview's 5-second and room-card 10-second polling remain active only when SignalR is unavailable. While connected, message version updates trigger the targeted protected read. Reconnect still performs the existing bounded history reconciliation because SignalR does not guarantee replay of missed messages.

### Cleanup scheduling and access expiry

`SharingCleanupWorker` now starts at one minute. After each successful no-work cycle it increases the delay by one minute up to five minutes; actual cleanup work or an error returns it to one minute. The schedule is tested independently. It does not alter FirestoreReadGuard caps, persisted budget, cleanup eligibility, or evidence holds.

The worker performs three empty cleanup queries per cycle while Sharing is enabled. At one-minute cadence that is at least three estimated reads/minute (4,320/day if continuously enabled and empty). At steady five-minute cadence it is at least 0.6/minute (864/day), a source-derived saving of about **3,456 estimated reads/day** after the idle backoff settles. The gradual first-day ramp makes the exact first-day total slightly lower; no observed before/after workload measurement is claimed. If cleanup finds work, cadence returns to one minute until successive scans are empty.

Physical deletion is separate from access expiry. The Live Location read API computes `active` from the stored share deadline and lease and returns null coordinates as soon as either expires; the background worker later scrubs stored coordinates and deletes the expired pointer. Pending upload artifacts remain private and cannot be downloaded unless their server record is Complete; the worker's later physical deletion does not make an expired upload valid. Cleanup can therefore lag by at most five minutes in an idle steady-state demo without extending server authorization. The repository still does not establish an institution-approved maximum physical-retention period; production retention/deletion policy and any stricter institutional SLA require separate approval.

### Call read cost remains unchanged

No call authorization or heartbeat was cached, removed, or slowed. The source-derived **105 estimated reads/minute per active call** remains an estimate for heartbeat authorization only. A lease/invalidation architecture could reduce repeated reads, but only after defining acceptable ban/restriction/revocation latency and providing reliable invalidation for room changes and account restrictions. This implementation intentionally leaves that design unchanged.

### Verification for this update

- Backend FirestoreReadGuard + cleanup cadence unit tests: **12 passed, 0 failed**.
- Mobile sharing, SignalR/chat lifecycle, and sharing UI tests: **125 passed, 0 failed**.
- Backend integration-test project compilation: **passed**.
- Focused Mobile ESLint and Babel compilation: **passed**.
- Firebase Auth/Firestore emulator-backed sharing integration tests: **not run**; local emulator ports 9099 and 8085 were not listening. The existing test cases cover expired leases/deadlines, closed rooms, banned/disabled accounts, and outsider membership, but their execution still requires the guarded local Auth/Firestore emulators and approved media tools.
- Firebase Cloud reads, actual Android screens, four-emulator demo consumption, and Cloud billing before/after: **not tested**.
