export default class BackgroundService {
    static _isRunning = false;

    static async start(task: any, options: any) {
        console.log('[BackgroundService] Start:', options.taskName);
        this._isRunning = true;
        try {
            await task();
        } finally {
            this._isRunning = false;
        }
    }

    static async stop() {
        console.log('[BackgroundService] Stop');
        this._isRunning = false;
    }

    static isRunning() {
        return this._isRunning;
    }

    static async updateNotification(options: any) {
        // console.log('[BackgroundService] Update Notification', options);
    }
}
