
import { getSetting } from '@database/queries/SettingsQueries';

interface FlareSolverrResponse {
    solution: {
        url: string;
        status: number;
        cookies: {
            name: string;
            value: string;
            domain: string;
            path: string;
            expires: number;
            size: number;
            httpOnly: boolean;
            secure: boolean;
            session: boolean;
            sameSite: string;
        }[];
        userAgent: string;
        headers: Record<string, string>;
        response: string;
    };
    status: string;
    message: string;
    startTimestamp: number;
    endTimestamp: number;
    version: string;
}

export const solveCloudflare = async (url: string): Promise<{ cookie: string; userAgent: string; response: string; error?: string } | null> => {
    // Read from SQLite settings (where the WebUI saves it)
    const solverUrl = getSetting('FLARESOLVERR_URL')?.replace(/\/$/, "");
    if (!solverUrl) {
        return { cookie: '', userAgent: '', response: '', error: 'FlareSolverr URL not configured in Settings > Network' };
    }

    const targetUrl = `${solverUrl}/v1`;

    try {
        const response = await fetch(targetUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                cmd: 'request.get',
                url: url,
                maxTimeout: 60000,
            }),
        });

        if (!response.ok) {
            return { cookie: '', userAgent: '', response: '', error: `FlareSolverr returned status ${response.status}` };
        }

        const data = (await response.json()) as FlareSolverrResponse;

        if (data.status === 'ok') {
            const cookies = data.solution.cookies
                .map(c => `${c.name}=${c.value}`)
                .join('; ');

            const userAgent = data.solution.userAgent;
            const body = data.solution.response;

            // NOTE: Don't save here - let fetch.ts save with proper pluginId context
            // This prevents cross-plugin cookie collision

            return { cookie: cookies, userAgent, response: body };
        } else {
            return { cookie: '', userAgent: '', response: '', error: `FlareSolverr reported error: ${data.message}` };
        }

    } catch (e: any) {
        return { cookie: '', userAgent: '', response: '', error: `Failed to connect to FlareSolverr at ${targetUrl}: ${e.message}` };
    }
};
