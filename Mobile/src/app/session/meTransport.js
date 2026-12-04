// dùng để gọi backend

export async function requestFirebaseSessionMe({
    baseUrl,
    idToken,
    fetchImpl,
}) {
    if (!baseUrl || !idToken || typeof fetchImpl !== 'function') {
        throw new Error('Invalid session transport configuration');
    }

    const url = `${baseUrl.replace(/\/+$/, '')}/firebase-session/me`;

    let response;

    try {
        response = await fetchImpl(url, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${idToken}`,
            },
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

    let body = null;

    try {
        body = rawBody ? JSON.parse(rawBody) : null;
    } catch {
        return {
            status: response.status,
            body: null,
            transportError: 'invalid_json',
        };
    }

    return {
        status: response.status,
        body,
    };
}
