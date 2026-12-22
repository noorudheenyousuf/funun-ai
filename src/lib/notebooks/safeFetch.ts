/**
 * Server-only download of a link a USER typed. Such a link must never reach our own network
 * (cloud metadata, localhost, private ranges), so every address is checked at connection time,
 * which also covers DNS names that change their answer and every redirect.
 */
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

const blocked = new net.BlockList();
for (const [addr, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(addr, bits, 'ipv4');
}
const publicV6 = new net.BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');
const blockedV6 = new net.BlockList();
// Tunnels that can carry a private IPv4 address inside a public-looking IPv6 one
blockedV6.addSubnet('2002::', 16, 'ipv6');
blockedV6.addSubnet('2001::', 32, 'ipv6');
blockedV6.addSubnet('2001:db8::', 32, 'ipv6');

export function isPublicAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  if (family === 6) return publicV6.check(address, 'ipv6') && !blockedV6.check(address, 'ipv6');
  return false;
}

export class SourceFetchError extends Error {}

const guardedLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 4);
    // Only public addresses are ever connected to (some networks also list a private NAT64 one)
    const list = (addresses as dns.LookupAddress[]).filter((a) => isPublicAddress(a.address));
    if (list.length === 0) {
      return callback(new SourceFetchError('This link points to a private address.'), '', 4);
    }
    if ((options as dns.LookupOptions).all) {
      return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    }
    callback(null, list[0].address, list[0].family);
  });
};

export interface SafeFetchResult {
  finalUrl: string;
  contentType: string;
  body: Buffer;
}

function requestOnce(
  url: URL,
  maxBytes: number,
  signal: AbortSignal,
  accept: string
): Promise<{ redirect?: string; result?: SafeFetchResult }> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(
      url,
      {
        lookup: guardedLookup,
        signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; NotebookReader/1.0)',
          Accept: accept,
          'Accept-Language': 'en,ar;q=0.9,ml;q=0.8',
          'Accept-Encoding': 'gzip, deflate, br',
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ redirect: res.headers.location });
        }
        if (status !== 200) {
          res.resume();
          return reject(
            new SourceFetchError(
              status === 401 || status === 402 || status === 403
                ? 'This site does not allow the page to be read (private, paywalled or blocked).'
                : `The site answered with an error (HTTP ${status}).`
            )
          );
        }
        const tooBig = () =>
          new SourceFetchError(`This file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`);
        if (Number(res.headers['content-length'] || 0) > maxBytes) {
          req.destroy();
          return reject(tooBig());
        }
        const encoding = (res.headers['content-encoding'] || '').toLowerCase();
        const decoder =
          encoding === 'gzip' || encoding === 'deflate'
            ? zlib.createUnzip()
            : encoding === 'br'
              ? zlib.createBrotliDecompress()
              : null;
        const stream = decoder ? res.pipe(decoder) : res;
        const parts: Buffer[] = [];
        let size = 0;
        stream.on('data', (d: Buffer) => {
          size += d.length;
          if (size > maxBytes) {
            reject(tooBig());
            req.destroy();
            return;
          }
          parts.push(d);
        });
        stream.on('end', () =>
          resolve({
            result: {
              finalUrl: url.href,
              contentType: String(res.headers['content-type'] || '').toLowerCase(),
              body: Buffer.concat(parts),
            },
          })
        );
        stream.on('error', reject);
        res.on('error', reject);
      }
    );
    req.on('error', reject);
    req.end();
  });
}

export async function safeFetch(
  rawUrl: string,
  opts: { maxBytes: number; timeoutMs?: number; accept?: string }
): Promise<SafeFetchResult> {
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 20_000);
  let current = rawUrl;
  try {
    for (let hop = 0; hop < 6; hop++) {
      const url = new URL(current);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new SourceFetchError('Only http and https links can be added.');
      }
      if (url.username || url.password || (url.port && url.port !== '80' && url.port !== '443')) {
        throw new SourceFetchError('This kind of link cannot be added.');
      }
      // An address written directly in the link never goes through the lookup above
      const literal = url.hostname.replace(/^\[|\]$/g, '');
      if (net.isIP(literal) && !isPublicAddress(literal)) {
        throw new SourceFetchError('This link points to a private address.');
      }
      const { redirect, result } = await requestOnce(url, opts.maxBytes, signal, opts.accept || '*/*');
      if (result) return result;
      current = new URL(redirect as string, url).href;
    }
    throw new SourceFetchError('This link redirects too many times.');
  } catch (err) {
    if (err instanceof SourceFetchError) throw err;
    if (signal.aborted) throw new SourceFetchError('The site took too long to answer.');
    throw new SourceFetchError('The link could not be opened. Please check it.');
  }
}
