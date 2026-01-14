import { FastifyInstance } from 'fastify';
import { fetchPlugins, getInstalledPlugins, installPlugin, uninstallPlugin, getPlugin, getPlugins } from '@plugins/pluginManager';
import { fetchPage } from '@services/plugin/fetch';
import { getRepositoriesFromDb, createRepository, deleteRepositoryById, isRepoUrlDuplicated } from '@database/queries/RepositoryQueries';

export default async function sourceRoutes(fastify: FastifyInstance) {
    // --- Repository Management ---

    // Get all repositories
    fastify.get('/repos', async () => {
        return getRepositoriesFromDb();
    });

    // Add new repository
    fastify.post('/repos', async (request, reply) => {
        const { url } = request.body as { url: string };
        if (!url) return reply.code(400).send({ error: 'URL is required' });

        if (isRepoUrlDuplicated(url)) {
            return reply.code(409).send({ error: 'Repository already exists' });
        }

        try {
            createRepository(url);
            return { status: 'ok', url };
        } catch (e: any) {
            return reply.code(500).send({ error: e.message });
        }
    });

    // Delete repository
    fastify.delete('/repos/:id', async (request, reply) => {
        const { id } = request.params as { id: string };
        deleteRepositoryById(Number(id));
        return { status: 'ok' };
    });


    // --- Plugin Management ---

    // Get all available plugins from repos
    fastify.get('/available', async () => {
        return await fetchPlugins();
    });

    // Get installed plugins
    fastify.get('/installed', async () => {
        return getInstalledPlugins();
    });

    // Install/Update plugin
    fastify.post('/install', async (request, reply) => {
        const pluginItem = request.body as any;
        const result = await installPlugin(pluginItem);
        return result ? { status: 'ok', plugin: result.id } : { status: 'error' };
    });

    // Uninstall plugin
    fastify.post('/uninstall', async (request, reply) => {
        const pluginItem = request.body as any;
        await uninstallPlugin(pluginItem);
        return { status: 'ok' };
    });

    // Browse plugin (popular/latest/search)
    fastify.get('/:pluginId/popular', async (request) => {
        const { pluginId } = request.params as any;
        const { page } = request.query as any;
        const plugin = getPlugin(pluginId);
        if (!plugin || !plugin.popularNovels) throw new Error('Plugin does not support popular novels');
        return await plugin.popularNovels(Number(page) || 1);
    });

    fastify.get('/:pluginId/latest', async (request) => {
        const { pluginId } = request.params as any;
        const { page } = request.query as any;
        const plugin = getPlugin(pluginId);
        if (!plugin || !plugin.parsePage) throw new Error('Plugin does not support latest novels');
        return await fetchPage(pluginId, '', String(page || 1));
    });

    fastify.get('/:pluginId/search', async (request, reply) => {
        try {
            const { pluginId } = request.params as any;
            const { query, page } = request.query as any;
            console.log(`[Search] pluginId: ${pluginId}, query: ${query}, page: ${page}`);
            const plugin = getPlugin(pluginId);
            if (!plugin || !plugin.searchNovels) throw new Error('Plugin does not support search');
            const results = await plugin.searchNovels(query, Number(page) || 1);
            console.log(`[Search] Found ${results.length} results`);
            return results;
        } catch (e: any) {
            console.error('[Search Error]', e);
            if (e.name === 'CloudflareError') {
                return reply.code(503).send({ error: `Cloudflare bypass failed: ${e.reason || 'Unknown error'}` });
            }
            return reply.code(500).send({ error: e.message });
        }
    });

    // Global search across all installed plugins
    fastify.get('/search', async (request, reply) => {
        const { query } = request.query as { query?: string };
        if (!query) return reply.code(400).send({ error: 'Missing query parameter' });

        const plugins = getPlugins();
        const results: { pluginId: string; pluginName: string; novels: any[] }[] = [];

        // Search in parallel with timeout
        const searchPromises = Object.values(plugins).map(async (plugin: any) => {
            if (!plugin.searchNovels) return null;

            try {
                const novels = await Promise.race([
                    plugin.searchNovels(query, 1),
                    new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 10000))
                ]);

                if (Array.isArray(novels) && novels.length > 0) {
                    return {
                        pluginId: plugin.id,
                        pluginName: plugin.name,
                        novels: novels.slice(0, 10), // Limit to first 10 results per source
                    };
                }
            } catch (e: any) {
                console.log(`[GlobalSearch] ${plugin.id} failed:`, e.message);
            }
            return null;
        });

        const settled = await Promise.allSettled(searchPromises);
        for (const result of settled) {
            if (result.status === 'fulfilled' && result.value) {
                results.push(result.value);
            }
        }

        console.log(`[GlobalSearch] Found results from ${results.length} sources`);
        return results;
    });
}
