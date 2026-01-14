export const GoogleSignin = {
    configure: () => { },
    hasPlayServices: async () => true,
    signIn: async () => ({ user: { id: 'mock_user_id', email: 'mock@example.com' } }),
    signOut: async () => { },
    getTokens: async () => ({ accessToken: 'mock_access_token' }),
};
export const statusCodes = { SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED', IN_PROGRESS: 'IN_PROGRESS', PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE' };
