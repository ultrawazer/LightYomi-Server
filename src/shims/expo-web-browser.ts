export const openAuthSessionAsync = async (url: string, redirectUrl: string) => {
    return { type: 'success', url: redirectUrl + '?code=mock_code' };
};
