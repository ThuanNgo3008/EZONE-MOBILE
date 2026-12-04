import { requestFirebaseSessionMe } from '../meTransport';

const BASE_URL = 'http://localhost:5000/';
const TEST_TOKEN = 'fake-test-token';

function createResponse(status, body) {
    return {
        status,
        text: async () => JSON.stringify(body),
    };
}

function callMe(fetchImpl) {
    return requestFirebaseSessionMe({
        baseUrl: BASE_URL,
        idToken: TEST_TOKEN,
        fetchImpl,
    });
}

describe('requestFirebaseSessionMe', () => {
    test('200 - successful response', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            createResponse(200, {
                success: true,
                userId: 'test-user-123',
            }),
        );

        const result = await callMe(fetchMock);

        expect(result.status).toBe(200);
        expect(result.body.success).toBe(true);
        expect(result.body.userId).toBe('test-user-123');

        expect(fetchMock).toHaveBeenCalledWith(
            'http://localhost:5000/firebase-session/me',
            {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${TEST_TOKEN}`,
                },
            },
        );
    });

    test('401 - preserves unauthorized status', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            createResponse(401, { message: 'Unauthorized' }),
        );

        const result = await callMe(fetchMock);

        expect(result.status).toBe(401);
        expect(result.body.message).toBe('Unauthorized');
    });

    test('403 - preserves forbidden status', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            createResponse(403, { message: 'Forbidden' }),
        );

        const result = await callMe(fetchMock);

        expect(result.status).toBe(403);
    });

    test('503 - preserves server error status', async () => {
        const fetchMock = jest.fn().mockResolvedValue(
            createResponse(503, { message: 'Service unavailable' }),
        );

        const result = await callMe(fetchMock);

        expect(result.status).toBe(503);
    });

    test('network failure - returns transport error', async () => {
        const fetchMock = jest.fn().mockRejectedValue(
            new Error('Network request failed'),
        );

        const result = await callMe(fetchMock);

        expect(result.status).toBeNull();
        expect(result.transportError).toBe('network_unavailable');
    });

    test('invalid JSON - does not crash', async () => {
        const fetchMock = jest.fn().mockResolvedValue({
            status: 200,
            text: async () => 'invalid-json',
        });

        const result = await callMe(fetchMock);

        expect(result.status).toBe(200);
        expect(result.transportError).toBe('invalid_json');
    });

    test('aborted request - returns aborted', async () => {
        const error = new Error('Request cancelled');
        error.name = 'AbortError';

        const fetchMock = jest.fn().mockRejectedValue(error);

        const result = await callMe(fetchMock);

        expect(result.transportError).toBe('aborted');
    });
});
