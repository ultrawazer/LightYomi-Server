import { FastifyInstance } from 'fastify';
import ServiceManager from '@services/ServiceManager';
import { getMMKVObject } from '@utils/mmkv/mmkv';

export default async function queueRoutes(fastify: FastifyInstance) {
    // Get Queue
    fastify.get('/', async () => {
        // We can access directly via ServiceManager or MMKV
        // ServiceManager.manager.getTaskList() reads from MMKV
        return ServiceManager.manager.getTaskList();
    });

    // Start Download
    fastify.post('/download', async (request, reply) => {
        const { novelId, chapters } = request.body as { novelId: number, chapters: any[] };

        if (!chapters || !chapters.length) return reply.code(400).send({ error: 'No chapters provided' });

        // We need novel name for the task display?
        // Ideally we fetch it or pass it.
        // Let's rely on ServiceManager or just pass a placeholder if novel query is expensive?
        // Or fetch it quickly. 
        // Let's assume frontend passes necessary info or we fetch minimal.
        // For downloads, we just need ID usually.
        // But ServiceManager display uses `data.novelName`?

        try {
            // Queue tasks
            chapters.forEach(chapter => {
                ServiceManager.manager.addTask({
                    name: 'DOWNLOAD_CHAPTER',
                    data: {
                        chapterId: chapter.id,
                        novelName: 'Novel ' + novelId, // Placeholder or fetch?
                        chapterName: chapter.name
                    }
                });
            });
            return { status: 'queued', count: chapters.length };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });

    // Cancel Task
    fastify.delete('/:id', async (request) => {
        const { id } = request.params as any;
        // Basic implementation to stop a specific task if supported
        // ServiceManager might just support "stop all" or we need to implement removeTask
        // Check ServiceManager.ts content.
        return { status: 'not_implemented_yet' };
    });

    // Clear All / Stop All
    fastify.delete('/', async () => {
        ServiceManager.manager.stop();
        return { status: 'cleared' };
    });
}
