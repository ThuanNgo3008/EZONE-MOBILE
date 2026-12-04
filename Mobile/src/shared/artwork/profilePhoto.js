// Profile photos are bounded, server-normalized thumbnails, never remote URLs.
const prefix = 'data:image/jpeg;base64,';

export function profilePhotoUri(value, draft = false) {
  if (typeof value !== 'string' || value.length > (draft ? 350000 : 174787))
    return undefined;
  const header = draft && value.startsWith('data:image/png;base64,') ? 'data:image/png;base64,' : prefix;
  if (!value.startsWith(header)) return undefined;
  const payload = value.slice(header.length);
  return payload.length && payload.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(payload)
    ? value
    : undefined;
}
