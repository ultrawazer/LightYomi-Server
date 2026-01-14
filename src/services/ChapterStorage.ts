/**
 * ChapterStorage Service
 * 
 * Handles chapter content storage with:
 * - Dual mode: file-based or database storage (configurable)
 * - Multiple formats: TXT, Markdown (MD), HTML
 * - Content sanitization (strip ads/scripts)
 * - Format conversion utilities
 */

import * as cheerio from 'cheerio';
import fs from 'fs-extra';
import path from 'path';
import { db } from '@database/db';
import { getSetting } from '@database/queries/SettingsQueries';
import { NOVEL_STORAGE } from '@utils/Storages';

export type ChapterFormat = 'txt' | 'md' | 'html';
export type StorageMode = 'file' | 'database';

export interface ChapterContent {
    content: string;
    format: ChapterFormat;
}

/**
 * Get current storage mode from settings
 */
export const getStorageMode = (): StorageMode => {
    const mode = getSetting('storage.mode');
    return (mode === 'database' ? 'database' : 'file') as StorageMode;
};

/**
 * Get default storage format from settings
 */
export const getDefaultFormat = (): ChapterFormat => {
    const format = getSetting('storage.defaultFormat');
    if (format === 'txt' || format === 'md' || format === 'html') {
        return format;
    }
    return 'html';
};

/**
 * Check if HTML cleaning is enabled
 */
export const shouldCleanHtml = (): boolean => {
    return getSetting('storage.cleanHtml') !== 'false';
};

/**
 * Build file path for chapter
 */
export const getChapterFilePath = (
    pluginId: string,
    novelId: number,
    chapterId: number,
    format: ChapterFormat
): string => {
    return path.join(
        NOVEL_STORAGE,
        pluginId,
        String(novelId),
        'chapters',
        `${chapterId}.${format}`
    );
};

/**
 * Sanitize HTML content (remove ads, scripts, etc.)
 */
export const sanitizeHtml = (html: string): string => {
    const $ = cheerio.load(html);

    // Remove ad containers FIRST (before removing iframes)
    $('div[align="center"]:has(iframe)').remove();
    $('div[style*="width: 300px"]:has(iframe)').remove();
    $('div[style*="width:300px"]:has(iframe)').remove();

    // Remove iframes and scripts
    $('iframe').remove();
    $('script').remove();
    $('noscript').remove();

    // Remove common ad classes
    $('[class*="ads"]').remove();
    $('[class*="advertisement"]').remove();
    $('[id*="ads"]').remove();

    // Remove footer messages
    $('div:contains("If you find any errors")').filter((i, el) =>
        $(el).find('div').length === 0
    ).remove();

    // Get body content
    const bodyHtml = $('body').html();
    return bodyHtml || html;
};

/**
 * Convert HTML to plain text
 */
export const htmlToText = (html: string): string => {
    const $ = cheerio.load(html);

    // Remove elements that shouldn't be in text
    $('script, style, iframe, noscript').remove();

    // Convert paragraphs to text with double newlines
    $('p').each((_, el) => {
        $(el).append('\n\n');
    });

    // Convert line breaks
    $('br').replaceWith('\n');

    // Get text and clean up
    let text = $('body').text() || $.text();

    // Clean up whitespace
    text = text
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    return text;
};

/**
 * Convert HTML to Markdown
 */
export const htmlToMarkdown = (html: string): string => {
    const $ = cheerio.load(html);

    // Remove unwanted elements
    $('script, style, iframe, noscript').remove();

    // Convert headings
    $('h1').each((_, el) => {
        $(el).replaceWith(`# ${$(el).text()}\n\n`);
    });
    $('h2').each((_, el) => {
        $(el).replaceWith(`## ${$(el).text()}\n\n`);
    });
    $('h3').each((_, el) => {
        $(el).replaceWith(`### ${$(el).text()}\n\n`);
    });

    // Convert bold and italic
    $('b, strong').each((_, el) => {
        $(el).replaceWith(`**${$(el).text()}**`);
    });
    $('i, em').each((_, el) => {
        $(el).replaceWith(`*${$(el).text()}*`);
    });

    // Convert paragraphs
    $('p').each((_, el) => {
        $(el).append('\n\n');
    });

    // Convert line breaks
    $('br').replaceWith('\n');

    // Get text
    let md = $('body').text() || $.text();

    // Clean up whitespace
    md = md
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    return md;
};

/**
 * Convert content between formats
 */
