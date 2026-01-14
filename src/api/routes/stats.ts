import { FastifyInstance } from 'fastify';
import {
    getLibraryStatsFromDb,
    getChaptersTotalCountFromDb,
    getChaptersReadCountFromDb,
    getChaptersUnreadCountFromDb,
    getChaptersDownloadedCountFromDb,
    getNovelGenresFromDb,
    getNovelStatusFromDb
} from '@database/queries/StatsQueries';
import fs from 'fs-extra';
import path from 'path';
import { NOVEL_STORAGE } from '@utils/Storages';

// Helper to get directory size
const getDirSize = async (dirPath: string): Promise<number> => {
    if (!await fs.pathExists(dirPath)) return 0;
    let size = 0;
    const files = await fs.readdir(dirPath);
    for (const file of files) {
        const filePath = path.join(dirPath, file);
        const stat = await fs.stat(filePath);
        if (stat.isDirectory()) {
            size += await getDirSize(filePath);
        } else {
            size += stat.size;
        }
    }
    return size;
};

const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

export default async function statsRoutes(fastify: FastifyInstance) {
    fastify.get('/', async () => {
        const [
            libraryStats,
            chaptersTotal,
            chaptersRead,
            chaptersUnread,
            chaptersDownloaded,
            genres,
            status
        ] = await Promise.all([
            getLibraryStatsFromDb(),
            getChaptersTotalCountFromDb(),
            getChaptersReadCountFromDb(),
            getChaptersUnreadCountFromDb(),
            getChaptersDownloadedCountFromDb(),
            getNovelGenresFromDb(),
            getNovelStatusFromDb()
        ]);

        return {
            ...libraryStats,
            ...chaptersTotal,
            ...chaptersRead,
            ...chaptersUnread,
            ...chaptersDownloaded,
            ...genres,
            ...status
        };
    });

    // Storage stats endpoint
    fastify.get('/storage', async () => {
        try {
            const used = await getDirSize(NOVEL_STORAGE);
            const stats = await getChaptersDownloadedCountFromDb();
            const libraryStats = await getLibraryStatsFromDb();

            return {
                used: formatBytes(used),
                free: 'N/A',
                total: 'N/A',
                novelCount: (libraryStats as any).novelsCount || 0,
                chapterCount: (stats as any).chaptersDownloaded || 0,
            };
        } catch (e) {
            return {
                used: '0 B',
                free: 'N/A',
                total: 'N/A',
                novelCount: 0,
                chapterCount: 0,
            };
        }
    });
}
