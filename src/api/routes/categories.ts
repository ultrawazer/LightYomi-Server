import { FastifyInstance } from 'fastify';
import {
    getCategoriesFromDb,
    createCategory,
    updateCategory,
    deleteCategoryById,
    isCategoryNameDuplicate,
    updateCategoryOrderInDb
} from '@database/queries/CategoryQueries';

export default async function categoryRoutes(fastify: FastifyInstance) {
    // Get all categories
    fastify.get('/', async () => {
        return getCategoriesFromDb();
    });

    // Create Category
    fastify.post('/', async (request, reply) => {
        const { name } = request.body as { name: string };
        if (!name) return reply.code(400).send({ error: 'Name is required' });

        if (isCategoryNameDuplicate(name)) {
            return reply.code(409).send({ error: 'Category already exists' });
        }

        try {
            createCategory(name);
            return { status: 'ok', name };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });

    // Update Category
    fastify.put('/:id', async (request, reply) => {
        const { id } = request.params as { id: string };
        const { name } = request.body as { name: string };

        if (!name) return reply.code(400).send({ error: 'Name is required' });

        try {
            updateCategory(Number(id), name);
            return { status: 'ok' };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });

    // Delete Category
    fastify.delete('/:id', async (request, reply) => {
        const { id } = request.params as { id: string };
        // We need the full category object to check for default/local logic in deleteCategoryById
        // But the query expects object with id/sort. Let's just mock it or fetch it first.
        // Simplified: The query only needs id for the DELETE, but needs sort for the check.

        // Let's fetch it first to be safe
        const categories = getCategoriesFromDb();
        const category = categories.find(c => c.id === Number(id));

        if (!category) return reply.code(404).send({ error: 'Category not found' });

        try {
            deleteCategoryById(category);
            return { status: 'ok' };
        } catch (e: any) {
            // showToast uses UI on RN, here we catch it.
            // But wait, the query uses showToast? I should check if that breaks the server.
            // It imports showToast from utils/showToast.
            return reply.code(500).send({ error: e.message || 'Failed to delete' });
        }
    });

    // Get categories for a specific novel
    fastify.get('/novel/:novelId', async (request) => {
        const { novelId } = request.params as { novelId: string };
        const { getNovelCategories } = await import('@database/queries/CategoryQueries');
        return getNovelCategories(Number(novelId));
    });

    // Add novel to category
    fastify.post('/:id/novels', async (request, reply) => {
        const { id } = request.params as { id: string };
        const { novelId } = request.body as { novelId: number };
        const { insertNovelCategory } = await import('@database/queries/CategoryQueries');

        try {
            insertNovelCategory(novelId, Number(id));
            return { status: 'ok' };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });

    // Remove novel from category
    fastify.delete('/:id/novels/:novelId', async (request, reply) => {
        const { id, novelId } = request.params as { id: string, novelId: string };
        const { deleteNovelCategory } = await import('@database/queries/CategoryQueries');

        try {
            deleteNovelCategory(Number(novelId), Number(id));
            return { status: 'ok' };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });
}
