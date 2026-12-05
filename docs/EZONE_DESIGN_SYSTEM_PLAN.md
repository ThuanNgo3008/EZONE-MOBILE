# EZone 2.0 UI/UX design system plan

## Purpose and authority

Proposed visual system for the 26 Android product screens in [PRODUCT.md](../PRODUCT.md) and the approved [navigation plan](FRONTEND_NAVIGATION_PLAN.md). The product is a verified EIU student connection app with persistent anonymous conversations and multiple independent rooms. The system prioritizes readable chat, clear consent and recoverable interactions.

This is a planning deliverable for review. Tokens and component specifications below are proposals for the next implementation phase. The six owner-provided ChatAIya images are visual references. Their embedded promotional statements are reference content, not EZone requirements or evidence of implemented functionality. No application or design-token code is changed here.

## 1. Reference analysis and original direction

The references are promotional compositions with a phone UI, large outer typography, violet backgrounds and floating magnified elements. EZone's actual app should use the task-oriented phone UI principles. The outer marketing framing is unsuitable for everyday screen density.

| Reference | Observed qualities | EZone adaptation and boundary |
| --- | --- | --- |
| 1 — discovery list | Violet/lavender atmosphere, generous white space, compact avatar rows and rounded actions | Use calm surfaces and clear entry actions on Home. EZone requires verified EIU email. Omit the reference's nickname-only signup claim, public people browser, fabricated online counts and personal demographic badges. |
| 2 — conversation | Strong own/other bubble separation, readable content, small metadata and restrained header | Use role-based bubble ownership and a stable composer. Read receipts, reactions, voice notes and games are absent from the current contract and get no working controls. Calls and media require future mutual reveal authorization. |
| 3 — filter sheet | Grouped controls, rounded sheet, handle and selected chips | Apply the pattern to approved room filters and future Smart preferences. Age, gender, country and language filters are not established EZone requirements. No invented result counts. |
| 4 — chat inbox | Repeated row alignment, subtle separators, selected filters and concise metadata | Use All / Active / Closed room filters with anonymous label, status and activity time. Backend supplies neither last-message previews nor unread/muted/push state. Omit those decorations from live data views. |
| 5 — safety actions | Contextual sheet and recognizable destructive action styling | Make Report and Unmatch easy to locate with explicit effects and confirmation where appropriate. A distinct Block action, age-18 restriction and 24-hour review guarantee are unconfirmed and must not appear as EZone promises. |
| 6 — call | Quiet dark canvas, prominent participant area and large call controls | Reserve a purpose-built dark call surface for Screen 19 after authorized reveal. Use approved identity fields only. Do not imply an active call, elapsed duration or participant presence without backend state. |

**Proposed identity.** Soft neutral-lavender canvas, white reading surfaces, deeper violet actions and restrained muted teal supporting tones. A small original motif of two offset rounded speech shapes can support onboarding and matching; develop EZone-owned artwork later. Keep it decorative, without implying encryption, verification or AI success. Most screens use simple alignment and spacing rather than ornamental cards. Warmth comes from clear language, comfortable controls and purposeful motion.

**Why this fits.** Violet connects to the owner's visual direction. Deeper action colors maintain legibility on small Android screens. Neutral bubbles keep long conversations easy to scan. Teal can distinguish an authorized revealed-state label without turning reveal into a reward ranking. The old pink, heavy black outline and monospace theme is incumbent evidence and will need a later approved token migration.

## 2. Design principles

1. **Privacy is visible.** Anonymous rooms use role-safe labels and neutral artwork. Details, notifications, accessibility labels and sheets follow the same disclosure rules as the main screen.
2. **Status describes verified state.** Differentiate searching, reserved, waiting for partner, connected, reconnecting, Closed, restricted and account-ineligible. Connection loss does not close a room.
3. **One clear next action.** Give each task one primary action, preserve entered content on recoverable errors, and place destructive actions away from frequent taps.
4. **Consistency supports learning.** Shared tokens and component states apply to all 26 screens. Explain each module's purpose, data flow and errors during owner-guided integration.
5. **Planned capabilities stay explicit.** All 26 screens belong to the design scope. Backend-pending screens show accurate explanatory states and cannot unlock features from local UI state.

## 3. Semantic colors

Use role tokens in the future JavaScript theme. Hex values are initial candidates for device review. Light mode is the primary review baseline. Define and test a deliberate dark scheme before enabling system-driven switching. Wallpaper-derived dynamic colors are deferred so semantic meaning and brand contrast remain predictable.

