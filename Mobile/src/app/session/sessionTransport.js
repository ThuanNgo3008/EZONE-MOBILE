// New endpoints share the existing transports' status-preserving response shape.
async function requestJson(fetchImpl, url, options) {
  let response;
  try {
    response = await fetchImpl(url, options);
  } catch (error) {
    return {
      status: null,
      body: null,
      transportError:
        error?.name === 'AbortError' ? 'aborted' : 'network_unavailable',
    };
  }
  try {
    const text = await response.text();
    try {
      return { status: response.status, body: text ? JSON.parse(text) : null };
    } catch {
      return {
        status: response.status,
        body: null,
        transportError: 'invalid_json',
      };
    }
  } catch {
    return {
      status: response.status,
      body: null,
      transportError: 'body_unreadable',
    };
  }
}

export function requestFirebaseRenewal({ apiKey, refreshToken, fetchImpl }) {
  return requestJson(
    fetchImpl,
    'https://securetoken.googleapis.com/v1/token?key=' +
      encodeURIComponent(apiKey),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body:
        'grant_type=refresh_token&refresh_token=' +
        encodeURIComponent(refreshToken),
    },
  );
}

export function requestRegistration({ baseUrl, input, fetchImpl }) {
  // Only actual RegisterDto fields cross the boundary; no confirmation password.
  const { fullname, email, password, majorCode, cohort, birthYear, interests } =
    input;
  return requestJson(
    fetchImpl,
    baseUrl.replace(/\/+$/, '') + '/firebase-auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullname,
        email,
        password,
        majorCode,
        cohort,
        birthYear,
        interests,
      }),
    },
  );
}

function requestFirebaseAccount({ apiKey, idToken, fetchImpl, language }, action, fields) {
  return requestJson(
    fetchImpl,
    'https://identitytoolkit.googleapis.com/v1/accounts:' + action + '?key=' + encodeURIComponent(apiKey),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(language ? { 'X-Firebase-Locale': language === 'vi' ? 'vi' : 'en' } : {}),
      },
      body: JSON.stringify({ idToken, ...fields }),
    },
  );
}

export const requestFirebaseVerification = input =>
  requestFirebaseAccount(input, 'sendOobCode', { requestType: 'VERIFY_EMAIL' });

export const requestFirebaseAccountLookup = input =>
  requestFirebaseAccount(input, 'lookup');
