/** The 26 existing product implementations; no development or legacy imports. */
import { ROUTES } from './routes';
import Splash from '../../features/auth/screens/SplashScreen';
import Welcome from '../../features/auth/screens/WelcomeScreen';
import Login from '../../features/auth/screens/LoginScreen';
import Register from '../../features/auth/screens/RegisterScreen';
import Verification from '../../features/auth/screens/EmailVerificationScreen';
import Home from '../../features/home/screens/HomeScreen';
import Random from '../../features/matching/screens/RandomMatchingScreen';
import Smart from '../../features/matching/screens/SmartMatchingScreen';
import Ready from '../../features/matching/screens/ReadyConfirmationScreen';
import Success from '../../features/matching/screens/MatchSuccessScreen';
import List from '../../features/chat/screens/ChatRoomListScreen';
import Anonymous from '../../features/chat/screens/AnonymousChatScreen';
import Details from '../../features/chat/screens/ChatRoomDetailsScreen';
import History from '../../features/chat/screens/ChatHistoryScreen';
import Unmatch from '../../features/chat/screens/UnmatchConfirmationScreen';
import Report from '../../features/chat/screens/ReportUserScreen';
import Reveal from '../../features/chat/screens/AffinityIdentityRevealScreen';
import Revealed from '../../features/chat/screens/RevealedChatScreen';
import Call from '../../features/chat/screens/VoiceVideoCallScreen';
import Sharing from '../../features/chat/screens/MediaLocationSharingScreen';
import Profile from '../../features/profile/screens/MyProfileScreen';
import Edit from '../../features/profile/screens/EditProfileScreen';
import Settings from '../../features/profile/screens/SettingsScreen';
import Logout from '../../features/profile/screens/LogoutConfirmationScreen';
import Guidelines from '../../features/information/screens/CommunityGuidelinesScreen';
import About from '../../features/information/screens/AboutEZoneScreen';
export const SCREEN_COMPONENTS = Object.freeze({
  [ROUTES.SPLASH]: Splash,
  [ROUTES.WELCOME]: Welcome,
  [ROUTES.LOGIN]: Login,
  [ROUTES.REGISTER]: Register,
  [ROUTES.EMAIL_VERIFICATION]: Verification,
  [ROUTES.HOME]: Home,
  [ROUTES.RANDOM_MATCHING]: Random,
  [ROUTES.SMART_MATCHING]: Smart,
  [ROUTES.READY_CONFIRMATION]: Ready,
  [ROUTES.MATCH_SUCCESS]: Success,
  [ROUTES.CHAT_ROOM_LIST]: List,
  [ROUTES.ANONYMOUS_CHAT]: Anonymous,
  [ROUTES.CHAT_ROOM_DETAILS]: Details,
  [ROUTES.CHAT_HISTORY]: History,
  [ROUTES.UNMATCH_CONFIRMATION]: Unmatch,
  [ROUTES.REPORT_USER]: Report,
  [ROUTES.AFFINITY_IDENTITY_REVEAL]: Reveal,
  [ROUTES.REVEALED_CHAT]: Revealed,
  [ROUTES.VOICE_VIDEO_CALL]: Call,
  [ROUTES.MEDIA_LOCATION_SHARING]: Sharing,
  [ROUTES.MY_PROFILE]: Profile,
  [ROUTES.EDIT_PROFILE]: Edit,
  [ROUTES.SETTINGS]: Settings,
  [ROUTES.LOGOUT_CONFIRMATION]: Logout,
  [ROUTES.COMMUNITY_GUIDELINES]: Guidelines,
  [ROUTES.ABOUT_EZONE]: About,
});
