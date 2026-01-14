import { FastifyInstance } from 'fastify';
import { getNovelByPath, getNovelById } from '@database/queries/NovelQueries';
import { getNovelChapters, getChapter, markChapterRead, markChapterUnread, getChapterFromPath, deleteChapters } from '@database/queries/ChapterQueries';
import { fetchNovel, fetchChapters, fetchChapter } from '@services/plugin/fetch';
import { getPlugin } from '@plugins/pluginManager';
import { NOVEL_STORAGE } from '@utils/Storages';
import NativeFile from '@specs/NativeFile';
import * as cheerio from 'cheerio';

export default async function novelRoutes(fastify: FastifyInstance) {
    // Get novel details (try DB first, then fetch)
    fastify.get('/', async (request) => {
        const { path, pluginId, id } = request.query as any;

        if (id) {
            const novel = await getNovelById(Number(id));
            if (novel) return novel;
            throw new Error('Novel not found');
        }

        if (!path || !pluginId) throw new Error('Missing path or pluginId');

        let novel = await getNovelByPath(path, pluginId);
        if (!novel) {
            const sourceNovel = await fetchNovel(pluginId, path);
            // Construct NovelInfo from SourceNovel
            novel = {
                ...sourceNovel,
                pluginId,
                inLibrary: false,
                isLocal: false,
                // Add any other missing fields with defaults
                path: sourceNovel.path,
                name: sourceNovel.name,
                cover: sourceNovel.cover,
                totalPages: sourceNovel.totalPages || 0,
            } as any;
        }
        return novel;
    });

    fastify.get('/:id', async (request) => {
        const { id } = request.params as any;
        const novel = await getNovelById(Number(id));
        if (novel) return novel;
        throw new Error('Novel not found');
    });

    // Get chapters (local or fetch)
    fastify.get('/chapters', async (request) => {
        const { novelId, path, pluginId } = request.query as any;

        if (novelId) {
            return getNovelChapters(Number(novelId));
        }

        if (path && pluginId) {
            // If local novel exists, prefer DB? Or always fetch latest?
            // Usually for browse we fetch latest.
            // But if we have it in library we might want to merge.
            // For now, simple fetch.
            return await fetchChapters(pluginId, path);
        }

        throw new Error('Missing identification');
    });

    // Get Chapter Content
    fastify.get('/chapter', async (request) => {
        const { path, pluginId, chapterId, format } = request.query as any;

        let chapter;

        if (chapterId) {
            chapter = await getChapter(Number(chapterId));
        } else if (path && pluginId) {
            chapter = await getChapterFromPath(pluginId, path);
        }

        if (chapter && chapter.isDownloaded) {
            // Use ChapterStorage service for proper format handling
            const { loadChapterContent } = await import('@services/ChapterStorage');
            const content = await loadChapterContent(
                pluginId || chapter.pluginId,
                chapter.novelId,
                chapter.id,
                format // optional format preference
            );

            if (content) {
                return { ...chapter, content: content.content, format: content.format };
            }
        }

        // Fallback to online fetch
        if (path && pluginId) {
            return await fetchChapter(pluginId, path);
        }

        throw new Error('Chapter not found');
    });

    // Mark read/unread
    fastify.post('/chapter/read', async (request) => {
        const { chapterId } = request.body as any;
        await markChapterRead(chapterId);
        return { status: 'ok' };
    });

    fastify.post('/chapter/unread', async (request) => {
        const { chapterId } = request.body as any;
        await markChapterUnread(chapterId);
        return { status: 'ok' };
    });

    fastify.post('/chapter/delete', async (request) => {
        const { novelId, pluginId, chapters } = request.body as any;
        // Import deleteChapters from queries (need to add import)
        await deleteChapters(pluginId, novelId, chapters);
        return { status: 'ok' };
    });

    // Categories
    fastify.post('/:id/category', async () => {
        // TODO: Implement category assignment logic
        return { status: 'ok' };
    });

    // Trackers
    fastify.post('/:id/tracker', async () => {
        // TODO: Implement tracker logic
        return { status: 'ok' };
    });
}
