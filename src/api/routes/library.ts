import { FastifyInstance } from 'fastify';
import { getLibraryNovelsFromDb } from '@database/queries/LibraryQueries';
import { updateNovelCategories, switchNovelToLibraryQuery } from '@database/queries/NovelQueries';
import { restoreData } from '@services/backup/utils';
import { unzip } from '@specs/NativeZipArchive';
import { CachesDirectoryPath } from '@specs/NativeFile';
import fs from 'fs-extra';
import path from 'path';

export default async function libraryRoutes(fastify: FastifyInstance) {
    fastify.get('/', async (request, reply) => {
        const { sort, filter, query, downloadedOnly, excludeLocal } = request.query as any;

        // Map frontend sort/filter params to db params if needed
        const novels = getLibraryNovelsFromDb(
            sort,
            filter,
            query ? `%${query}%` : undefined,
            downloadedOnly === 'true',
            excludeLocal === 'true'
        );
        console.log('Library novels fetched:', novels.length, novels);
        return novels;
    });

    // Restore Backup
    fastify.post('/restore', async (request, reply) => {
        const { data } = request.body as any;
        if (!data) return reply.code(400).send({ error: "No data provided" });

        try {
            const buffer = Buffer.from(data, 'base64');
            const zipPath = path.join(CachesDirectoryPath, 'restore.zip');
            const extractPath = path.join(CachesDirectoryPath, 'restore_data');

            // Ensure dirs exist
            fs.ensureDirSync(CachesDirectoryPath);
            fs.ensureDirSync(extractPath);
            fs.emptyDirSync(extractPath); // Clean previous attempts

            fs.writeFileSync(zipPath, buffer);

            await unzip(zipPath, extractPath);
            await restoreData(extractPath);

            // Cleanup
            fs.removeSync(zipPath);
            fs.removeSync(extractPath);

            return { status: 'success' };
        } catch (e: any) {
            console.error('Restore failed:', e);
            return reply.code(500).send({ error: e.message || String(e) });
        }
    });

    fastify.post('/migration', async (request, reply) => {
        // Placeholder for migration trigger
        return { status: 'not-implemented' };
    });

    // Add/Remove from library
    fastify.post('/manage', async (request, reply) => {
        const { novelPath, pluginId } = request.body as any;
        if (!novelPath || !pluginId) {
            return reply.code(400).send({ error: 'Missing novelPath or pluginId' });
        }

        const novel = await switchNovelToLibraryQuery(novelPath, pluginId);
        return novel;
    });

    // Trigger library update
    fastify.post('/update', async (request, reply) => {
        // TODO: Implement actual library update via ServiceManager
        console.log('Library update triggered');
        return { status: 'started', message: 'Library update started in background' };
    });

    // Import from LnReader mobile backup (JSON format)
    fastify.post('/import-mobile', async (request, reply) => {
        const backup = request.body as any;

        if (!backup) {
            return reply.code(400).send({ error: 'No backup data provided' });
        }

        try {
            // Handle LnReader mobile backup format
            // Mobile format typically has: novels, chapters, history, settings
            const novels = backup.novels || backup.library || [];
            let importedCount = 0;

            for (const novel of novels) {
                try {
                    // Try to add to library
                    if (novel.path && novel.pluginId) {
                        await switchNovelToLibraryQuery(novel.path, novel.pluginId);
                        importedCount++;
                    }
                } catch (e) {
                    console.error('Failed to import novel:', novel.name, e);
                }
            }

            return {
                status: 'success',
                imported: importedCount,
                total: novels.length
            };
        } catch (e: any) {
            console.error('Mobile import failed:', e);
            return reply.code(500).send({ error: e.message || String(e) });
        }
    });
}