export const convertFormat = (
    content: string,
    fromFormat: ChapterFormat,
    toFormat: ChapterFormat
): string => {
    if (fromFormat === toFormat) return content;

    // Handle conversions
    if (fromFormat === 'html') {
        if (toFormat === 'txt') return htmlToText(content);
        if (toFormat === 'md') return htmlToMarkdown(content);
    }

    // For txt/md to other formats, minimal conversion
    if (fromFormat === 'txt') {
        if (toFormat === 'html') return `<div>${content.replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>')}</div>`;
        if (toFormat === 'md') return content;
    }

    if (fromFormat === 'md') {
        if (toFormat === 'html') return `<div>${content.replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>')}</div>`;
        if (toFormat === 'txt') return content.replace(/[*#_]/g, '');
    }

    return content;
};

/**
 * Save chapter content
 */
export const saveChapterContent = async (
    pluginId: string,
    novelId: number,
    chapterId: number,
    html: string,
    format?: ChapterFormat
): Promise<void> => {
    const storageMode = getStorageMode();
    const targetFormat = format || getDefaultFormat();
    const cleanHtml = shouldCleanHtml();

    // Sanitize if needed
    let processedHtml = cleanHtml ? sanitizeHtml(html) : html;

    // Convert to target format
    let content = processedHtml;
    if (targetFormat !== 'html') {
        content = convertFormat(processedHtml, 'html', targetFormat);
    }

    if (storageMode === 'database') {
        // Store in database
        db.runSync(
            `UPDATE Chapter SET content = ?, contentFormat = ? WHERE id = ?`,
            content, targetFormat, chapterId
        );
    } else {
        // Store as file
        const filePath = getChapterFilePath(pluginId, novelId, chapterId, targetFormat);
        await fs.ensureDir(path.dirname(filePath));
        await fs.writeFile(filePath, content, 'utf-8');

        // Also save the original HTML for future format conversion
        if (targetFormat !== 'html') {
            const htmlPath = getChapterFilePath(pluginId, novelId, chapterId, 'html');
            await fs.writeFile(htmlPath, processedHtml, 'utf-8');
        }
    }
};

/**
 * Load chapter content
 */
export const loadChapterContent = async (
    pluginId: string,
    novelId: number,
    chapterId: number,
    preferredFormat?: ChapterFormat
): Promise<ChapterContent | null> => {
    const storageMode = getStorageMode();
    const format = preferredFormat || getDefaultFormat();

    if (storageMode === 'database') {
        // Load from database
        const result = db.getFirstSync<{ content: string; contentFormat: string }>(
            `SELECT content, contentFormat FROM Chapter WHERE id = ?`,
            chapterId
        );

        if (result?.content) {
            let content = result.content;
            const storedFormat = result.contentFormat as ChapterFormat || 'html';

            // Convert if needed
            if (storedFormat !== format) {
                content = convertFormat(content, storedFormat, format);
            }

            return { content, format };
        }
    } else {
        // Load from file
        const filePath = getChapterFilePath(pluginId, novelId, chapterId, format);

        if (await fs.pathExists(filePath)) {
            const content = await fs.readFile(filePath, 'utf-8');
            return { content, format };
        }

        // Try other formats
        const formats: ChapterFormat[] = ['html', 'txt', 'md'];
        for (const f of formats) {
            if (f === format) continue;
            const altPath = getChapterFilePath(pluginId, novelId, chapterId, f);
            if (await fs.pathExists(altPath)) {
                let content = await fs.readFile(altPath, 'utf-8');
                if (f !== format) {
                    content = convertFormat(content, f, format);
                }
                return { content, format };
            }
        }

        // Legacy: check old index.html location
        const legacyPath = path.join(NOVEL_STORAGE, pluginId, String(novelId), String(chapterId), 'index.html');
        if (await fs.pathExists(legacyPath)) {
            let content = await fs.readFile(legacyPath, 'utf-8');
            content = sanitizeHtml(content);
            if (format !== 'html') {
                content = convertFormat(content, 'html', format);
            }
            return { content, format };
        }
    }

    return null;
};

/**
 * Delete chapter content
 */
export const deleteChapterContent = async (
    pluginId: string,
    novelId: number,
    chapterId: number
): Promise<void> => {
    const storageMode = getStorageMode();

    if (storageMode === 'database') {
        db.runSync(
            `UPDATE Chapter SET content = NULL, contentFormat = NULL WHERE id = ?`,
            chapterId
        );
    } else {
        // Delete all format files
        const formats: ChapterFormat[] = ['txt', 'md', 'html'];
        for (const format of formats) {
            const filePath = getChapterFilePath(pluginId, novelId, chapterId, format);
            if (await fs.pathExists(filePath)) {
                await fs.remove(filePath);
            }
        }

        // Also remove legacy folder
        const legacyDir = path.join(NOVEL_STORAGE, pluginId, String(novelId), String(chapterId));
        if (await fs.pathExists(legacyDir)) {
            await fs.remove(legacyDir);
        }
    }
};

/**
 * Check if chapter content exists
 */
export const chapterContentExists = async (
    pluginId: string,
    novelId: number,
    chapterId: number
): Promise<boolean> => {
    const storageMode = getStorageMode();

    if (storageMode === 'database') {
        const result = db.getFirstSync<{ content: string }>(
            `SELECT content FROM Chapter WHERE id = ?`,
            chapterId
        );
        return !!result?.content;
    } else {
        const formats: ChapterFormat[] = ['txt', 'md', 'html'];
        for (const format of formats) {
            const filePath = getChapterFilePath(pluginId, novelId, chapterId, format);
            if (await fs.pathExists(filePath)) {
                return true;
            }
        }

        // Check legacy location
        const legacyPath = path.join(NOVEL_STORAGE, pluginId, String(novelId), String(chapterId), 'index.html');
        return await fs.pathExists(legacyPath);
    }
};
