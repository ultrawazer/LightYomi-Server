/**
 * WebView API Routes - Puppeteer-based WebView for cookie extraction
 */

import { FastifyInstance } from 'fastify';
import * as puppeteerService from '@services/puppeteerService';

export default async function webviewRoutes(fastify: FastifyInstance) {
    /**
     * Start a new WebView session
     * POST /api/webview/start
     */
    fastify.post('/start', async (request, reply) => {
        const { pluginId, url } = request.body as { pluginId: string; url: string };

        if (!pluginId || !url) {
            return reply.code(400).send({ error: 'Missing pluginId or url' });
        }

        const result = await puppeteerService.startSession(pluginId, url);

        if (result.error) {
            return reply.code(500).send({ error: result.error });
        }

        return { sessionId: result.sessionId };
    });

    /**
     * Get screenshot of current page
     * GET /api/webview/screenshot/:sessionId
     */
    fastify.get('/screenshot/:sessionId', async (request, reply) => {
        const { sessionId } = request.params as { sessionId: string };

        const result = await puppeteerService.getScreenshot(sessionId);

        if (result.error) {
            return reply.code(404).send({ error: result.error });
        }

        return {
            screenshot: result.screenshot,
            url: result.url,
            title: result.title
        };
    });

    /**
     * Send input event (mouse/keyboard)
     * POST /api/webview/input/:sessionId
     */
    fastify.post('/input/:sessionId', async (request, reply) => {
        const { sessionId } = request.params as { sessionId: string };
        const event = request.body as {
            type: 'click' | 'move' | 'scroll' | 'keydown' | 'keyup' | 'type';
            x?: number;
            y?: number;
            deltaX?: number;
            deltaY?: number;
            key?: string;
            text?: string;
        };

        const result = await puppeteerService.sendInput(sessionId, event);

        if (!result.success) {
            return reply.code(400).send({ error: result.error });
        }

        return { success: true };
    });

    /**
     * Navigate to URL
     * POST /api/webview/navigate/:sessionId
     */
    fastify.post('/navigate/:sessionId', async (request, reply) => {
        const { sessionId } = request.params as { sessionId: string };
        const { url } = request.body as { url: string };

        const result = await puppeteerService.navigate(sessionId, url);

        if (!result.success) {
            return reply.code(400).send({ error: result.error });
        }

        return { success: true };
    });

    /**
     * Go back in history
     * POST /api/webview/back/:sessionId
     */
    fastify.post('/back/:sessionId', async (request, reply) => {
        const { sessionId } = request.params as { sessionId: string };

        const result = await puppeteerService.goBack(sessionId);

        if (!result.success) {
            return reply.code(400).send({ error: result.error });
        }

        return { success: true };
    });

    /**
     * Refresh page
     * POST /api/webview/refresh/:sessionId
     */
    fastify.post('/refresh/:sessionId', async (request, reply) => {
        const { sessionId } = request.params as { sessionId: string };

        const result = await puppeteerService.refresh(sessionId);

        if (!result.success) {
            return reply.code(400).send({ error: result.error });
        }

        return { success: true };
    });

    /**
     * Stop session and extract cookies
     * POST /api/webview/stop/:sessionId
     */
    fastify.post('/stop/:sessionId', async (request, reply) => {
        const { sessionId } = request.params as { sessionId: string };

        const result = await puppeteerService.stopSession(sessionId);

        if (result.error) {
            return reply.code(400).send({ error: result.error });
        }

        return {
            success: true,
            cookiesSaved: !!result.cookies
        };
    });

    /**
     * Get list of active sessions
     * GET /api/webview/sessions
     */
    fastify.get('/sessions', async () => {
        return puppeteerService.getActiveSessions();
    });
}