| Token | Light value | Use |
| --- | --- | --- |
| `primary` / `onPrimary` | `#6546C4` / `#FFFFFF` | Main actions, own-message bubbles and selected emphasis |
| `primaryPressed` | `#50349F` | Pressed filled action |
| `primaryContainer` / `onPrimaryContainer` | `#EDE7FA` / `#32215F` | Selected tab/filter and mild branded emphasis |
| `secondary` / `onSecondary` | `#37665F` / `#FFFFFF` | Supporting emphasis, used sparingly |
| `secondaryContainer` / `onSecondaryContainer` | `#E3F1EC` / `#214B43` | Authorized reveal-state label, future consent success |
| `background` | `#F8F7FC` | Main screen canvas |
| `surface` / `surfaceRaised` | `#FFFFFF` / `#F2EEF8` | Content, tonal elevated panels and incoming bubbles |
| `textPrimary` / `textSecondary` | `#24202F` / `#666176` | Body/headings and supporting metadata |
| `outline` / `divider` | `#81798F` / `#E4DFEB` | Control boundaries / decorative separators |
| `success` / `successContainer` | `#226347` / `#E9F5ED` | Confirmed completion and eligible state |
| `warning` / `warningContainer` | `#795000` / `#FFF3D6` | Warning and temporary restriction information |
| `error` / `errorContainer` | `#A92F3A` / `#FDECEE` | Validation, destructive actions and failures |
| `info` / `infoContainer` | `#285B8F` / `#EAF2FC` | Neutral explanatory feedback |
| `disabledForeground` / `disabledContainer` | `#666176` / `#EBE8F0` | Inactive controls with readable labels |
| `scrim` | `rgba(24,18,36,0.40)` | Modal background dimming |
| `focusRing` | `#6546C4` | Hardware-keyboard focus indication |

Semantic foregrounds pair with their respective containers. Filled destructive actions use white on `error`. A subtle divider does not communicate a required input boundary; use `outline` for that job. Avoid reducing an entire disabled control's opacity when it makes explanatory text unreadable. Pending is an informational state with an explicit label; use warning only when attention is needed.

Calculated sRGB contrast for selected opaque pairs is 6.51:1 for white/primary, 6.51:1 for white/secondary, 5.57:1 for textSecondary/background, 6.37:1 for success/container, 6.43:1 for warning/container, 5.84:1 for error/container and 6.24:1 for info/container. Outline/white is 4.15:1, suitable for control boundaries, not small text. These calculations validate proposed token pairs, not rendered screens, gradients, overlays or accessibility compliance as a whole.

| Dark token group | Proposed values |
| --- | --- |
| background / surface / raised | `#15121B` / `#211C2A` / `#2B2435` |
| textPrimary / textSecondary | `#F2EDF8` / `#C5BDCF` |
| primary / onPrimary | `#CDBDFF` / `#21183A` |
| primaryContainer / onPrimaryContainer | `#3A2A60` / `#EDE5FF` |
| secondary / onSecondary | `#A9D9CA` / `#173D33` |
| secondaryContainer / onSecondaryContainer | `#233E35` / `#C8F0E2` |
| outline / divider | `#A298AE` / `#443B50` |
| success / container | `#A9D9BA` / `#1E3829` |
| warning / container | `#F0CF88` / `#3C2E15` |
| error / container | `#F6B7BE` / `#48252C` |
| info / container | `#B2D0F3` / `#21354D` |
| disabledForeground / container | `#ABA3B6` / `#332C3D` |
| focusRing / scrim | `#CDBDFF` / `rgba(0,0,0,0.60)` |

Dark filled destructive controls can use the error container and its light semantic foreground until a separately tested on-error pair is defined. Avoid reusing light-theme white text blindly on light dark-theme accents. Future implementations must verify every actual pairing.

## 4. Typography

Use one readable family across controls and conversation content. **Roboto/system sans is the initial recommendation** because it follows Android conventions and avoids a font installation prerequisite. **Nunito** offers a warmer rounded alternative; **Source Sans 3** offers a more restrained custom family. Evaluate either only after asset/license, Vietnamese diacritic coverage, weights and Android rendering are checked. Choose one family at implementation review. Monospace is reserved for technical content, not the normal chat UI.

