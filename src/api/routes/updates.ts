import { FastifyInstance } from 'fastify';
import { getUpdatedOverviewFromDb, getDetailedUpdatesFromDb, clearUpdates } from '@database/queries/ChapterQueries';
import ServiceManager from '@services/ServiceManager';

export default async function updatesRoutes(fastify: FastifyInstance) {
    // Get Updates (Overview or Detailed)
    fastify.get('/', async (request) => {
        const { novelId, detailed } = request.query as any;

        if (novelId && detailed === 'true') {
            return await getDetailedUpdatesFromDb(Number(novelId));
        }

        return await getUpdatedOverviewFromDb();
    });

    // Trigger Library Update
    fastify.post('/', async (request, reply) => {
        const { categoryId } = request.body as any || {};
        try {
            ServiceManager.manager.addTask({
                name: 'UPDATE_LIBRARY',
                data: categoryId ? { categoryId } : undefined
            });
            return { status: 'started' };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });

    // Clear all updates (mark seen)
    fastify.delete('/', async (request, reply) => {
        try {
            // clearUpdates() typically NULLs updatedTime
            await clearUpdates();
            return { status: 'ok' };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });
}
