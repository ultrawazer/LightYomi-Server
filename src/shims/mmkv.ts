import { MMKV as MMKVClass } from '../shims/react-native-mmkv';

export const MMKVStorage = new MMKVClass({ id: 'user_settings' });

export function getMMKVObject<T>(key: string): T | undefined {
    const json = MMKVStorage.getString(key);
    if (json) {
        try {
            return JSON.parse(json);
        } catch (e) {
            console.error('Failed to parse MMKV object', e);
        }
    }
    return undefined;
}

export function setMMKVObject<T>(key: string, value: T): void {
    if (value === undefined) {
        MMKVStorage.delete(key);
        return;
    }
    MMKVStorage.set(key, JSON.stringify(value));
}

export function setMMKVString(key: string, value: string): void {
    if (value === undefined) {
        MMKVStorage.delete(key);
        return;
    }
    MMKVStorage.set(key, value);
}

export function getMMKVString(key: string): string | undefined {
    return MMKVStorage.getString(key);
}
