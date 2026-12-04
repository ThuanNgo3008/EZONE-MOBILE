// gửi thông tin đăng nhập tới firebase và trả kết quả nguyên trạng cho tầng xử lý tiếp theo

export async function requestFirebasePasswordReset({ email, apiKey, fetchImpl, language }) {
    const url = 'https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=' +
        encodeURIComponent(apiKey);
    const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Firebase-Locale': language === 'vi' ? 'vi' : 'en',
        },
        body: JSON.stringify({ requestType: 'PASSWORD_RESET', email: email.trim() }),
    });
    if (response.status === 200) return;
    if (response.status === 400) {
        const payload = JSON.parse(await response.text());
        if (payload?.error?.message === 'EMAIL_NOT_FOUND') return;
    }
    throw new Error('password_reset_unavailable');
}

export async function requestFirebasePasswordSignIn({
    email,
    password,
    apiKey,
    fetchImpl,
}) {
    if (
        typeof email !== 'string' ||
        !email.trim() ||
        typeof password !== 'string' ||
        !password ||
        !apiKey ||
        typeof fetchImpl !== 'function'
    ) {
        throw new Error('Invalid Firebase sign-in configuration');
    }

    const url =
        'https://identitytoolkit.googleapis.com/v1/' +
        'accounts:signInWithPassword?key=' +
        encodeURIComponent(apiKey);

    let response;

    try {
        response = await fetchImpl(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                email: email.trim(),
                password,
                returnSecureToken: true,
            }),
        });
    } catch (error) {
        return {
            status: null,
            body: null,
            transportError:
                error?.name === 'AbortError'
                    ? 'aborted'
                    : 'network_unavailable',
        };
    }

    let rawBody;

    try {
        rawBody = await response.text();
    } catch {
        return {
            status: response.status,
            body: null,
            transportError: 'body_unreadable',
        };
    }

    try {
        return {
            status: response.status,
            body: rawBody ? JSON.parse(rawBody) : null,
        };
    } catch {
        return {
            status: response.status,
            body: null,
            transportError: 'invalid_json',
        };
    }
}