| Role | Size / line height | Weight | Application |
| --- | --- | --- | --- |
| display | 32 / 40 | 700 | Welcome headline, used sparingly |
| headline | 28 / 36 | 700 | Match Success and major onboarding title |
| titleLarge | 24 / 32 | 700 | Main destination title |
| titleMedium | 20 / 28 | 600 | App bar / dialog title |
| titleSmall | 16 / 24 | 600 | Room label / section title |
| bodyLarge | 16 / 24 | 400 | Messages, form values and readable prose |
| bodyMedium | 14 / 20 | 400 | Supporting descriptions |
| labelLarge | 14 / 20 | 600 | Buttons, inputs and filter labels |
| labelSmall | 12 / 16 | 500 | Time/status metadata |

Values describe Android logical text sizing. In React Native, use numeric fontSize/lineHeight with font scaling enabled and verify the resulting native scaling. Use explicit installed font-weight assets if a custom family is chosen. Avoid body text below 14 and metadata below 12. Allow multiline Vietnamese labels, avoid fixed text-container heights, and avoid tight letter spacing that clips accents. Case and localization remain product decisions; sentence case is the proposed default for actions and headings.

## 5. Spacing, shape and elevation

- Base spacing unit 4 logical pixels. Tokens are `space1=4`, `space2=8`, `space3=12`, `space4=16`, `space5=20`, `space6=24`, `space8=32`, `space10=40`, `space12=48`.
- Compact phone gutters 16, comfortable gutters 24 when width allows. Section spacing 24–32, related-field spacing 16, label/helper separation 4–8. Interactive targets have at least 8 spacing where practical.
- Review at 360 and 412 logical-pixel phone widths, small-height landscape and 320-width stress conditions. Use flex layouts and text wrapping. Keep reading/form content centered with a proposed maximum width of 600 on larger windows. Phone is the current delivery target; expanded layouts need their own review.
- Radii are 8 for small indicators, 12 for inputs/buttons, 16 for bubble groups and quiet cards, 24 for major dialogs/sheets. Use pill shapes for status/filter chips. Do not round every container into a card.
- Elevation tokens are 0 for rows/content, 1 for a subtly raised card, 3 for a floating control, 6 for dialogs/sheets. Prefer surface tones and a light outline before shadows. Shadows use a low-opacity neutral tint and a short soft offset. Test Android elevation and dark-theme tonal contrast rather than assuming iOS shadow props produce the same result.
- Replace the incumbent thick black borders and hard offset shadows in a future approved UI change. No shadow or elevation should resemble a privacy or verification status.

## 6. Component specifications

| Component | Proposed structure and behavior | Rationale |
| --- | --- | --- |
| Buttons | Filled primary, tonal secondary, outlined and text variants; filled error for a confirmed destructive action. Minimum height 48, preferred 52, horizontal inset 20. Busy state preserves width and label context, announces progress and prevents duplicate submission. | Familiar Android controls with clear action hierarchy. |
| Icon buttons | Consistent original/licensed 24-unit outline icons inside 48×48 targets; text label for destructive or unfamiliar actions. Selected/disabled/busy semantics are explicit. | Small visual icons stay easy to activate and understand. |
| Inputs | Persistent label, 56 minimum comfortable field height, 12 radius, outline, 16 body text and helper/error below. Focus uses a 2-unit primary border, error uses icon plus text. Password toggle has a descriptive accessible label. | Labels survive typing and validation stays local. |
| Filter chips | All / Active / Closed with selected container and visible label; 48 touch height even if the visual pill is smaller. Selection is conveyed through accessibility state. | Matches approved room-list semantics. |
| Cards and rows | Home may use two clear Random/Smart entry cards. Room list uses simple rows with avatar, anonymous label, status and activity time; separators are quiet. No preview, unread badge or online dot without data. | Avoids excessive nesting and unsupported social signals. |
| Avatars | Neutral abstract speech-shape or non-identifying animal artwork for anonymous roles. Sizes 32 compact, 40 chat header, 48 list, 72 profile/consent. All shared designs have one consistent silhouette treatment. | Protects identity while giving rooms a recognizable anchor. |
| App bar | Proposed 56 minimum content height plus system inset; Back, concise screen title and at most two frequent actions. Large-text wrapping can increase height. Secondary actions move to a labeled menu/sheet. | Keeps attention on the current task. |
| Bottom navigation | Exactly Home, Chats, Profile with persistent labels and selected tonal indicator. Proposed 80 content height plus safe bottom inset, reviewed for font scale. Detail/task screens follow the plan's hidden tab bar. | Maintains the approved three-destination architecture. |
| Dialog | Scrim, 24 radius, title, short consequence and explicit action labels. Unmatch identifies the selected room and states that history remains. Cancel stays available before submission; pending failure remains recoverable. | Destructive actions need a clear decision. |
| Bottom sheet | 24 top corners, optional handle, explicit close, semantic title, scrollable body and safe inset. Use a Modal/overlay presentation with focus containment and Back support in the later implementation. Forms can expand when the keyboard opens. | Provides contextual details and appeals without extra product screens. |
| Feedback banner/snackbar | Inline banner for persistent errors/restrictions; snackbar for brief confirmation or an optional recovery action. Important information has no short automatic dismissal. | Persistent problems remain discoverable. |
| Composer | Multiline 16 body input, 48 send target, draft preserved on recoverable failure. Closed history replaces composer with a readable status notice. Restriction state offers details/appeal instead of send. | Distinguishes transport, permission and lifecycle states. |

