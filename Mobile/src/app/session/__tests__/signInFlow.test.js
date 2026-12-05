
import { requestFirebasePasswordSignIn } from '../firebaseAuthTransport';
import { checkFirebaseSessionEligibility } from '../meEligibility';
import { SESSION_STATES } from '../../navigation/sessionContract';

const USER_ID = 'firebase-user-123';

const createResponse = (status, body) => ({
    status,
    text: async () => JSON.stringify(body),
});

// Chỉ kiểm thử luồng phối hợp, không lưu token.
async function runOfflineSignIn(fetchImpl) {
    const auth = await requestFirebasePasswordSignIn({
        email: 'student@eiu.edu.vn',
        password: 'fake-password',
        apiKey: 'fake-api-key',
        fetchImpl,
    });

    if (
        auth.status !== 200 ||
        !auth.body?.localId ||
        !auth.body?.idToken
    ) {
        return {
            phase: 'firebase',
            status: auth.status,
        };
    }

    const eligibility = await checkFirebaseSessionEligibility({
        baseUrl: 'http://localhost:5000',
        idToken: auth.body.idToken,
        expectedSubject: auth.body.localId,
        fetchImpl,
    });

    return {
        phase: 'backend',
        eligibility,
    };
}

function firebaseSuccess() {
    return createResponse(200, {
        localId: USER_ID,
        idToken: 'fake-id-token',
        refreshToken: 'fake-refresh-token',
    });
}

describe('EZone Offline Sign-In Flow', () => {
    test('Firebase and Backend both approve', async () => {
        const fetchMock = jest.fn()
            .mockResolvedValueOnce(firebaseSuccess())
            .mockResolvedValueOnce(
                createResponse(200, {
                    success: true,
                    userId: USER_ID,
                }),
            );

        const result = await runOfflineSignIn(fetchMock);

        expect(result.phase).toBe('backend');
        expect(result.eligibility.status).toBe(
            SESSION_STATES.AUTHENTICATED,
        );

        expect(fetchMock).toHaveBeenCalledTimes(2);

        expect(fetchMock.mock.calls[1][1].headers.Authorization)
            .toBe('Bearer fake-id-token');
    });

    test('Firebase user differs from Backend user', async () => {
        const fetchMock = jest.fn()
            .mockResolvedValueOnce(firebaseSuccess())
            .mockResolvedValueOnce(
                createResponse(200, {
                    success: true,
                    userId: 'another-user',
                }),
            );

        const result = await runOfflineSignIn(fetchMock);

        expect(result.eligibility.status).toBe(
            SESSION_STATES.RESTORE_UNAVAILABLE,
        );
        expect(result.eligibility.reason)
            .toBe('principal_mismatch');
    });

    test('Firebase rejects credentials', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            createResponse(400, {
                error: { message: 'INVALID_PASSWORD' },
            }),
        );

        const result = await runOfflineSignIn(fetchMock);

        expect(result.phase).toBe('firebase');
        expect(result.status).toBe(400);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    test('Backend unavailable after Firebase success', async () => {
        const fetchMock = jest.fn()
            .mockResolvedValueOnce(firebaseSuccess())
            .mockResolvedValueOnce(
                createResponse(503, {
                    message: 'Service unavailable',
                }),
            );

        const result = await runOfflineSignIn(fetchMock);

        expect(result.eligibility.status).toBe(
            SESSION_STATES.RESTORE_UNAVAILABLE,
        );
        expect(result.eligibility.credentialEffect)
            .toBe('retain');
    });

    test('Firebase response without identity is rejected', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            createResponse(200, {
                idToken: 'fake-id-token',
            }),
        );

        const result = await runOfflineSignIn(fetchMock);

        expect(result.phase).toBe('firebase');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
