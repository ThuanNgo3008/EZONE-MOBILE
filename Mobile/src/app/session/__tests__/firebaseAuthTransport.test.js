
import { requestFirebasePasswordReset, requestFirebasePasswordSignIn } from '../firebaseAuthTransport';

const API_KEY = 'fake-api-key';
const EMAIL = 'student@eiu.edu.vn';
const PASSWORD = 'fake-password';

test.each([200, 400])('Firebase reset returns the same result for existing and unknown email (%s)', async status => {
    const fetchImpl = jest.fn(async () => mockResponse(status, status === 400
        ? { error: { message: 'EMAIL_NOT_FOUND' } } : { email: EMAIL }));
    await expect(requestFirebasePasswordReset({
        email: ` ${EMAIL} `, apiKey: API_KEY, fetchImpl, language: 'vi',
    })).resolves.toBeUndefined();
    const [url, request] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=fake-api-key');
    expect(request.headers['X-Firebase-Locale']).toBe('vi');
    expect(JSON.parse(request.body)).toEqual({ requestType: 'PASSWORD_RESET', email: EMAIL });
});

test('Firebase reset reports service failures without copying upstream details', async () => {
    const fetchImpl = async () => mockResponse(429, { error: { message: 'private upstream details' } });
    await expect(requestFirebasePasswordReset({ email: EMAIL, apiKey: API_KEY, fetchImpl }))
        .rejects.toThrow('password_reset_unavailable');
});

function mockResponse(status, body) {
    return {
        status,
        text: async () => JSON.stringify(body),
    };
}

function signIn(fetchImpl, overrides = {}) {
    return requestFirebasePasswordSignIn({
        email: EMAIL,
        password: PASSWORD,
        apiKey: API_KEY,
        fetchImpl,
        ...overrides,
    });
}

describe('Firebase Password Sign-In Transport', () => {
    test('200 - preserves Firebase authentication response', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(200, {
                localId: 'firebase-user-123',
                idToken: 'fake-id-token',
                refreshToken: 'fake-refresh-token',
                expiresIn: '3600',
            }),
        );

        const result = await signIn(fetchMock);

        expect(result.status).toBe(200);
        expect(result.body.localId).toBe('firebase-user-123');
        expect(result.body.idToken).toBe('fake-id-token');
        expect(result.body.refreshToken).toBe('fake-refresh-token');
    });

    test('sends correct Firebase sign-in request', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(200, {}),
        );

        await signIn(fetchMock, {
            email: '  student@eiu.edu.vn  ',
        });

        expect(fetchMock).toHaveBeenCalledWith(
            'https://identitytoolkit.googleapis.com/v1/' +
            'accounts:signInWithPassword?key=fake-api-key',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    email: EMAIL,
                    password: PASSWORD,
                    returnSecureToken: true,
                }),
            },
        );
    });

    test('400 - preserves invalid credentials response', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(400, {
                error: { message: 'INVALID_PASSWORD' },
            }),
        );

        const result = await signIn(fetchMock);

        expect(result.status).toBe(400);
        expect(result.body.error.message).toBe('INVALID_PASSWORD');
    });

    test('429 - preserves rate-limit status', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(429, {
                error: { message: 'TOO_MANY_ATTEMPTS_TRY_LATER' },
            }),
        );

        const result = await signIn(fetchMock);

        expect(result.status).toBe(429);
    });

    test('network failure is handled safely', async () => {
        const fetchMock = jest.fn().mockRejectedValue(
            new Error('Network request failed'),
        );

        const result = await signIn(fetchMock);

        expect(result.status).toBeNull();
        expect(result.transportError).toBe('network_unavailable');
    });

    test('aborted request is distinguished', async () => {
        const error = new Error('Request aborted');
        error.name = 'AbortError';

        const fetchMock = jest.fn().mockRejectedValue(error);
        const result = await signIn(fetchMock);

        expect(result.transportError).toBe('aborted');
    });

    test('invalid JSON does not crash', async () => {
        const fetchMock = jest.fn().mockResolvedValue({
            status: 200,
            text: async () => 'invalid-json',
        });

        const result = await signIn(fetchMock);

        expect(result.status).toBe(200);
        expect(result.transportError).toBe('invalid_json');
    });

    test('rejects missing input before making a request', async () => {
        const fetchMock = jest.fn();

        await expect(
            signIn(fetchMock, { password: '' }),
        ).rejects.toThrow('Invalid Firebase sign-in configuration');

        expect(fetchMock).not.toHaveBeenCalled();
    });
});
