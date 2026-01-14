import fs from 'fs-extra';
import path from 'path';
import appRoot from 'app-root-path';

const DATA_DIR = path.join(process.cwd(), 'data');

export const ExternalStorageDirectoryPath = path.join(DATA_DIR, 'files');
export const CachesDirectoryPath = path.join(DATA_DIR, 'cache');

fs.ensureDirSync(ExternalStorageDirectoryPath);
fs.ensureDirSync(CachesDirectoryPath);

export default class NativeFile {
    static exists(filepath: string): boolean {
        return fs.pathExistsSync(filepath);
    }

    static readFile(filepath: string, encoding: string = 'utf8'): string {
        return fs.readFileSync(filepath, encoding as BufferEncoding);
    }

    static writeFile(filepath: string, content: string, encoding: string = 'utf8'): void {
        fs.ensureDirSync(path.dirname(filepath));
        fs.writeFileSync(filepath, content, encoding as any);
    }

    static mkdir(filepath: string): void {
        fs.ensureDirSync(filepath);
    }

    static unlink(filepath: string): void {
        fs.removeSync(filepath);
    }

    static readDir(dirpath: string): any[] {
        const files = fs.readdirSync(dirpath);
        // Map to shape expected by plugins if necessary, mostly they just want names
        return files.map(name => ({
            name,
            path: path.join(dirpath, name),
            size: 0,
            isDirectory: fs.statSync(path.join(dirpath, name)).isDirectory(), // Added isDirectory check since backup utils used it
        }));
    }

    static copyFile(source: string, dest: string) {
        fs.copySync(source, dest);
    }

    static moveFile(source: string, dest: string) {
        fs.moveSync(source, dest, { overwrite: true });
    }

    static getConstants() {
        return {
            ExternalDirectoryPath: ExternalStorageDirectoryPath,
            CachesDirectoryPath: CachesDirectoryPath,
            ExternalCachesDirectoryPath: CachesDirectoryPath,
        };
    }

    static async downloadFile(url: string, destPath: string, method: string = 'GET', headers: any = {}, body: any = null) {
        const response = await fetch(url, { method, headers, body });
        if (!response.ok) throw new Error(`Failed to download ${url}: ${response.statusText}`);
        const buffer = await response.arrayBuffer();
        await fs.ensureDir(path.dirname(destPath));
        await fs.writeFile(destPath, Buffer.from(buffer));
    }
}
