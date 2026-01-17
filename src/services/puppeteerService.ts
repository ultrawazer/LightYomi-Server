/**
 * PuppeteerService - Manages headless browser sessions for WebView bypass
 * 
 * Features:
 * - Launch browser sessions per plugin
 * - Stream screenshots
 * - Forward mouse/keyboard events
 * - Extract cookies on session close
 * - Uses stealth plugin to avoid bot detection
 */

import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import type { Browser, Page, KeyInput, Cookie } from 'puppeteer';
import { getSetting, setSetting } from '@database/queries/SettingsQueries';
import { getUserAgent } from '@hooks/persisted/useUserAgent';

// Apply stealth plugin to avoid bot detection
puppeteer.use(StealthPlugin());

interface WebViewSession {
    id: string;
    pluginId: string;
    browser: Browser;
    page: Page;
    url: string;
    createdAt: Date;
}

// Active sessions map
const sessions = new Map<string, WebViewSession>();

// Generate unique session ID
function generateSessionId(): string {
    return `wv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Start a new WebView session
 */
export async function startSession(pluginId: string, url: string): Promise<{
    sessionId: string;
    error?: string;
}> {
    try {
        // Find Chrome executable path on Windows
        const chromePaths = [
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
            process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
        ];

        let executablePath: string | undefined;
        const fs = await import('fs');
        for (const p of chromePaths) {
            if (fs.existsSync(p)) {
                executablePath = p;
                break;
            }
        }

        console.log(`[PuppeteerService] Using Chrome: ${executablePath || 'bundled Chromium'}`);

        // Launch browser with stealth plugin and system Chrome if available
        const browser = await puppeteer.launch({
            headless: true, // Headless mode with anti-detection features
            executablePath, // Use system Chrome if found
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-accelerated-2d-canvas',
                '--disable-gpu',
                '--window-size=1024,768',
                '--disable-blink-features=AutomationControlled',
                '--disable-extensions',
                '--disable-plugins-discovery',
                '--disable-default-apps',
                '--no-first-run',
                '--no-default-browser-check',
            ],
            defaultViewport: {
                width: 1024,
                height: 768
            },
            ignoreDefaultArgs: ['--enable-automation'], // Remove automation flag
        });

        const page = await browser.newPage();

        // Set user agent
        const userAgent = getUserAgent() || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
        await page.setUserAgent(userAgent);

        // Load existing cookies for this plugin if any
        const existingCookies = getSetting(`COOKIE_${pluginId}`);
        if (existingCookies) {
            try {
                // Parse cookie string into cookie objects
                const cookieStrings = existingCookies.split('; ');
                const cookies: Cookie[] = [];
                const urlObj = new URL(url);

                for (const cs of cookieStrings) {
                    const [name, ...valueParts] = cs.split('=');
                    if (name) {
                        cookies.push({
                            name: name.trim(),
                            value: valueParts.join('='),
                            domain: urlObj.hostname,
                            path: '/',
                        } as Cookie);
                    }
                }

                if (cookies.length > 0) {
                    await page.setCookie(...cookies);
                }
            } catch (e) {
                console.error('[PuppeteerService] Failed to parse existing cookies:', e);
            }
        }

        // Navigate to URL
        await page.goto(url, {
            waitUntil: 'networkidle2',
            timeout: 30000
        });

        const sessionId = generateSessionId();
        const session: WebViewSession = {
            id: sessionId,
            pluginId,
            browser,
            page,
            url,
            createdAt: new Date()
        };

        sessions.set(sessionId, session);
        console.log(`[PuppeteerService] Started session ${sessionId} for plugin ${pluginId}`);

        return { sessionId };
    } catch (error: any) {
        console.error('[PuppeteerService] Failed to start session:', error);
        return { sessionId: '', error: error.message || 'Failed to start browser' };
    }
}

/**
 * Get screenshot of current page
 */
export async function getScreenshot(sessionId: string): Promise<{
    screenshot?: string; // Base64 encoded
    url?: string;
    title?: string;
    error?: string;
}> {
    const session = sessions.get(sessionId);
    if (!session) {
        return { error: 'Session not found' };
    }

    try {
        const screenshot = await session.page.screenshot({
            type: 'jpeg',
            quality: 70,
            encoding: 'base64'
        });

        const url = session.page.url();
        const title = await session.page.title();

        return {
            screenshot: screenshot as string,
            url,
            title
        };
    } catch (error: any) {
        return { error: error.message || 'Failed to capture screenshot' };
    }
}

/**
 * Send mouse/keyboard input to page
 */
export async function sendInput(sessionId: string, event: {
    type: 'click' | 'move' | 'scroll' | 'keydown' | 'keyup' | 'type';
    x?: number;
    y?: number;
    deltaX?: number;
    deltaY?: number;
    key?: string;
    text?: string;
}): Promise<{ success: boolean; error?: string }> {
    const session = sessions.get(sessionId);
    if (!session) {
        return { success: false, error: 'Session not found' };
    }

    try {
        const { page } = session;

        switch (event.type) {
            case 'click':
                if (event.x !== undefined && event.y !== undefined) {
                    await page.mouse.click(event.x, event.y);
                }
                break;
            case 'move':
                if (event.x !== undefined && event.y !== undefined) {
                    await page.mouse.move(event.x, event.y);
                }
                break;
            case 'scroll':
                if (event.deltaX !== undefined || event.deltaY !== undefined) {
                    await page.mouse.wheel({
                        deltaX: event.deltaX || 0,
                        deltaY: event.deltaY || 0
                    });
                }
                break;
            case 'keydown':
                if (event.key) {
                    await page.keyboard.down(event.key as KeyInput);
                }
                break;
            case 'keyup':
                if (event.key) {
                    await page.keyboard.up(event.key as KeyInput);
                }
                break;
            case 'type':
                if (event.text) {
                    await page.keyboard.type(event.text);
                }
                break;
        }

        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

/**
 * Navigate to a new URL in the session
 */
export async function navigate(sessionId: string, url: string): Promise<{
    success: boolean;
    error?: string;
}> {
    const session = sessions.get(sessionId);
    if (!session) {
        return { success: false, error: 'Session not found' };
    }

    try {
        await session.page.goto(url, {
            waitUntil: 'networkidle2',
            timeout: 30000
        });
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

/**
 * Go back in history
 */
export async function goBack(sessionId: string): Promise<{
    success: boolean;
    error?: string;
}> {
    const session = sessions.get(sessionId);
    if (!session) {
        return { success: false, error: 'Session not found' };
    }

    try {
        await session.page.goBack({ waitUntil: 'networkidle2' });
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

/**
 * Refresh the page
 */
export async function refresh(sessionId: string): Promise<{
    success: boolean;
    error?: string;
}> {
    const session = sessions.get(sessionId);
    if (!session) {
        return { success: false, error: 'Session not found' };
    }

    try {
        await session.page.reload({ waitUntil: 'networkidle2' });
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

/**
 * Stop session and extract cookies
 */
export async function stopSession(sessionId: string): Promise<{
    cookies?: string;
    error?: string;
}> {
    const session = sessions.get(sessionId);
    if (!session) {
        return { error: 'Session not found' };
    }

    try {
        // Extract ALL cookies from the browser context using CDP
        // page.cookies() only gets cookies for current URL, but Cloudflare sets cookies on root domain
        const client = await session.page.createCDPSession();
        const { cookies } = await client.send('Network.getAllCookies');

        // Log all cookies for debugging
        console.log(`[PuppeteerService] Extracted ${cookies.length} cookies:`);
        cookies.forEach((c: any) => {
            console.log(`  - ${c.name}: ${c.value.substring(0, 30)}... (domain: ${c.domain})`);
        });

        // Convert to cookie header string
        const cookieString = cookies
            .map((c: any) => `${c.name}=${c.value}`)
            .join('; ');

        // Get the User-Agent that was used by the browser
        const browserUA = await session.page.evaluate(() => navigator.userAgent);

        // Save cookies for this plugin
        if (cookieString) {
            setSetting(`COOKIE_${session.pluginId}`, cookieString);
            console.log(`[PuppeteerService] Saved ${cookies.length} cookies for plugin ${session.pluginId}`);
        }

        // Save User-Agent for this plugin (critical for Cloudflare)
        if (browserUA) {
            setSetting(`UA_${session.pluginId}`, browserUA);
            console.log(`[PuppeteerService] Saved UA for plugin ${session.pluginId}: ${browserUA.substring(0, 50)}...`);
        }

        // Close browser
        await session.browser.close();
        sessions.delete(sessionId);

        console.log(`[PuppeteerService] Stopped session ${sessionId}`);
        return { cookies: cookieString };
    } catch (error: any) {
        // Try to close browser anyway
        try {
            await session.browser.close();
        } catch (e) {
            // ignore
        }
        sessions.delete(sessionId);
        return { error: error.message || 'Failed to extract cookies' };
    }
}

/**
 * Get list of active sessions
 */
export function getActiveSessions(): Array<{
    id: string;
    pluginId: string;
    url: string;
    createdAt: Date;
}> {
    return Array.from(sessions.values()).map(s => ({
        id: s.id,
        pluginId: s.pluginId,
        url: s.url,
        createdAt: s.createdAt
    }));
}

/**
 * Clean up all sessions (for shutdown)
 */
export async function cleanupAllSessions(): Promise<void> {
    for (const [sessionId, session] of sessions) {
        try {
            await session.browser.close();
        } catch (e) {
            // ignore
        }
        sessions.delete(sessionId);
    }
    console.log('[PuppeteerService] Cleaned up all sessions');
}
