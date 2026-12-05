
import {
    createSessionState,
    startSessionOperation,
    settleSessionOperation,
    signOutSession,
    navigationSession,
} from '../sessionModel';

import { SESSION_OPERATIONS as O } from '../adapterContract';
import { SESSION_STATES as S } from '../../navigation/sessionContract';

const USER_ID = 'firebase-user-123';

function beginSignIn() {
    const start = startSessionOperation(
        createSessionState(),
        O.SIGN_IN,
    );

    return settleSessionOperation(
        start.state,
        start.ticket,
        {
            type: 'authSignInResponse',
            response: {
                status: 200,
                body: { localId: USER_ID },
            },
        },
    );
}

describe('EZone Session Lifecycle', () => {
    test('Firebase success alone cannot open Home', () => {
        const signIn = beginSignIn();

        expect(signIn.accepted).toBe(true);
        expect(signIn.state.status).not.toBe(S.AUTHENTICATED);
        expect(signIn.nextAction).toBe(O.ELIGIBILITY);

        expect(
            navigationSession(signIn.state).status,
        ).not.toBe(S.AUTHENTICATED);
    });

    test('Backend eligibility allows authenticated access', () => {
        const signIn = beginSignIn();

        const check = startSessionOperation(
            signIn.state,
            O.ELIGIBILITY,
        );

        const verified = settleSessionOperation(
            check.state,
            check.ticket,
            {
                type: 'sessionResponse',
                expectedSubject: USER_ID,
                response: {
                    status: 200,
                    body: {
                        success: true,
                        userId: USER_ID,
                    },
                },
            },
        );

        expect(verified.accepted).toBe(true);
        expect(verified.state.status).toBe(S.AUTHENTICATED);

        expect(
            navigationSession(verified.state).status,
        ).toBe(S.AUTHENTICATED);
    });

    test('Logout rejects late Backend responses', () => {
        const signIn = beginSignIn();

        const check = startSessionOperation(
            signIn.state,
            O.ELIGIBILITY,
        );

        // User logs out while /me is still pending.
        const logout = signOutSession(check.state);

        // Old /me response arrives AFTER logout.
        const lateResult = settleSessionOperation(
            logout.state,
            check.ticket,
            {
                type: 'sessionResponse',
                expectedSubject: USER_ID,
                response: {
                    status: 200,
                    body: {
                        success: true,
                        userId: USER_ID,
                    },
                },
            },
        );

        expect(lateResult.accepted).toBe(false);
        expect(lateResult.state.status).toBe(S.SIGNED_OUT);

        expect(
            navigationSession(lateResult.state).status,
        ).not.toBe(S.AUTHENTICATED);
    });

    test('Backend identity mismatch blocks access', () => {
        const signIn = beginSignIn();

        const check = startSessionOperation(
            signIn.state,
            O.ELIGIBILITY,
        );

        const result = settleSessionOperation(
            check.state,
            check.ticket,
            {
                type: 'sessionResponse',
                expectedSubject: USER_ID,
                response: {
                    status: 200,
                    body: {
                        success: true,
                        userId: 'another-user',
                    },
                },
            },
        );

        expect(result.state.status).not.toBe(S.AUTHENTICATED);
        expect(result.state.reason).toBe('principal_mismatch');
    });
});
