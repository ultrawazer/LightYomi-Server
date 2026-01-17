import { FastifyInstance } from 'fastify';
import { fetchPlugins, getInstalledPlugins, installPlugin, uninstallPlugin, getPlugin, getPlugins } from '@plugins/pluginManager';
import { fetchPage } from '@services/plugin/fetch';
import { getRepositoriesFromDb, createRepository, deleteRepositoryById, isRepoUrlDuplicated } from '@database/queries/RepositoryQueries';
import { getSetting, setSetting } from '@database/queries/SettingsQueries';
import { setCurrentPluginContext } from '@plugins/helpers/fetch';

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

    // Handle WebView bypass completion - save per-plugin cookie
    fastify.post('/cloudflare-solved', async (request) => {
        const { pluginId, cookie, userAgent } = request.body as {
            pluginId: string;
            cookie?: string;
            userAgent?: string;
        };

        const { setSetting, getSetting } = await import('@database/queries/SettingsQueries');

        // Save cookie for this specific plugin
        if (cookie && pluginId) {
            setSetting(`COOKIE_${pluginId}`, cookie);
        }

        // If User-Agent was provided and current one is empty, save it
        if (userAgent) {
            const currentUA = getSetting('USER_AGENT');
            if (!currentUA) {
                setSetting('USER_AGENT', userAgent);
            }
        }

        return { status: 'ok', pluginId };
    });

    // Get plugin's stored cookie (for debugging)
    fastify.get('/:pluginId/cookie', async (request) => {
        const { pluginId } = request.params as { pluginId: string };
        const { getSetting } = await import('@database/queries/SettingsQueries');
        const cookie = getSetting(`COOKIE_${pluginId}`);
        return { cookie: cookie || null };
    });

    // Get plugin filters
    fastify.get('/:pluginId/filters', async (request, reply) => {
        const { pluginId } = request.params as { pluginId: string };
        const plugin = getPlugin(pluginId);
        if (!plugin) {
            return reply.code(404).send({ error: 'Plugin not found' });
        }
        return { filters: plugin.filters || null };
    });

    // Saved searches management
    fastify.get('/:pluginId/saved-searches', async (request, reply) => {
        const { pluginId } = request.params as { pluginId: string };
        const saved = getSetting(`SAVED_SEARCHES_${pluginId}`);
        try {
            return { searches: saved ? JSON.parse(saved) : {} };
        } catch {
            return { searches: {} };
        }
    });

    fastify.post('/:pluginId/saved-searches', async (request, reply) => {
        const { pluginId } = request.params as { pluginId: string };
        const { name, filters } = request.body as { name: string; filters: any };
        const saved = getSetting(`SAVED_SEARCHES_${pluginId}`);
        let searches: Record<string, any> = {};
        try { searches = saved ? JSON.parse(saved) : {}; } catch { }
        searches[name] = filters;
        setSetting(`SAVED_SEARCHES_${pluginId}`, JSON.stringify(searches));
        return { status: 'ok', searches };
    });

    fastify.delete('/:pluginId/saved-searches/:name', async (request, reply) => {
        const { pluginId, name } = request.params as { pluginId: string; name: string };
        const saved = getSetting(`SAVED_SEARCHES_${pluginId}`);
        let searches: Record<string, any> = {};
        try { searches = saved ? JSON.parse(saved) : {}; } catch { }
        delete searches[name];
        setSetting(`SAVED_SEARCHES_${pluginId}`, JSON.stringify(searches));
        return { status: 'ok', searches };
    });

    // Browse plugin (popular/latest/search)
    fastify.get('/:pluginId/popular', async (request, reply) => {
        try {
            const { pluginId } = request.params as any;
            const { page, filters: filtersJson, showLatestNovels } = request.query as any;
            const plugin = getPlugin(pluginId);
            if (!plugin) {
                return reply.code(404).send({ error: 'Plugin not found' });
            }
            if (!plugin.popularNovels) {
                return reply.code(400).send({ error: 'Plugin does not support popular novels' });
            }

            // Parse filters if provided, otherwise use plugin defaults
            let filters: Record<string, any> | undefined = undefined;
            if (filtersJson) {
                try { filters = JSON.parse(filtersJson); } catch { }
            }

            // If plugin has filters defined but no custom filters provided, use defaults
            if (!filters && plugin.filters) {
                filters = {};
                for (const [key, filter] of Object.entries(plugin.filters)) {
                    filters[key] = { type: (filter as any).type, value: (filter as any).value };
                }
            }

            // Set plugin context for per-plugin cookies
            console.log(`[Source] Setting plugin context to: ${pluginId}`);
            setCurrentPluginContext(pluginId);

            // Pass options to prevent crash on plugins that expect options
            return await plugin.popularNovels(Number(page) || 1, {
                showLatestNovels: showLatestNovels === 'true',
                filters
            });
        } catch (e: any) {
            console.error('[Popular Error]', e.message);
            return reply.code(502).send({
                error: `Could not reach site (${e.message || 'unknown error'})`,
                hint: 'Try opening in WebView'
            });
        }
    });

    fastify.get('/:pluginId/latest', async (request, reply) => {
        try {
            const { pluginId } = request.params as any;
            const { page } = request.query as any;
            const plugin = getPlugin(pluginId);
            if (!plugin) {
                return reply.code(404).send({ error: 'Plugin not found' });
            }
            if (!plugin.parsePage) {
                return reply.code(400).send({ error: 'Plugin does not support latest novels' });
            }
            setCurrentPluginContext(pluginId);
            return await fetchPage(pluginId, '', String(page || 1));
        } catch (e: any) {
            console.error('[Latest Error]', e.message);
            return reply.code(502).send({
                error: `Could not reach site (${e.message || 'unknown error'})`,
                hint: 'Try opening in WebView'
            });
        }
    });

    fastify.get('/:pluginId/search', async (request, reply) => {
        try {
            const { pluginId } = request.params as any;
            const { query, page } = request.query as any;
            console.log(`[Search] pluginId: ${pluginId}, query: ${query}, page: ${page}`);
            const plugin = getPlugin(pluginId);
            if (!plugin) {
                return reply.code(404).send({ error: 'Plugin not found' });
            }
            if (!plugin.searchNovels) {
                return reply.code(400).send({ error: 'Plugin does not support search' });
            }
            setCurrentPluginContext(pluginId);
            const results = await plugin.searchNovels(query, Number(page) || 1);
            console.log(`[Search] Found ${results?.length || 0} results`);
            return results || [];
        } catch (e: any) {
            console.error('[Search Error]', e.message);
            return reply.code(502).send({
                error: `Could not reach site (${e.message || 'unknown error'})`,
                hint: 'Try opening in WebView'
            });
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
