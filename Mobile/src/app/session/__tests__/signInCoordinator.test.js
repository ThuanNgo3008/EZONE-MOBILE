import { createOfflineSignInCoordinator } from '../signInCoordinator';
import { SESSION_STATES as S } from '../../navigation/sessionContract';

const mockResponse = (status, body) => ({
  status,
  text: async () => JSON.stringify(body),
});

const firebaseSuccess = (userId = 'user-a') =>
  mockResponse(200, {
    localId: userId,
    idToken: 'fake-id-token',
    refreshToken: 'fake-refresh-token',
    expiresIn: '3600',
  });

const backendSuccess = (userId = 'user-a') =>
  mockResponse(200, {
    success: true,
    userId,
  });

const coordinators = [];
afterEach(() => coordinators.splice(0).forEach(c => c.dispose()));
const createCoordinator = fetchImpl => {
  const coordinator = createOfflineSignInCoordinator({
    baseUrl: 'http://localhost:5000',
    apiKey: 'fake-api-key',
    fetchImpl,
  });
  coordinators.push(coordinator);
  return coordinator;
};

describe('EZone Offline Sign-In Coordinator', () => {
  test('grants access only after Backend approval', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(firebaseSuccess())
      .mockResolvedValueOnce(backendSuccess());

    const coordinator = createCoordinator(fetchMock);

    await coordinator.signIn({
      email: 'a@eiu.edu.vn',
      password: 'fake-password',
    });

    expect(coordinator.getNavigationSession().status).toBe(S.AUTHENTICATED);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('Firebase success but Backend denial blocks access', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(firebaseSuccess())
      .mockResolvedValueOnce(mockResponse(403, { message: 'Forbidden' }));

    const coordinator = createCoordinator(fetchMock);

    await coordinator.signIn({
      email: 'a@eiu.edu.vn',
      password: 'fake-password',
    });

    expect(coordinator.getNavigationSession().status).toBe(
      S.ACCOUNT_INELIGIBLE,
    );
  });

  test('logout rejects a late Backend response', async () => {
    let signalBackendStarted;
    let finishBackend;

    const backendStarted = new Promise(resolve => {
      signalBackendStarted = resolve;
    });

    const delayedBackend = new Promise(resolve => {
      finishBackend = resolve;
    });

    const fetchMock = jest.fn(url => {
      if (url.includes('signInWithPassword')) {
        return Promise.resolve(firebaseSuccess());
      }

      signalBackendStarted();
      return delayedBackend;
    });

    const coordinator = createCoordinator(fetchMock);

    const pendingSignIn = coordinator.signIn({
      email: 'a@eiu.edu.vn',
      password: 'fake-password',
    });

    await backendStarted;

    coordinator.signOutLocally();

    finishBackend(backendSuccess());
    await pendingSignIn;

    expect(coordinator.getNavigationSession().status).toBe(S.SIGNED_OUT);
  });

  test('late response from previous account is ignored', async () => {
    let finishFirstAuth;
    let signalFirstAuth;
    const firstAuthStarted = new Promise(resolve => {
      signalFirstAuth = resolve;
    });

    const delayedFirstAuth = new Promise(resolve => {
      finishFirstAuth = resolve;
    });

    const fetchMock = jest.fn((url, options) => {
      if (url.includes('signInWithPassword')) {
        const { email } = JSON.parse(options.body);

        if (email === 'a@eiu.edu.vn') {
          signalFirstAuth();
          return delayedFirstAuth;
        }

        return Promise.resolve(firebaseSuccess('user-b'));
      }

      return Promise.resolve(backendSuccess('user-b'));
    });

    const coordinator = createCoordinator(fetchMock);

    const firstSignIn = coordinator.signIn({
      email: 'a@eiu.edu.vn',
      password: 'fake-password',
    });

    await firstAuthStarted;
    const secondSignIn = coordinator.signIn({
      email: 'b@eiu.edu.vn',
      password: 'fake-password',
    });

    await secondSignIn;

    finishFirstAuth(firebaseSuccess('user-a'));
    await firstSignIn;

    expect(coordinator.getNavigationSession().status).toBe(S.AUTHENTICATED);

    // Two Firebase requests, but only user B reaches /me.
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