Anonymous avatar art must never derive from partner initials, real photo, email, major, cohort or personal social data. Room-list labels use the backend's anonymous summary. Current `myRole` versus `senderRole` determines bubble ownership. A profile image picker dependency does not authorize chat media. Icon and illustration assets remain a future selection; this document copies no reference assets.

## 7. Anonymous and revealed conversations

Use consistent bubble geometry in both modes. Own messages use primary/onPrimary; partner messages use surfaceRaised/textPrimary. Give bubbles 12–16 padding, a proposed maximum width of 82% or 320 logical pixels, and natural multiline height. Tighten consecutive-message spacing to 4 and separate groups by 12. Timestamps use readable secondary text; avoid unsupplied delivery/read ticks.

| State | Header and content treatment | Capability boundary |
| --- | --- | --- |
| Anonymous Active | Abstract avatar, anonymous partner label, explicit Anonymous text with neutral privacy icon. Current room status remains distinct from connection status. | Persistent text chat only through current contracts. Do not expose contact details, personal photos or reveal-only actions. |
| Reveal pending — future | Existing anonymous header plus an informational consent panel. State whose consent is pending using safe roles. | Preserve anonymity. Score, local acknowledgment and elapsed time cannot unlock identity. |
| Revealed Active — future | Shared header layout with an explicit Revealed label and muted teal container. Show only server-authorized identity fields. | Enable call/media/location entry only after approved mutual reveal and feature authorization. Treat reveal as permanent in confirmation copy. |
| Closed | Status text Closed / Read-only history. Preserve messages and accessible navigation. | Screen 14 requires roomId and current membership/Closed checks. No composer or live send. |
| Unknown permission / reconnecting | Neutral loading/recovery notice without changing room identity. | Withhold privileged fields and actions until authorization is established. A network failure does not Unmatch. |

The current backend has reveal fields but no mutual reveal authorization workflow. Revealed states are design specifications for future implementation. Avoid showing real student photos or names in pending prototypes unless clearly isolated fixture data. Existing anonymous rooms survive navigation, disconnection and immediate rematching.

## 8. Motion and interaction feedback

| Interaction | Proposed timing and motion | Reduced-motion alternative |
| --- | --- | --- |
| Press and selection | 100–150 ms state-layer fade; restrained Android ripple within component bounds | Immediate state change |
| Route transition | Native-stack default or 200–250 ms coordinated transition | System-respecting fade or cut |
| Search pending | Two original speech shapes drift a few pixels with opacity variation over 1600–2000 ms; explicit Searching text and Cancel stay stable | Static shapes and progress text |
| Reservation found | Brief 180–240 ms emphasis as Ready state appears | Instant state change and accessible announcement |
| Ready submitted | Primary button becomes Waiting for partner, one in-flight request, same reservation retained | Static pending label |
| Match confirmed | One 250–400 ms paired-shape alignment and success text after server Matched | Static success with immediate Continue action |
| Sheet/dialog | 200–250 ms standard entrance/dismissal | Short fade/cut |
| Message arrival | Optional 100–150 ms opacity change when near the bottom | Immediate append, preserve scroll position |

Use built-in Animated transform/opacity and native navigation transitions first. Avoid a new animation dependency solely for these effects. Stop loops on blur/unmount/background. Keep Cancel and Back responsive during animation. A pending search animation does not imply measured progress, an online partner count or successful AI ranking. Do not flash, repeatedly shake a field or autoplay sound. Haptic feedback would require later platform implementation and preference review.

