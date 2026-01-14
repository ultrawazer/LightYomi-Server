import { MMKVStorage } from '../utils/mmkv/mmkv';

export const getUserAgent = () => {
    return MMKVStorage.getString('USER_AGENT') || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
};

export default function useUserAgent() {
    return {
        userAgent: getUserAgent(),
        setUserAgent: () => { },
    };
}
