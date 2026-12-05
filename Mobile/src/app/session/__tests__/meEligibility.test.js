import { checkFirebaseSessionEligibility } from '../meEligibility';
import { SESSION_STATES } from '../../navigation/sessionContract';

const BASE_URL = 'http://localhost:5000';
const TEST_TOKEN = 'fake-token';
const USER_ID = 'firebase-user-123';

function mockResponse(status, body) {
    return {
        status,
        text: async () => JSON.stringify(body),
    };
}

function checkEligibility(fetchImpl, options = {}) {
    return checkFirebaseSessionEligibility({
        baseUrl: BASE_URL,
        idToken: TEST_TOKEN,
        expectedSubject: USER_ID,
        fetchImpl,
        ...options,
    });
}

describe('Firebase Session Eligibility', () => {
    test('200 - eligible user is authenticated', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(200, {
                success: true,
                userId: USER_ID,
                fullname: 'Test Student',
            }),
        );

        const result = await checkEligibility(fetchMock);

        expect(result.status).toBe(
            SESSION_STATES.AUTHENTICATED,
        );
        expect(result.reason).toBe('eligible');
        expect(result.subject).toBe(USER_ID);
    });

    test('200 - different userId is rejected', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(200, {
                success: true,
                userId: 'another-user',
            }),
        );

        const result = await checkEligibility(fetchMock);

        expect(result.status).toBe(
            SESSION_STATES.RESTORE_UNAVAILABLE,
        );
        expect(result.reason).toBe('principal_mismatch');
    });

    test('200 - missing Firebase identity is rejected', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(200, {
                success: true,
                userId: USER_ID,
            }),
        );

        const result = await checkEligibility(fetchMock, {
            expectedSubject: null,
        });

        expect(result.status).not.toBe(
            SESSION_STATES.AUTHENTICATED,
        );
    });

    test('401 - rejected credentials remain unresolved before renewal', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(401, {
                message: 'Unauthorized',
            }),
        );

        const result = await checkEligibility(fetchMock);

        expect(result.status).toBe(
            SESSION_STATES.RESTORE_UNAVAILABLE,
        );
        expect(result.credentialEffect).toBe('retain');
    });

    test('401 - rejected credentials after renewal require sign-in', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(401, {
                message: 'Unauthorized',
            }),
        );

        const result = await checkEligibility(fetchMock, {
            renewed: true,
        });

        expect(result.status).toBe(
            SESSION_STATES.SIGNED_OUT,
        );
        expect(result.nextAction).toBe('signIn');
    });

    test('403 - account is not eligible', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(403, {
                message: 'Forbidden',
            }),
        );

        const result = await checkEligibility(fetchMock);

        expect(result.status).toBe(
            SESSION_STATES.ACCOUNT_INELIGIBLE,
        );
        expect(result.reason).toBe(
            'access_denied_unspecified',
        );
    });

    test('503 - backend outage retains credentials', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            mockResponse(503, {
                message: 'Service unavailable',
            }),
        );

        const result = await checkEligibility(fetchMock);

        expect(result.status).toBe(
            SESSION_STATES.RESTORE_UNAVAILABLE,
        );
        expect(result.credentialEffect).toBe('retain');
    });

    test('network failure never grants access', async () => {
        const fetchMock = jest.fn().mockRejectedValue(
            new Error('Network request failed'),
        );

        const result = await checkEligibility(fetchMock);

        expect(result.status).toBe(
            SESSION_STATES.RESTORE_UNAVAILABLE,
        );
        expect(result.reason).toBe('network_unavailable');
        expect(result.credentialEffect).toBe('retain');
    });
});