Ready is governed by the server's 30-second deadline. The present response lacks an authoritative deadline value, so the UI must not display a fabricated exact remaining countdown based on navigation time. No five-minute chat timer or two-minute continuation timer appears anywhere. Match Success must not impose a delay that prevents opening a confirmed room.

## 9. Feedback and safety states

| State | Visual/message pattern | Required action behavior |
| --- | --- | --- |
| Initial loading | Static or reduced-motion skeleton matching the destination; accessible loading label | Keep Back available; avoid exposing stale private content during account change |
| Refresh/pagination | Keep existing content and show local progress at the list edge | Deduplicate requests; preserve scroll and backend cursor |
| Empty rooms | Small original illustration, clear explanation and Find a match action | Only final empty after the current filter's paginated search is exhausted |
| Empty transcript | Simple text inviting a first text message in Active chat; neutral no-history copy in Closed chat | Never show a send invitation in Closed history |
| Validation error | Error icon, local helper text, field focus and preserved input | Explain correction without relying on color |
| Offline / 503 | Neutral recovery banner and Retry; distinguish credentials from availability | Preserve drafts and recoverable credentials, prevent unsafe repeated mutation |
| Unauthorized / membership lost | Clear permission message with return to Chats | Clear protected room content and end its subscription; preserve other authorized rooms |
| Disabled action | Explicit reason next to the control, readable disabled styling | No hidden action under an apparently disabled control |
| Pending backend feature | Informational description such as “Smart matching is being prepared” with current capability context | No fake success, AI score, online count or Random fallback |
| Future first confirmed violation | Warning panel/dialog describing the applicable rule, acknowledgment and details | Acknowledge without inventing a ban or silently closing the room |
| Future temporary chat restriction | Persistent warning notice, disabled composer, accessible details and appeal form/status in a sheet | Restriction follows server policy; otherwise eligible user stays in app and retains applicable information/history |
| Future full account ban | Account-ineligible Login state with applicable information and appeal controls | Authenticated routes unmount. Future appeal authorization must be defined by backend contract |
| Appeal pending — future | Neutral progress/status text in the same surface | Submission does not lift restriction; server decision revalidates capabilities |

AI safety and appeals are mandatory planned goals. Current moderation is keyword/regex based. Do not promise contextual AI protection, automatic restriction progression or a review response time. State restrictions calmly and specifically; avoid public shaming. Preserve the distinction between report submission, confirmed enforcement and an unreviewed prediction. Permanent bans cannot be based solely on an unreviewed AI prediction.

## 10. Android and accessibility requirements

- Target 48×48 logical-pixel minimum interactive areas, including icon controls, chips, password toggles and sheet close buttons. Small visible icons can use hitSlop only where adjacent targets remain unambiguous.
- Target at least 4.5:1 contrast for normal text and 3:1 for large text; essential control boundaries and state indicators need at least 3:1 against adjacent surfaces. Check every rendered state, not just primary tokens. Pair color with text, icon or shape.
- Preserve system text scaling. Review 1.0, 1.3 and 2.0 font scale for clipping, wrapping, keyboard overlap and scroll access. Important labels and actions must remain reachable.
- Use TalkBack labels, roles, selected/disabled/busy states and logical reading order. Associate input labels and errors. Announce a new reservation or permission change once; avoid announcing every timer tick or every off-screen message automatically.
- Dialogs and sheets contain accessibility focus, support Android Back and restore focus to the invoking control. Do not make swipe dismissal the only exit. Confirmation routes remain the existing Screen 15 or Screen 24 where specified.
- Respect system bars, display cutouts, gesture-navigation area and IME insets. Use existing safe-area-context during the future implementation, with predictable keyboard avoidance. Honor Android hardware/predictive Back and the navigation plan's task cleanup.
- A positive network connection state must not be labeled partner Online without actual presence data. Do not use read ticks or notification badges without supported read/unread state.
- Respect Remove animations using AccessibilityInfo/system settings. Messages and matching status stay understandable without motion, sound or haptics.
- Localized copy may be English or Vietnamese once the product owner decides. Reserve room for longer text and Vietnamese marks. Test diacritics, screen-reader pronunciation and plural/error messages. Avoid concatenated UI sentences.
- Future camera/microphone/location requests occur only after user action, authorized mutual reveal and the feature gate. Explain permission purpose before the native request. Permission denial stays recoverable inside the existing screen.

