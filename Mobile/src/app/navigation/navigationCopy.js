// Navigation-owned copy uses the existing LanguageProvider's language. Shared
// en.js/vi.js are read-only in this phase; no second provider or storage exists.
const vi = Object.freeze({
  home: 'Trang chủ',
  chats: 'Trò chuyện',
  profile: 'Hồ sơ',
  pending: 'Tính năng này chưa được kết nối.',
  invalid: 'Không thể mở nội dung này. Vui lòng quay lại.',
  restore: 'Chưa thể khôi phục phiên. Bạn có thể thử lại hoặc đăng xuất.',
  ineligible: 'Tài khoản chưa đủ điều kiện truy cập EZone.',
  retry: 'Thử lại',
  signOut: 'Đăng xuất',
  restriction: 'Xem thông tin hạn chế',
  back: 'Quay lại',
});
const en = Object.freeze({
  home: 'Home',
  chats: 'Chats',
  profile: 'Profile',
  pending: 'This feature is not connected yet.',
  invalid: 'This content cannot be opened. Please go back.',
  restore: 'Your session could not be restored. Retry or sign out.',
  ineligible: 'This account is not eligible to access EZone.',
  retry: 'Retry',
  signOut: 'Sign out',
  restriction: 'View restriction information',
  back: 'Go back',
});
export function navigationCopy(language, key) {
  return (language === 'en' ? en : vi)[key] || vi.pending;
}
