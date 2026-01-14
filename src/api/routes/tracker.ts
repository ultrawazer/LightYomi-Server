import { FastifyInstance } from 'fastify';
import { getAuthUrl as getMalAuthUrl, exchangeCode as exchangeMalCode, myAnimeListTracker } from '@services/Trackers/myAnimeList';
import { getAuthUrl as getAniListAuthUrl, getUserMeta as getAniListUserMeta, aniListTracker } from '@services/Trackers/aniList';
import { myAnimeListTracker as malService } from '@services/Trackers/myAnimeList';
import { aniListTracker as alService } from '@services/Trackers/aniList';

// Simplify tracker access
const trackers: Record<string, any> = {
    'MyAnimeList': { service: malService, getAuthUrl: getMalAuthUrl, exchange: exchangeMalCode },
    'AniList': { service: alService, getAuthUrl: getAniListAuthUrl, getUserMeta: getAniListUserMeta },
};

export default async function trackerRoutes(fastify: FastifyInstance) {
    fastify.get('/:tracker/auth-url', async (request, reply) => {
        const { tracker } = request.params as any;
        const t = trackers[tracker];
        if (!t || !t.getAuthUrl) return reply.code(400).send({ error: 'Unknown tracker or auth not supported' });

        const res = t.getAuthUrl();
        // If it returns object with challenge, we might need to store it or send it back?
        // MAL needs challenge for exchange.
        return res;
    });

    fastify.post('/:tracker/callback', async (request, reply) => {
        const { tracker } = request.params as any;
        const { code, challenge, accessToken } = request.body as any;
        const t = trackers[tracker];

        if (tracker === 'MyAnimeList') {
            const auth = await t.exchange(code, challenge);
            return auth;
        } else if (tracker === 'AniList') {
            if (!accessToken) throw new Error('Missing access token');
            const meta = await t.getUserMeta(accessToken);
            return { accessToken, meta, expiresAt: new Date(Date.now() + 3600 * 1000 * 24 * 365) }; // Mock expiry? Or query it if needed. aniList.ts logic had it.
        }
    });

    // Proxy search/list calls using the auth token provided in header?
    // Client should send Authorization: Bearer <token-json>?
    // Or we store tokens in MMKV/DB and user just says "use my MAL account"?
    // Usually client stores token and sends it.

    // We'll assume client sends the full 'AuthenticationResult' object in a header or body?
    // Or just accessToken?
    // The trackers `handleSearch` takes `AuthenticationResult` which mimics the object returned by auth.
    // So client should send that json.

    fastify.post('/:tracker/search', async (request, reply) => {
        const { tracker } = request.params as any;
        const { query, auth } = request.body as any;
        const t = trackers[tracker];
        if (!t) return reply.code(404).send({ error: 'Tracker not found' });

        return await t.service.handleSearch(query, auth);
    });

    // Get connection status for all trackers
    fastify.get('/status', async (_request, _reply) => {
        // In a real implementation, this would check stored OAuth tokens
        // For now, return placeholder status
        return {
            mal: {
                connected: false,
                username: null,
            },
            anilist: {
                connected: false,
                username: null,
            },
        };
    });

    // Disconnect a tracker
    fastify.post('/:tracker/disconnect', async (request, reply) => {
        const { tracker } = request.params as any;

        // In a real implementation, this would clear stored OAuth tokens
        console.log(`Disconnecting from ${tracker}`);

        return { status: 'disconnected', tracker };
    });
}
