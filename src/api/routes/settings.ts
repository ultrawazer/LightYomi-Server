/**
 * Settings API Routes
 * Provides REST endpoints for user settings management
 */

import { FastifyInstance } from 'fastify';
import {
    getSetting,
    getSettings,
    getAllSettings,
    getSettingsByPrefix,
    setSetting,
    setSettings,
    deleteSetting,
    resetAllSettings,
    resetSettingsByPrefix,
} from '@database/queries/SettingsQueries';

export default async function settingsRoutes(fastify: FastifyInstance) {

    // Get all settings
    fastify.get('/', async () => {
        return getAllSettings();
    });

    // Get settings by prefix (e.g., /api/settings/prefix/reader)
    fastify.get('/prefix/:prefix', async (request) => {
        const { prefix } = request.params as { prefix: string };
        return getSettingsByPrefix(`${prefix}.`);
    });

    // Get a single setting
    fastify.get('/:key', async (request) => {
        const { key } = request.params as { key: string };
        const value = getSetting(key);
        return { key, value };
    });

    // Set a single setting
    fastify.post('/:key', async (request) => {
        const { key } = request.params as { key: string };
        const { value } = request.body as { value: string };
        setSetting(key, String(value));
        return { status: 'ok', key, value };
    });

    // Set multiple settings at once
    fastify.post('/', async (request) => {
        const settings = request.body as Record<string, string>;
        setSettings(settings);
        return { status: 'ok', count: Object.keys(settings).length };
    });

    // Delete a setting (revert to default)
    fastify.delete('/:key', async (request) => {
        const { key } = request.params as { key: string };
        deleteSetting(key);
        return { status: 'ok', key };
    });

    // Reset all settings
    fastify.delete('/', async () => {
        resetAllSettings();
        return { status: 'ok', message: 'All settings reset to defaults' };
    });

    // Reset settings by prefix (e.g., reset all reader settings)
    fastify.delete('/prefix/:prefix', async (request) => {
        const { prefix } = request.params as { prefix: string };
        resetSettingsByPrefix(`${prefix}.`);
        return { status: 'ok', prefix };
    });

    // ============ Convenience Endpoints ============

    // Get reader settings
    fastify.get('/reader', async () => {
        return getSettingsByPrefix('reader.');
    });

    // Set reader settings
    fastify.post('/reader', async (request) => {
        const body = request.body as Record<string, string>;
        const settings: Record<string, string> = {};
        for (const [key, value] of Object.entries(body)) {
            settings[`reader.${key}`] = String(value);
        }
        setSettings(settings);
        return { status: 'ok', settings };
    });

    // Get storage settings
    fastify.get('/storage', async () => {
        return getSettingsByPrefix('storage.');
    });

    // Set storage settings
    fastify.post('/storage', async (request) => {
        const body = request.body as Record<string, string>;
        const settings: Record<string, string> = {};
        for (const [key, value] of Object.entries(body)) {
            settings[`storage.${key}`] = String(value);
        }
        setSettings(settings);
        return { status: 'ok', settings };
    });

    // Get appearance settings
    fastify.get('/appearance', async () => {
        return getSettingsByPrefix('appearance.');
    });

    // Set appearance settings
    fastify.post('/appearance', async (request) => {
        const body = request.body as Record<string, string>;
        const settings: Record<string, string> = {};
        for (const [key, value] of Object.entries(body)) {
            settings[`appearance.${key}`] = String(value);
        }
        setSettings(settings);
        return { status: 'ok', settings };
    });

    // Get library settings
    fastify.get('/library', async () => {
        return getSettingsByPrefix('library.');
    });

    // Get download settings
    fastify.get('/download', async () => {
        return getSettingsByPrefix('download.');
    });

    // Get update settings
    fastify.get('/updates', async () => {
        return getSettingsByPrefix('updates.');
    });
}
