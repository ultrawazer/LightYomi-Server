/**
 * Proxy Routes - Additional proxy endpoints
 */

import { FastifyInstance } from 'fastify';
import path from 'path';
import fs from 'fs-extra';

// Cache directory for images
const IMAGE_CACHE_DIR = path.join(process.cwd(), 'data', 'image_cache');

export default async function proxyRoutes(fastify: FastifyInstance) {
    // Get cache stats
    fastify.get('/image-cache/stats', async (request, reply) => {
        try {
            fs.ensureDirSync(IMAGE_CACHE_DIR);
            const files = await fs.readdir(IMAGE_CACHE_DIR);
            let totalSize = 0;
            for (const file of files) {
                const stats = await fs.stat(path.join(IMAGE_CACHE_DIR, file));
                totalSize += stats.size;
            }
            return {
                count: files.length,
                sizeBytes: totalSize,
                sizeMB: (totalSize / (1024 * 1024)).toFixed(2),
            };
        } catch (error: any) {
            return { count: 0, sizeBytes: 0, sizeMB: '0' };
        }
    });
}
