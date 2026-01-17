/* eslint-disable no-bitwise */
import { getUserAgent } from '@hooks/persisted/useUserAgent';
import { getSetting, setSetting } from '@database/queries/SettingsQueries';
import NativeFile from '@specs/NativeFile';
import { parse as parseProto } from 'protobufjs';
import { solveCloudflare } from './solver';
import fs from 'fs';
import path from 'path';

const logToFile = (msg: string) => {
  try {
    fs.appendFileSync(path.join(process.cwd(), 'debug_logs.txt'), `${new Date().toISOString()} ${msg}\n`);
  } catch (e) {
    // ignore
  }
};

type FetchInit = {
  headers?: Record<string, string> | Headers;
  method?: string;
  body?: FormData | string;
  [x: string]: string | Record<string, string> | undefined | FormData | Headers;
};

// Current plugin context for per-plugin cookies
let currentPluginId: string | undefined;

export const setCurrentPluginContext = (pluginId: string | undefined) => {
  currentPluginId = pluginId;
};

const makeInit = (init?: FetchInit, pluginId?: string, url?: string) => {
  // Get User-Agent: prefer per-plugin UA (from WebView), then global setting, then default
  const effectivePluginId = pluginId || currentPluginId;
  let userAgent = getUserAgent(); // Start with global setting

  if (effectivePluginId) {
    const pluginUA = getSetting(`UA_${effectivePluginId}`);
    if (pluginUA) {
      userAgent = pluginUA;
      console.log(`[Fetch] Using per-plugin UA for ${effectivePluginId}`);
    }
  }

  // Build Referer from URL origin (critical for Cloudflare)
  let referer = '';
  if (url) {
    try {
      const urlObj = new URL(url);
      referer = urlObj.origin + '/';
    } catch (e) {
      // Invalid URL, skip referer
    }
  }

  // Complete browser-like headers (matches Chrome)
  const defaultHeaders: Record<string, string> = {
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    'Connection': 'keep-alive',
    'Cache-Control': 'max-age=0',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-Fetch-User': '?1',
    'Upgrade-Insecure-Requests': '1',
    'User-Agent': userAgent,
  };

  // Add Referer if we have one
  if (referer) {
    defaultHeaders['Referer'] = referer;
  }

  if (init?.headers) {
    if (init.headers instanceof Headers) {
      if (!init.headers.get('User-Agent') && defaultHeaders['User-Agent']) {
        init.headers.set('User-Agent', defaultHeaders['User-Agent']);
      }
    } else {
      init.headers = {
        ...defaultHeaders,
        ...init.headers,
      };
    }
  } else {
    init = {
      ...init,
      headers: defaultHeaders,
    };
  }

  // Inject Per-Plugin Cookie
  // Try plugin-specific cookie first, then fall back to global
  let cookie: string | undefined;

  if (effectivePluginId) {
    cookie = getSetting(`COOKIE_${effectivePluginId}`);
    if (cookie) {
      console.log(`[Fetch] Loaded ${cookie.length} chars of cookie for plugin: ${effectivePluginId}`);
    }
  }

  // Fall back to global cookie if no plugin-specific one
  if (!cookie) {
    cookie = getSetting('COOKIE_HEADER');
  }

  if (cookie) {
    if (init.headers instanceof Headers) {
      init.headers.set('Cookie', cookie);
    } else {
      // @ts-ignore
      init.headers['Cookie'] = cookie;
    }
  } else {
    console.log(`[Fetch] No cookie found for plugin: ${effectivePluginId}`);
  }

  return init;
};


export class CloudflareError extends Error {
  constructor(public status: number, public url: string, public reason?: string) {
    super(`Cloudflare blocking request to ${url} (Status: ${status}). Detail: ${reason}`);
    this.name = 'CloudflareError';
  }
}

export const fetchApi = async (
  url: string,
  init?: FetchInit,
  pluginId?: string,
): Promise<Response> => {
  const effectivePluginId = pluginId || currentPluginId;
  let finalInit = makeInit(init, effectivePluginId, url);

  logToFile(`[Fetch] Requesting: ${url} (plugin: ${effectivePluginId || 'none'})`);

  let res: Response;
  try {
    res = await fetch(url, finalInit);
  } catch (e: any) {
    logToFile(`[Fetch] Network error for ${url}: ${e.message}`);
    // Return a fake error response rather than throwing
    return new Response(JSON.stringify({ error: e.message }), {
      status: 0,
      statusText: 'Network Error',
      headers: { 'content-type': 'application/json' }
    });
  }

  // Only attempt Cloudflare bypass for specific blocking statuses
  if (res.status === 403 || res.status === 503) {
    const cfRay = res.headers.get('cf-ray');
    const server = res.headers.get('server');
    const isCloudflareServer = cfRay || server === 'cloudflare';

    // Check if response body contains Cloudflare challenge indicators
    let bodyText = '';
    try {
      bodyText = await res.clone().text();
    } catch (e) {
      // Ignore
    }

    const hasCloudflareChallenge = bodyText.includes('cf-turnstile') ||
      bodyText.includes('cf_chl_opt') ||
      bodyText.includes('Just a moment') ||
      bodyText.includes('Checking your browser');

    logToFile(`[Fetch] Got ${res.status} from ${url}. CF: ${!!isCloudflareServer}, Challenge: ${hasCloudflareChallenge}`);

    // Only try FlareSolverr if configured AND this looks like a CF challenge
    const solverUrl = getSetting('FLARESOLVERR_URL');

    if (isCloudflareServer && hasCloudflareChallenge && solverUrl) {
      logToFile('[Fetch] Attempting FlareSolverr bypass...');
      const solution = await solveCloudflare(url);

      if (solution && !solution.error) {
        logToFile('[Fetch] FlareSolverr succeeded');

        // Save cookies AND User-Agent for this plugin (per-plugin isolation)
        if (effectivePluginId) {
          if (solution.cookie) {
            setSetting(`COOKIE_${effectivePluginId}`, solution.cookie);
            logToFile(`[Fetch] Saved cookie for plugin: ${effectivePluginId}`);
          }
          if (solution.userAgent) {
            setSetting(`UA_${effectivePluginId}`, solution.userAgent);
            logToFile(`[Fetch] Saved UA for plugin: ${effectivePluginId}`);
          }
        }

        // Return the solved response
        try {
          fs.writeFileSync(path.join(process.cwd(), 'last_response.html'), solution.response);
        } catch (e) { /* ignore */ }

        return new Response(solution.response, {
          status: 200,
          headers: { 'content-type': 'text/html' }
        });
      } else if (solution?.error) {
        logToFile(`[Fetch] FlareSolverr failed: ${solution.error}`);
      }
    }

    // Log but DON'T throw - return original response
    // The caller (plugin/API) will see the 403/503 and handle appropriately
    if (isCloudflareServer && hasCloudflareChallenge) {
      logToFile(`[Fetch] CF challenge detected but no solver - returning ${res.status}`);
    } else {
      logToFile(`[Fetch] Non-CF error ${res.status} from ${url}`);
    }
  }

  return res;
};

