/** Stable route identifiers; never translate these or use labels as route names.
 * These are contracts only. No route is registered or mounted by this module.
 */
export const ROUTES = Object.freeze({
  SPLASH: 'Splash',
  WELCOME: 'Welcome',
  LOGIN: 'Login',
  REGISTER: 'Register',
  EMAIL_VERIFICATION: 'EmailVerification',
  HOME: 'Home',
  RANDOM_MATCHING: 'RandomMatching',
  SMART_MATCHING: 'SmartMatching',
  READY_CONFIRMATION: 'ReadyConfirmation',
  MATCH_SUCCESS: 'MatchSuccess',
  CHAT_ROOM_LIST: 'ChatRoomList',
  ANONYMOUS_CHAT: 'AnonymousChat',
  CHAT_ROOM_DETAILS: 'ChatRoomDetails',
  CHAT_HISTORY: 'ChatHistory',
  UNMATCH_CONFIRMATION: 'UnmatchConfirmation',
  REPORT_USER: 'ReportUser',
  AFFINITY_IDENTITY_REVEAL: 'AffinityIdentityReveal',
  REVEALED_CHAT: 'RevealedChat',
  VOICE_VIDEO_CALL: 'VoiceVideoCall',
  MEDIA_LOCATION_SHARING: 'MediaLocationSharing',
  MY_PROFILE: 'MyProfile',
  EDIT_PROFILE: 'EditProfile',
  SETTINGS: 'Settings',
  LOGOUT_CONFIRMATION: 'LogoutConfirmation',
  COMMUNITY_GUIDELINES: 'CommunityGuidelines',
  ABOUT_EZONE: 'AboutEZone',
});
// Navigator nodes are infrastructure, not extra product screens.
export const NAVIGATORS = Object.freeze({
  ROOT: 'Root',
  SIGNED_OUT: 'SignedOut',
  VERIFICATION: 'Verification',
  APP: 'App',
  MAIN_TABS: 'MainTabs',
});
export const TABS = Object.freeze({
  HOME: 'HomeTab',
  CHATS: 'ChatsTab',
  PROFILE: 'ProfileTab',
});
export const TAB_SCREENS = Object.freeze({
  [TABS.HOME]: ROUTES.HOME,
  [TABS.CHATS]: ROUTES.CHAT_ROOM_LIST,
  [TABS.PROFILE]: ROUTES.MY_PROFILE,
});

// Support destination; separate from the 26 product-screen contracts.
export const SUPPORT_ROUTES = Object.freeze({
  APPEALS: 'Appeals',
  SAFETY: 'SafetySupport',
  REPORTS: 'MyReports',
});
