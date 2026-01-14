/**
 * WebSocket Service for Real-time Events
 * 
 * Provides real-time notifications for:
 * - Download progress
 * - Library updates
 * - Chapter updates
 * - Settings sync (multi-client)
 */

import { WebSocketServer, WebSocket } from 'ws';
import { Server } from 'http';

// Event types for type safety
export type WSEventType =
    | 'download:started'
    | 'download:progress'
    | 'download:completed'
    | 'download:error'
    | 'download:queue'
    | 'library:updated'
    | 'library:novelAdded'
    | 'library:novelRemoved'
    | 'chapter:updated'
    | 'chapter:downloaded'
    | 'chapter:deleted'
    | 'settings:changed'
    | 'sync:heartbeat'
    | 'connection:established';

export interface WSEvent {
    type: WSEventType;
    data: any;
    timestamp: number;
}

// Client tracking
interface Client {
    id: string;
    ws: WebSocket;
    lastSeen: number;
}

class WebSocketService {
    private wss: WebSocketServer | null = null;
    private clients: Map<string, Client> = new Map();
    private static instance: WebSocketService;

    private constructor() { }

    static getInstance(): WebSocketService {
        if (!WebSocketService.instance) {
            WebSocketService.instance = new WebSocketService();
        }
        return WebSocketService.instance;
    }

    /**
     * Initialize WebSocket server attached to HTTP server
     */
    init(server: Server): void {
        this.wss = new WebSocketServer({
            server,
            path: '/ws'
        });

        this.wss.on('connection', (ws: WebSocket) => {
            const clientId = this.generateClientId();

            this.clients.set(clientId, {
                id: clientId,
                ws,
                lastSeen: Date.now()
            });

            console.log(`WebSocket client connected: ${clientId}. Total clients: ${this.clients.size}`);

            // Send connection confirmation
            this.sendToClient(clientId, {
                type: 'connection:established',
                data: { clientId, connectedClients: this.clients.size },
                timestamp: Date.now()
            });

            // Handle incoming messages
            ws.on('message', (message: Buffer) => {
                try {
                    const data = JSON.parse(message.toString());
                    this.handleMessage(clientId, data);
                } catch (e) {
                    console.error('WebSocket message parse error:', e);
                }
            });

            // Handle client disconnect
            ws.on('close', () => {
                this.clients.delete(clientId);
                console.log(`WebSocket client disconnected: ${clientId}. Total clients: ${this.clients.size}`);
            });

            // Handle errors
            ws.on('error', (error) => {
                console.error(`WebSocket error for client ${clientId}:`, error);
                this.clients.delete(clientId);
            });
        });

        // Heartbeat to keep connections alive
        setInterval(() => {
            this.broadcast({
                type: 'sync:heartbeat',
                data: { connectedClients: this.clients.size },
                timestamp: Date.now()
            });
        }, 30000); // Every 30 seconds

        console.log('WebSocket server initialized on /ws');
    }

    /**
     * Handle incoming messages from clients
     */
    private handleMessage(clientId: string, message: any): void {
        const client = this.clients.get(clientId);
        if (client) {
            client.lastSeen = Date.now();
        }

        // Handle specific message types
        switch (message.type) {
            case 'ping':
                this.sendToClient(clientId, {
                    type: 'sync:heartbeat',
                    data: { pong: true },
                    timestamp: Date.now()
                });
                break;
            // Add more handlers as needed
        }
    }

    /**
     * Send event to a specific client
     */
    sendToClient(clientId: string, event: WSEvent): void {
        const client = this.clients.get(clientId);
        if (client && client.ws.readyState === WebSocket.OPEN) {
            client.ws.send(JSON.stringify(event));
        }
    }

    /**
     * Broadcast event to all connected clients
     */
    broadcast(event: WSEvent): void {
        const message = JSON.stringify(event);
        this.clients.forEach((client) => {
            if (client.ws.readyState === WebSocket.OPEN) {
                client.ws.send(message);
            }
        });
    }

    /**
     * Get number of connected clients
     */
    getClientCount(): number {
        return this.clients.size;
    }

    /**
     * Generate unique client ID
     */
    private generateClientId(): string {
        return `client_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    }

    // ============ Convenience Methods ============

    /**
     * Notify download progress
     */
    notifyDownloadProgress(chapterId: number, progress: number, chapterName: string): void {
        this.broadcast({
            type: 'download:progress',
            data: { chapterId, progress, chapterName },
            timestamp: Date.now()
        });
    }

    /**
     * Notify download started
     */
    notifyDownloadStarted(chapterId: number, novelName: string, chapterName: string): void {
        this.broadcast({
            type: 'download:started',
            data: { chapterId, novelName, chapterName },
            timestamp: Date.now()
        });
    }

    /**
     * Notify download completed
     */
    notifyDownloadCompleted(chapterId: number, novelName: string, chapterName: string): void {
        this.broadcast({
            type: 'download:completed',
            data: { chapterId, novelName, chapterName },
            timestamp: Date.now()
        });
    }

    /**
     * Notify download error
     */
    notifyDownloadError(chapterId: number, error: string): void {
        this.broadcast({
            type: 'download:error',
            data: { chapterId, error },
            timestamp: Date.now()
        });
    }

    /**
     * Notify download queue update
     */
    notifyQueueUpdate(queue: { id: number; name: string; status: string }[]): void {
        this.broadcast({
            type: 'download:queue',
            data: { queue },
            timestamp: Date.now()
        });
    }

    /**
     * Notify library updated
     */
    notifyLibraryUpdated(novelId?: number): void {
        this.broadcast({
            type: 'library:updated',
            data: { novelId },
            timestamp: Date.now()
        });
    }

    /**
     * Notify settings changed
     */
    notifySettingsChanged(key: string, value: string): void {
        this.broadcast({
            type: 'settings:changed',
            data: { key, value },
            timestamp: Date.now()
        });
    }
}

// Export singleton instance
export const wsService = WebSocketService.getInstance();
