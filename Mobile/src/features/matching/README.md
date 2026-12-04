# Phase 2B.2 — unmounted Home and Matching presentation

Five new screens accept callbacks and presentation props, not navigation/session
objects. No API, Firebase, transaction, storage or navigation-container code was
introduced. LanguageProvider and SafeAreaProvider must be supplied by the future
root. Existing entry point, navigation contracts and earlier shells are unchanged.

- Home: optional onRandomMatch/onConversations; Smart Match remains disabled.
- RandomMatching: onCancel, youArtwork, reducedMotion. Only one participant;
  concentric native Animated waves and progressive status. No connector or pair.
- SmartMatching: optional onBack. Local purpose/interests survive language changes;
  no AI action and no Random fallback.
- ReadyConfirmation: state reserved/ready/submitting/waiting/uncertain/expired,
  reservationId, optional remainingSeconds and onReady/onCancel/onRetry/onRestart.
  Callbacks receive the unchanged reservation ID where applicable. Ready requires
  an explicit press. Submitting is not presented as an acknowledged Ready result.
  Invalid states fall back to uncertainty. Missing IDs disable reservation actions.
- MatchSuccess: status must be exactly Matched with a nonempty roomId. Only then
  does paired success appear and onContinue(roomId) become available. Animation
  completion never invokes continuation or changes matching state.

remainingSeconds is a caller-owned authoritative display value in the 0–30 range.
No deadline is inferred, countdown advanced or expiry decided locally. Without a
value, truthful server-window waiting copy appears. Zero is display only: it never
changes the supplied state. The present API does not supply the authoritative
expiry timestamp, so normal integration must omit this prop until that contract
exists. Do not feed it elapsed navigation time. Caller-facing props are not proof
of backend authorization: real adapters must validate their source later.

MatchingLayout avoids the general shell's paired brand mark during Searching and
places the optional time directly below the headline. MatchingScene uses restrained
native geometry for waves, a subdued pending curve and overlapping chat bubbles.
The curve exists only for a pair; completed bubbles exist only for connected
success. Cards approach over 650ms, waves loop over 2400ms. Both Animated objects
stop on cleanup. No business callback is attached to an animation.
AnimatedStatus reveals one/two/three fixed-space dots at 500ms steps and clears its
interval on reduced motion/unmount. A stable accessible label hides changing dots
from semantics. useReducedMotion defaults static until the system preference is
known, subscribes to changes and removes its listener; explicit overrides are for
isolated visual review.

## Artwork blocker

The owner target is 13 animals: Fox, Panda, Bunny, Cat, Hamster, Bear, Penguin,
Shiba, Owl, Raccoon, Koala, Red Panda and Capybara. Actual browser assets inspected
in this workspace are Fox/Panda plus concept Rabbit/Owl/Cat/Bear/Koala/Deer.
That historical eight-file set does not establish completion of the 13-target set.
Production assignment remains Fox/Panda only. No assignment rules were changed.

react-native-svg is not installed, and browser SVG cannot render as native DOM.
The scene therefore accepts trusted artwork nodes from a future approved renderer;
without artwork it shows translated role/anonymous labels, not invented animal
substitutes or emoji. Animal illustrations are NOT yet rendered in these shells.
Approve native SVG support or approved image exports before full visual acceptance.
No assets were converted, copied, changed or deleted during this phase. Matching
and pairing motion currently move the label cards rather than animal drawings.

## Checks and limits

22 new matching tests plus 38 existing primitive/first-batch shell tests and 25
localization tests: 85 selected tests passed, 0 failed, 0 skipped. Translation
catalog parity is tested. The change adds 40 home/matching keys per language.
Scoped ESLint passes without warnings; all nine runtime modules compile through
existing React Native Babel. Tests cover caller-confirmed success gating, original
reservation forwarding, all six Ready states, zero countdown neutrality, bilingual
copy, Smart preference preservation, Searching isolation, interval progression/
cleanup, static reduced motion and stopping wave animation on unmount.

Tests use native host/Animated stand-ins: they do not prove real frame pacing,
TalkBack speech, 360/390/412dp geometry, 200% fonts, curved-line rendering or the
visual quality of the new native symbol. No screens were mounted or Android device
tests run. Existing preview-gate tests assume a disabled flag; the owner-enabled
entry point was not changed or that unrelated assertion claimed passing. Real
backend authorization, cancel/Ready races, persistence and session restoration
were not exercised here. No package, backend or earlier screen source was modified.

Next proposed batch: room list, anonymous chat, room details, Closed history,
Unmatch and Report presentation, split for review if needed. Do not activate these
screens or integrate backend services without owner approval.

