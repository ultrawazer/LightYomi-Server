import { FastifyInstance } from 'fastify';
import {
    getHistoryFromDb,
    insertHistory,
    deleteChapterHistory,
    deleteAllHistory
} from '@database/queries/HistoryQueries';

export default async function historyRoutes(fastify: FastifyInstance) {
    // Get History
    fastify.get('/', async () => {
        return getHistoryFromDb();
    });

    // Update History (Mark as visited/reading now)
    fastify.post('/:chapterId', async (request, reply) => {
        const { chapterId } = request.params as { chapterId: string };
        try {
            await insertHistory(Number(chapterId));
            return { status: 'ok' };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });

    // Delete single chapter from history
    fastify.delete('/:chapterId', async (request, reply) => {
        const { chapterId } = request.params as { chapterId: string };
        try {
            await deleteChapterHistory(Number(chapterId));
            return { status: 'ok' };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });

    // Delete all history
    fastify.delete('/', async (request, reply) => {
        try {
            await deleteAllHistory();
            return { status: 'ok' };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });
}
