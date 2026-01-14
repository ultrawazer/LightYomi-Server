/* eslint-disable no-bitwise */
import { getUserAgent } from '@hooks/persisted/useUserAgent';
import { MMKVStorage } from '@utils/mmkv/mmkv';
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

const makeInit = (init?: FetchInit) => {
  const defaultHeaders = {
    'Connection': 'keep-alive',
    'Accept': '*/*',
    'Accept-Language': '*',
    'Sec-Fetch-Mode': 'cors',
    'Accept-Encoding': 'gzip, deflate',
    'Cache-Control': 'max-age=0',
    'User-Agent': getUserAgent(),
  };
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

  // Inject Cookie Helper
  const cookie = MMKVStorage.getString('COOKIE_HEADER');
  if (cookie) {
    if (init.headers instanceof Headers) {
      init.headers.set('Cookie', cookie);
    } else {
      // @ts-ignore
      init.headers['Cookie'] = cookie;
    }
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
): Promise<Response> => {
  let finalInit = makeInit(init);
  // logToFile(`[Fetch] Requesting: ${url}`);
  let res = await fetch(url, finalInit);

  if (res.status === 403 || res.status === 503) {
    logToFile(`[Fetch] Got ${res.status} from ${url}`);
    const isCloudflare = res.headers.get('cf-ray') || res.headers.get('server') === 'cloudflare';
    logToFile(`[Fetch] Is Cloudflare? ${!!isCloudflare} (cf-ray: ${res.headers.get('cf-ray')}, server: ${res.headers.get('server')})`);

    if (isCloudflare) {
      const solution = await solveCloudflare(url);
      if (solution && !solution.error) {
        logToFile('[Fetch] Got solution from FlareSolverr');

        // Update init with new headers for future requests
        if (finalInit.headers instanceof Headers) {
          finalInit.headers.set('User-Agent', solution.userAgent);
          finalInit.headers.set('Cookie', solution.cookie);
        } else {
          // @ts-ignore
          finalInit.headers['User-Agent'] = solution.userAgent;
          // @ts-ignore
          finalInit.headers['Cookie'] = solution.cookie;
        }

        // Return the response we already got from FlareSolverr!
        // Retrying with fetch might fail again due to TLS fingerprinting,
        // so using the content we just downloaded is safer and faster.
        try {
          fs.writeFileSync(path.join(process.cwd(), 'last_response.html'), solution.response);
        } catch (e) { console.error('Failed to write dump', e); }

        return new Response(solution.response, {
          status: 200,
          headers: { 'content-type': 'text/html' }
        });

      } else {
        // If solution has error, throw it potentially?
        if (solution?.error) {
          logToFile(`[Fetch] Solver error: ${solution.error}`);
          // Throwing here to ensure message reaches user if we can't retry
          throw new CloudflareError(res.status, url, solution.error);
        }
      }
    }
  }

  // If still 403/503 after retry attempt (or no solver), throw error if it looks like Cloudflare
  if (res.status === 403 || res.status === 503) {
    if (res.headers.get('cf-ray') || res.headers.get('server') === 'cloudflare') {
      throw new CloudflareError(res.status, url, 'Bypass failed after retry');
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
