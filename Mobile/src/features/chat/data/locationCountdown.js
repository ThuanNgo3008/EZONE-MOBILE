export function remainingLocationSeconds(expiresAt, now) {
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end) || !Number.isFinite(now)) return null;
  return Math.max(0, Math.ceil((end - now) / 1000));
}

export function formatLocationCountdown(seconds) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}
