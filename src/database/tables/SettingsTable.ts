/**
 * Settings Table for SQLite persistence
 * Stores all user preferences in a key-value format
 */

export const createSettingsTableQuery = `
  CREATE TABLE IF NOT EXISTS Settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updatedAt TEXT DEFAULT (datetime('now'))
  )
`;

// Default settings
export const defaultSettings = {
    // Storage Settings
    'storage.mode': 'file',                    // 'file' | 'database'
    'storage.defaultFormat': 'html',           // 'txt' | 'md' | 'html'
    'storage.cleanHtml': 'true',               // Strip ads/scripts

    // Appearance Settings
    'appearance.theme': 'dark',                // 'dark' | 'light' | 'midnight'
    'appearance.language': 'en',
    'appearance.accentColor': '#4db6ac',

    // Reader Settings
    'reader.fontFamily': 'sans-serif',
    'reader.fontSize': '18',                   // px
    'reader.lineHeight': '1.6',
    'reader.maxWidth': '800',                  // px
    'reader.textAlign': 'left',                // 'left' | 'center' | 'justify'
    'reader.backgroundColor': '#1a1a1a',
    'reader.textColor': 'rgba(255,255,255,0.87)',
    'reader.padding': '20',                    // px
    'reader.customCSS': '',

    // Library Settings
    'library.displayMode': 'grid',             // 'grid' | 'list'
    'library.sortBy': 'lastRead',              // 'name' | 'lastRead' | 'dateAdded' | 'unread'
    'library.sortOrder': 'desc',               // 'asc' | 'desc'
    'library.showDownloadBadge': 'true',
    'library.showUnreadBadge': 'true',

    // Download Settings
    'download.autoDeleteRead': 'false',
    'download.downloadOnlyOnWifi': 'false',
    'download.concurrentDownloads': '3',

    // Update Settings
    'updates.autoCheckEnabled': 'true',
    'updates.checkIntervalHours': '12',
    'updates.includeOnlyInLibrary': 'true',

    // Advanced Settings
    'advanced.enableDebugLogs': 'false',
    'advanced.cacheSize': '100',               // MB
};

export type SettingsKey = keyof typeof defaultSettings;
