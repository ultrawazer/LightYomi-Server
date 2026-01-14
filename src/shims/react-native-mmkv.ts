import fs from 'fs-extra';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), 'data');
const STORAGE_FILE = path.join(DATA_DIR, 'mmkv-storage.json');

// Ensure data dir exists
fs.ensureDirSync(DATA_DIR);

interface StorageSchema {
    [key: string]: string;
}

class MMKVInstance {
    id: string;
    cache: StorageSchema;

    constructor(config?: { id: string }) {
        this.id = config?.id || 'default';
        this.cache = this.load();
    }

    private load(): StorageSchema {
        try {
            if (fs.existsSync(STORAGE_FILE)) {
                return fs.readJSONSync(STORAGE_FILE);
            }
        } catch (e) {
            console.error('Failed to load storage', e);
        }
        return {};
    }

    private save() {
        try {
            fs.writeJSONSync(STORAGE_FILE, this.cache, { spaces: 2 });
        } catch (e) {
            console.error('Failed to save storage', e);
        }
    }

    set(key: string, value: string | boolean | number) {
        this.cache[key] = String(value);
        this.save();
    }

    getString(key: string): string | undefined {
        return this.cache[key];
    }

    getBoolean(key: string): boolean {
        return this.cache[key] === 'true';
    }

    getNumber(key: string): number {
        return Number(this.cache[key]) || 0;
    }

    delete(key: string) {
        delete this.cache[key];
        this.save();
    }

    getAllKeys(): string[] {
        return Object.keys(this.cache);
    }

    clearAll() {
        this.cache = {};
        this.save();
    }
}

export const MMKV = MMKVInstance;
