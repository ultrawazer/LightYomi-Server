import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs-extra';

const DATA_DIR = path.join(process.cwd(), 'data');
fs.ensureDirSync(DATA_DIR);

export type SQLiteBindValue = string | number | null;
export type SQLiteBindParams = SQLiteBindValue[];
export type SQLiteRunResult = { lastInsertRowId: number; changes: number };


export interface SQLiteDatabase {
    execSync(query: string): void;
    runSync(query: string, ...params: any[]): SQLiteRunResult;
    getFirstSync<T>(query: string, ...params: any[]): T | undefined;
    getAllSync<T>(query: string, ...params: any[]): T[];
    withTransactionSync(callback: () => void): void;
    runAsync(query: string, ...params: any[]): Promise<SQLiteRunResult>;
    execAsync(query: string): Promise<void>;
    getFirstAsync<T>(query: string, ...params: any[]): Promise<T | undefined>;
    getAllAsync<T>(query: string, ...params: any[]): Promise<T[]>;
    withTransactionAsync(callback: () => Promise<void>): Promise<void>;
    withExclusiveTransactionAsync(callback: (tx: SQLiteDatabase) => Promise<void>): Promise<void>;
    closeSync(): void;
}

export function openDatabaseSync(name: string): SQLiteDatabase {
    const dbPath = path.join(DATA_DIR, name);
    const db = new Database(dbPath);
    db.pragma('journal_mode = WAL');

    return {
        // Sync methods
        execSync: (query: string) => {
            db.exec(query);
        },
        runSync: (query: string, ...params: any[]) => {
            const stmt = db.prepare(query);
            const res = stmt.run(...params);
            return {
                lastInsertRowId: Number(res.lastInsertRowid),
                changes: res.changes
            };
        },
        getFirstSync: <T>(query: string, ...params: any[]) => {
            return db.prepare(query).get(...params) as T | undefined;
        },
        getAllSync: <T>(query: string, ...params: any[]) => {
            return db.prepare(query).all(...params) as T[];
        },
        withTransactionSync: (callback: () => void) => {
            const transaction = db.transaction(callback);
            transaction();
        },

        // Async methods (wrappers around sync)
        runAsync: async (query: string, ...params: any[]) => {
            const stmt = db.prepare(query);
            const res = stmt.run(...params);
            return {
                lastInsertRowId: Number(res.lastInsertRowid),
                changes: res.changes
            };
        },
        execAsync: async (query: string) => {
            db.exec(query);
        },
        getFirstAsync: async <T>(query: string, ...params: any[]) => {
            return db.prepare(query).get(...params) as T | undefined;
        },
        getAllAsync: async <T>(query: string, ...params: any[]) => {
            return db.prepare(query).all(...params) as T[];
        },
        withTransactionAsync: async (callback: () => Promise<void>) => {
            await callback();
        },
        withExclusiveTransactionAsync: async (callback: (tx: any) => Promise<void>) => {
            // Mocking tx object which just points back to db methods
            const tx = {
                runAsync: async (q: string, ...p: any[]) => {
                    const stmt = db.prepare(q);
                    const res = stmt.run(...p);
                    return {
                        lastInsertRowId: Number(res.lastInsertRowid),
                        changes: res.changes
                    };
                }
            };
            await callback(tx);
        },
        closeSync: () => {
            db.close();
        }
    };
}