These are implementation acceptance targets. No rendered screen or device accessibility test was performed in this planning step. [Android accessibility guidance](https://developer.android.com/guide/topics/ui/accessibility/apps) · [React Native accessibility](https://reactnative.dev/docs/accessibility) · [React Native Animated](https://reactnative.dev/docs/animated)

## 11. Consistency across the 26 screens

| Screens | Shared system application |
| --- | --- |
| 1 Splash; 2 Welcome | Original speech-shape artwork, concise brand typography and verified-account context. No nickname-only promise or invented adoption statistics. |
| 3 Login; 4 Register; 5 Email Verification | Shared labeled fields, validation, primary action and recovery pattern. Verification has resend/pending states, with actual Firebase flow rather than a copied six-digit-code assumption. |
| 6 Home; 7 Random Matching; 8 Smart Matching | One entry hierarchy and matching motion language. Smart remains explicitly pending until implemented and never substitutes Random. |
| 9 Ready Confirmation; 10 Match Success | Stable consent action, safe partner labels and confirmed-result feedback. Preserve reservation ID on Waiting. |
| 11 Chat Room List | Anonymous row component and All / Active / Closed filters. No unsupported unread/preview controls. |
| 12 Anonymous Chat; 13 Chat Room Details; 14 Chat History | Shared room identity, message styles and status vocabulary. History always identifies a specific Closed room and has no composer. |
| 15 Unmatch Confirmation; 16 Report User | Shared destructive confirmation/form language and evidence-aware explanation. No unsupported Block action or report-review SLA. |
| 17 Affinity & Identity Reveal; 18 Revealed Chat | Same room system with explicit consent and authorized mode differentiation. No sample score presented as a computed result. |
| 19 Voice / Video Call; 20 Media & Location Sharing | Future revealed-only tools. Dedicated dark call canvas and clear controls after backend authorization. No extra call or permission screens. |
| 21 My Profile; 22 Edit Profile | Shared profile/field primitives; own data only. Full profile API readiness remains explicit. |
| 23 Settings; 24 Logout Confirmation | Consistent rows, switches and dialog language. Explain effects of local preferences and local sign-out accurately. |
| 25 Community Guidelines; 26 About EZone | Readable prose, text scaling and truthful feature/policy language. Maintain the same typography and spacing system. |

Use the same status names, icon family, radius roles, typography and feedback patterns across all screens. A loading control behaves the same in auth, matching and chat. Restriction information and appeals use existing screens and sheets, preserving the 26-screen boundary.

## 12. Practical implementation and review sequence

After owner review of this plan, preserve the approved order: navigation architecture approval -> UI/UX design system -> shared UI components -> navigation and screen shells -> screen implementation -> step-by-step owner-guided backend integration.

In that future implementation, group JavaScript theme roles under colors, typography, spacing, radii, elevation and motion, with separate light/dark values and one access point. Map native style properties centrally. Start with the existing React Native primitives, navigation libraries, safe-area-context, Modal and Animated. Selecting a font, icon or sheet library requires a separate dependency decision; no particular new library is necessary to approve this plan.

Review shared components on an Android emulator and physical device before applying them to every screen. Capture representative auth, room list, anonymous chat, Closed history, Ready, error and restricted states at phone widths, large text and light/dark schemes. Review at least one all-26-screen fixture walkthrough with planned integrations clearly marked. Validate Android Back, keyboard/insets, TalkBack, reduced motion and long Vietnamese content. Screenshots in this request are visual references and do not substitute for future device verification.

Keep Firebase session, matching, persistent rooms, SignalR membership enforcement and the single-active-backend-instance restriction intact during later UI work. Device/staging verification, index deployment, real token/SMTP behavior, historical room migration and the intermittent Random Match emulator lock timeout retain their existing limitations. [Navigation plan](FRONTEND_NAVIGATION_PLAN.md) · [Backend audit](../Backend/EZONE_BACKEND_COMPREHENSIVE_AUDIT.md) · [Phase 2F contract](../Backend/PHASE_2F_CHAT_ROOM_LISTING.md)

## Decisions for owner review

Approve or refine the proposed palette, system-font baseline, original avatar motif and the anonymous/revealed state distinction before building components. UI language, reveal disclosure fields, Smart preferences, moderation thresholds/restriction duration and appeal policies remain open product/backend decisions. Those decisions affect copy and states without adding screens. Light/dark colors and dimensions are proposed values awaiting rendered review, rather than a claim of a completed design system.

This step creates only `docs/EZONE_DESIGN_SYSTEM_PLAN.md`. It does not establish a final DESIGN.md, generate assets, install packages or implement screens.
