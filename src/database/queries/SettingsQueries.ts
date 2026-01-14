/**
 * Settings Queries - CRUD operations for user settings
 */

import { db } from '../db';
import { defaultSettings, SettingsKey } from '../tables/SettingsTable';

// Get a single setting value
export const getSetting = (key: SettingsKey | string): string | null => {
    const result = db.getFirstSync<{ value: string }>(
        'SELECT value FROM Settings WHERE key = ?',
        key
    );

    if (result?.value !== undefined) {
        return result.value;
    }

    // Return default if exists
    const defaultKey = key as SettingsKey;
    if (defaultKey in defaultSettings) {
        return defaultSettings[defaultKey];
    }

    return null;
};

// Get multiple settings at once
export const getSettings = (keys: string[]): Record<string, string | null> => {
    const result: Record<string, string | null> = {};

    for (const key of keys) {
        result[key] = getSetting(key);
    }

    return result;
};

// Get all settings (including defaults)
export const getAllSettings = (): Record<string, string> => {
    const result: Record<string, string> = { ...defaultSettings };

    const rows = db.getAllSync<{ key: string; value: string }>(
        'SELECT key, value FROM Settings'
    );

    for (const row of rows) {
        result[row.key] = row.value;
    }

    return result;
};

// Get settings by prefix (e.g., 'reader.' returns all reader settings)
export const getSettingsByPrefix = (prefix: string): Record<string, string> => {
    const result: Record<string, string> = {};

    // First add defaults with this prefix
    for (const [key, value] of Object.entries(defaultSettings)) {
        if (key.startsWith(prefix)) {
            result[key] = value;
        }
    }

    // Then override with stored values
    const rows = db.getAllSync<{ key: string; value: string }>(
        'SELECT key, value FROM Settings WHERE key LIKE ?',
        `${prefix}%`
    );

    for (const row of rows) {
        result[row.key] = row.value;
    }

    return result;
};

// Set a single setting
export const setSetting = (key: string, value: string): void => {
    db.runSync(
        `INSERT INTO Settings (key, value, updatedAt) 
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = ?, updatedAt = datetime('now')`,
        key, value, value
    );
};

// Set multiple settings at once
export const setSettings = (settings: Record<string, string>): void => {
    db.withTransactionSync(() => {
        for (const [key, value] of Object.entries(settings)) {
            setSetting(key, value);
        }
    });
};

// Delete a setting (revert to default)
export const deleteSetting = (key: string): void => {
    db.runSync('DELETE FROM Settings WHERE key = ?', key);
};

// Reset all settings to defaults
export const resetAllSettings = (): void => {
    db.runSync('DELETE FROM Settings');
};

// Reset settings by prefix
export const resetSettingsByPrefix = (prefix: string): void => {
    db.runSync('DELETE FROM Settings WHERE key LIKE ?', `${prefix}%`);
};