const FILE_READER_PREFIX_LENGTH = 'data:application/octet-stream;base64,'
  .length;

export const downloadFile = async (
  url: string,
  destPath: string,
  init?: FetchInit,
): Promise<void> => {
  init = makeInit(init);
  return NativeFile.downloadFile(
    url,
    destPath,
    init.method || 'get',
    init.headers as Record<string, string>,
    init.body?.toString(),
  );
};

/**
 *
 * @param url
 * @param init
 * @param encoding link: https://developer.mozilla.org/en-US/docs/Web/API/TextDecoder/encoding
 * @returns plain text
 */
export const fetchText = async (
  url: string,
  init?: FetchInit,
  encoding?: string,
): Promise<string> => {
  init = makeInit(init);
  try {
    const res = await fetch(url, init);
    if (!res.ok) {
      throw new Error();
    }
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onloadend = () => {
        resolve(fr.result as string);
      };
      fr.onerror = () => reject();
      fr.onabort = () => reject();
      fr.readAsText(blob, encoding);
    });
  } catch {
    return '';
  }
};

function base64ToBytesArr(str: string) {
  const abc = [
    ...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',
  ]; // base64 alphabet
  const result = [];

  for (let i = 0; i < str.length / 4; i++) {
    const chunk = [...str.slice(4 * i, 4 * i + 4)];
    const bin = chunk
      .map(x => abc.indexOf(x).toString(2).padStart(6, '0'))
      .join('');
    const bytes = bin.match(/.{1,8}/g)?.map(x => +('0b' + x)) || [];
    result.push(
      ...bytes.slice(
        0,
        3 - Number(str[4 * i + 2] === '=') - Number(str[4 * i + 3] === '='),
      ),
    );
  }
  return result;
}

interface ProtoRequestInit {
  // merged .proto file
  proto: string;
  requestType: string;
  requestData?: any;
  responseType: string;
}

const BYTE_MARK = BigInt((1 << 8) - 1);

export const fetchProto = async function (
  protoInit: ProtoRequestInit,
  url: string,
  init?: FetchInit,
) {
  const protoRoot = parseProto(protoInit.proto).root;
  const RequestMessge = protoRoot.lookupType(protoInit.requestType);
  if (RequestMessge.verify(protoInit.requestData)) {
    throw new Error('Invalid Proto');
  }
  // encode request data
  const encodedrequest = RequestMessge.encode(protoInit.requestData).finish();
  const requestLength = BigInt(encodedrequest.length);
  const headers = new Uint8Array(
    Array(5)
      .fill(0)
      .map((v, idx) => {
        if (idx === 0) {
          return 0;
        }
        return Number((requestLength >> BigInt(8 * (5 - idx - 1))) & BYTE_MARK);
      }),
  );
  init = await makeInit(init);
  const bodyArray = new Uint8Array(headers.length + encodedrequest.length);
  bodyArray.set(headers, 0);
  bodyArray.set(encodedrequest, headers.length);

  return fetch(url, {
    method: 'POST',
    ...init,
    body: bodyArray,
  } as RequestInit)
    .then(r => r.blob())
    .then(blob => {
      // decode response data
      return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onloadend = () => {
          const payload = new Uint8Array(
            base64ToBytesArr(
              fr.result?.slice(FILE_READER_PREFIX_LENGTH) as string,
            ),
          );
          const length = Number(
            BigInt(payload[1] << 24) |
            BigInt(payload[2] << 16) |
            BigInt(payload[3] << 8) |
            BigInt(payload[4]),
          );
          const ResponseMessage = protoRoot.lookupType(protoInit.responseType);
          resolve(ResponseMessage.decode(payload.slice(5, 5 + length)));
        };
        fr.onerror = () => reject();
        fr.onabort = () => reject();
        fr.readAsDataURL(blob);
      });
    });
};
