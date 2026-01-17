import './aliases';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import staticFiles from '@fastify/static';
import path from 'path';
/// <reference path="./global.d.ts" />
import fs from 'fs-extra';
import sharp from 'sharp';

// Set global variables
(global as any).__DEV__ = process.env.NODE_ENV !== 'production';


// Initialize DB
import { initializeDatabase } from '@database/db';

const fastify = Fastify({ logger: true });

// Register CORS
fastify.register(cors, {
    origin: '*', // Allow all for now (dev)
});

// Serve Static Files (WebUI) - only if folder exists
const webDistPath = path.join(__dirname, '../../web/dist');
if (fs.existsSync(webDistPath)) {
    fastify.register(staticFiles, {
        root: webDistPath,
        prefix: '/',
    });
    console.log('Serving static WebUI from:', webDistPath);
} else {
    console.log('Note: WebUI folder not found at', webDistPath, '- running API only mode');
}

// Image Proxy with Caching
import crypto from 'crypto';

const IMAGE_CACHE_DIR = path.join(process.cwd(), 'data', 'image_cache');
fs.ensureDirSync(IMAGE_CACHE_DIR);

const getImageCacheKey = (url: string): string => {
    const hash = crypto.createHash('md5').update(url).digest('hex');
    try {
        const ext = path.extname(new URL(url).pathname) || '.jpg';
        return hash + ext;
    } catch {
        return hash + '.jpg';
    }
};

fastify.get('/api/image-proxy', async (request, reply) => {
    const { url, width } = request.query as any;
    if (!url) return reply.code(400).send("Missing url");

    // Parse width for resizing (optional)
    const targetWidth = width ? parseInt(width, 10) : undefined;

    try {
        // Include width in cache key for different sizes
        const widthSuffix = targetWidth ? `_w${targetWidth}` : '';
        const baseKey = getImageCacheKey(url);
        const cacheKey = baseKey.replace(/\.([^.]+)$/, `${widthSuffix}.$1`);
        const cachePath = path.join(IMAGE_CACHE_DIR, cacheKey);

        // Check cache (7 days)
        if (fs.existsSync(cachePath)) {
            const stats = fs.statSync(cachePath);
            if (Date.now() - stats.mtimeMs < 7 * 24 * 60 * 60 * 1000) {
                const buffer = fs.readFileSync(cachePath);
                const ext = path.extname(cachePath).toLowerCase();
                const mimeTypes: Record<string, string> = {
                    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
                    '.png': 'image/png', '.gif': 'image/gif',
                    '.webp': 'image/webp', '.svg': 'image/svg+xml',
                };
                reply.header("Content-Type", mimeTypes[ext] || 'image/jpeg');
                reply.header("Cache-Control", "public, max-age=604800");
                return reply.send(buffer);
            }
        }

        // Fetch from source
        const response = await fetch(url, {
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                "Referer": new URL(url).origin,
                "Accept": "image/webp,image/apng,image/*,*/*;q=0.8"
            }
        });
        const arrayBuffer = await response.arrayBuffer();
        let buffer = Buffer.from(arrayBuffer);

        // Resize if width specified (maintain aspect ratio)
        if (targetWidth && targetWidth > 0 && targetWidth < 2000) {
            try {
                const resized: any = await sharp(buffer)
                    .resize({ width: targetWidth, withoutEnlargement: true })
                    .jpeg({ quality: 85 })
                    .toBuffer();
                buffer = resized;
            } catch (resizeErr) {
                console.error('Image resize error:', resizeErr);
                // Fall back to original if resize fails
            }
        }

        // Cache to disk
        fs.writeFileSync(cachePath, buffer);

        // Use jpeg for resized, otherwise original content type
        const contentType = targetWidth ? 'image/jpeg' : (response.headers.get("content-type") || 'image/jpeg');
        reply.header("Content-Type", contentType);
        reply.header("Cache-Control", "public, max-age=604800");
        return reply.send(buffer);
    } catch (e) {
        console.error('Image proxy error:', url, e);
        return reply.code(404).send("Image not found");
    }
});

// Clear image cache endpoint
fastify.delete('/api/image-cache', async (request, reply) => {
    try {
        fs.emptyDirSync(IMAGE_CACHE_DIR);
        return { status: 'cleared' };
    } catch (e: any) {
        return reply.code(500).send({ error: e.message });
    }
});

// Serve Local Files
fastify.register(staticFiles, {
    root: path.join(process.cwd(), 'data/files'),
    prefix: '/api/files',
    decorateReply: false
});

// Register API Routes
import libraryRoutes from './api/routes/library';
import sourceRoutes from './api/routes/source';
import novelRoutes from './api/routes/novel';

import settingsRoutes from './api/routes/settings';
import trackerRoutes from './api/routes/tracker';
import categoryRoutes from './api/routes/categories';
import historyRoutes from './api/routes/history';
import updatesRoutes from './api/routes/updates';
import queueRoutes from './api/routes/queue';
import statsRoutes from './api/routes/stats';
import proxyRoutes from './api/routes/proxy';
import webviewRoutes from './api/routes/webview';

fastify.register(libraryRoutes, { prefix: '/api/library' });
fastify.register(sourceRoutes, { prefix: '/api/source' });
fastify.register(novelRoutes, { prefix: '/api/novel' });
fastify.register(settingsRoutes, { prefix: '/api/settings' });
fastify.register(trackerRoutes, { prefix: '/api/tracker' });
fastify.register(categoryRoutes, { prefix: '/api/categories' });
fastify.register(historyRoutes, { prefix: '/api/history' });
fastify.register(updatesRoutes, { prefix: '/api/updates' });
fastify.register(queueRoutes, { prefix: '/api/queue' });
fastify.register(statsRoutes, { prefix: '/api/stats' });
fastify.register(proxyRoutes, { prefix: '/api/proxy' });
fastify.register(webviewRoutes, { prefix: '/api/webview' });

// Health Check
fastify.get('/api/health', async () => {
    return { status: 'ok', platform: 'docker-node' };
});

const start = async () => {
    try {
        // Ensure data dirs exist
        fs.ensureDirSync(path.join(process.cwd(), 'data'));
        fs.ensureDirSync(path.join(process.cwd(), 'data/files'));
        fs.ensureDirSync(path.join(process.cwd(), 'data/files/Novels'));

        // Init DB (This triggers our expo-sqlite shim)
        console.log('Initializing Database...');
        initializeDatabase();
        console.log('Database Initialized.');

        // Start Fastify server
        await fastify.listen({ port: 3000, host: '0.0.0.0' });
        console.log('Server running on http://localhost:3000');

        // Initialize WebSocket on the underlying HTTP server
        const { wsService } = await import('./services/WebSocketService');
        wsService.init(fastify.server);
        console.log('WebSocket server running on ws://localhost:3000/ws');
    } catch (err) {
        fastify.log.error(err);
        process.exit(1);
    }
};

start();
