import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    result = ((result << 8) | n) >>> 0;
  }
  return result;
}

function inIpv4Cidr(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(baseIp);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to loopback, RFC1918 private,
 * link-local (including cloud metadata 169.254.169.254), CGNAT, multicast, or
 * IPv4-mapped IPv6 private ranges.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) {
    const num = ipv4ToInt(ip);
    if (num === null) return true;
    return (
      inIpv4Cidr(num, '0.0.0.0', 8) || // "This" network
      inIpv4Cidr(num, '10.0.0.0', 8) || // RFC1918
      inIpv4Cidr(num, '100.64.0.0', 10) || // CGNAT RFC6598
      inIpv4Cidr(num, '127.0.0.0', 8) || // Loopback
      inIpv4Cidr(num, '169.254.0.0', 16) || // Link-local / Cloud metadata
      inIpv4Cidr(num, '172.16.0.0', 12) || // RFC1918
      inIpv4Cidr(num, '192.0.0.0', 24) || // IETF protocol
      inIpv4Cidr(num, '192.0.2.0', 24) || // TEST-NET-1
      inIpv4Cidr(num, '192.168.0.0', 16) || // RFC1918
      inIpv4Cidr(num, '198.18.0.0', 15) || // Benchmark
      inIpv4Cidr(num, '198.51.100.0', 24) || // TEST-NET-2
      inIpv4Cidr(num, '203.0.113.0', 24) || // TEST-NET-3
      inIpv4Cidr(num, '224.0.0.0', 4) || // Multicast
      inIpv4Cidr(num, '240.0.0.0', 4) // Reserved / broadcast
    );
  }

  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 (::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (ip.startsWith('::ffff:')) {
      const tail = ip.slice('::ffff:'.length);
      if (net.isIP(tail) === 4) {
        return isPrivateOrReservedIp(tail);
      }
      const hexParts = tail.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const mappedV4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateOrReservedIp(mappedV4);
        }
      }
      return true;
    }
    // Unique local (fc00::/7 -> fc.. or fd..), Link-local (fe80::/10 -> fe8..feb), Multicast (ff..)
    if (
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      ip.startsWith('fe8') ||
      ip.startsWith('fe9') ||
      ip.startsWith('fea') ||
      ip.startsWith('feb') ||
      ip.startsWith('ff') ||
      ip.startsWith('2001:db8:')
    ) {
      return true;
    }
    return false;
  }

  // Unparseable IP -> fail closed
  return true;
}

export type DnsLookupFn = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

let customDnsLookupForTests: DnsLookupFn | null = null;

/**
 * Test-only hook allowing hermetic DNS resolution tests without hitting public DNS (C08, F04).
 */
export function setDnsLookupForTesting(fn: DnsLookupFn | null): void {
  customDnsLookupForTests = fn;
}

export interface SafeOutboundUrlOptions {
  allowHttp?: boolean;
  allowedHosts?: string[];
  skipDnsLookup?: boolean;
  dnsLookup?: DnsLookupFn;
}

export async function validateSafeOutboundUrlAsync(
  rawUrl: string,
  options: SafeOutboundUrlOptions = {}
): Promise<{ valid: boolean; normalizedUrl: string; resolvedIps?: string[]; error?: string }> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', error: 'Outbound URL is required.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: '', error: 'Malformed outbound URL.' };
  }

  const allowedProtocols = options.allowHttp ? ['https:', 'http:'] : ['https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return {
      valid: false,
      normalizedUrl: '',
      error: 'Only HTTPS outbound URLs are permitted.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      normalizedUrl: '',
      error: 'URLs containing embedded credentials are prohibited.',
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return {
      valid: false,
      normalizedUrl: '',
      error: 'Localhost and internal hostnames are blocked.',
    };
  }

  if (options.allowedHosts && options.allowedHosts.length > 0) {
    const normalizedAllowed = options.allowedHosts.map((h) => h.toLowerCase());
    if (!normalizedAllowed.includes(hostname)) {
      return {
        valid: false,
        normalizedUrl: '',
        error: `Outbound host "${hostname}" is not in the allowed provider list.`,
      };
    }
  }

  // Reject raw IP literals pointing to private/reserved ranges immediately
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      return {
        valid: false,
        normalizedUrl: '',
        error: 'Private, loopback, or link-local IP addresses are blocked.',
      };
    }
    return { valid: true, normalizedUrl: parsed.toString(), resolvedIps: [hostname] };
  }

  const resolvedIps: string[] = [];
  if (!options.skipDnsLookup) {
    try {
      const resolver =
        options.dnsLookup ||
        customDnsLookupForTests ||
        ((host: string) => dns.lookup(host, { all: true, verbatim: true }));
      const records = await resolver(hostname);
      if (!records || records.length === 0) {
        return { valid: false, normalizedUrl: '', error: 'Hostname did not resolve.' };
      }
      for (const rec of records) {
        if (isPrivateOrReservedIp(rec.address)) {
          return {
            valid: false,
            normalizedUrl: '',
            error: `Hostname resolves to blocked private/internal IP address (${rec.address}).`,
          };
        }
        resolvedIps.push(rec.address);
      }
    } catch {
      return {
        valid: false,
        normalizedUrl: '',
        error: 'Failed to resolve outbound hostname via DNS.',
      };
    }
  }

  return { valid: true, normalizedUrl: parsed.toString(), resolvedIps };
}

/**
 * Reads an HTTP response body with a strict upper byte limit to prevent memory exhaustion (C08).
 */
export async function readBoundedResponseText(res: Response, maxBytes = 1024 * 1024): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error(`Outbound response exceeded maximum allowed size (${maxBytes} bytes).`);
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

/**
 * SSRF-hardened outbound HTTP client (HIGH-07 & C08):
 * 1. Validates URL protocol, credentials, hostname, allowlist, and DNS A/AAAA resolution.
 * 2. Pins the TCP/TLS socket connection directly to the already-validated public IP via
 *    custom `lookup` (eliminating DNS rebinding TOCTOU between validation and connect).
 * 3. Rejects all HTTP 3xx redirects so an attacker cannot bounce to localhost/169.254.169.254.
 * 4. Enforces strict timeout AND streamed response byte cap even on chunked responses without Content-Length.
 */
export async function safeOutboundFetch(
  rawUrl: string,
  init: RequestInit = {},
  options: SafeOutboundUrlOptions & { timeoutMs?: number; maxResponseBytes?: number } = {}
): Promise<Response> {
  const check = await validateSafeOutboundUrlAsync(rawUrl, options);
  if (!check.valid) {
    throw new Error(check.error || 'Blocked unsafe outbound URL');
  }

  const parsed = new URL(check.normalizedUrl);
  const pinnedIp = check.resolvedIps && check.resolvedIps.length > 0 ? check.resolvedIps[0] : null;
  if (pinnedIp && isPrivateOrReservedIp(pinnedIp)) {
    throw new Error(`Blocked connection to private/reserved IP (${pinnedIp}).`);
  }

  const timeoutMs = options.timeoutMs ?? 8000;
  const maxBytes = options.maxResponseBytes ?? 2 * 1024 * 1024;
  const isHttps = parsed.protocol === 'https:';
  const transport = isHttps ? https : http;

  // Normalize headers
  const headersObj: Record<string, string> = {};
  if (init.headers) {
    const h = new Headers(init.headers);
    h.forEach((value, key) => {
      headersObj[key] = value;
    });
  }
  if (!headersObj.host && !headersObj.Host) {
    headersObj.Host = parsed.host;
  }

  let bodyBuf: Buffer | null = null;
  if (init.body !== undefined && init.body !== null) {
    if (typeof init.body === 'string') {
      bodyBuf = Buffer.from(init.body, 'utf8');
    } else if (init.body instanceof Uint8Array) {
      bodyBuf = Buffer.from(init.body);
    } else if (init.body instanceof ArrayBuffer) {
      bodyBuf = Buffer.from(init.body);
    } else if (init.body instanceof URLSearchParams) {
      bodyBuf = Buffer.from(init.body.toString(), 'utf8');
    } else {
      bodyBuf = Buffer.from(String(init.body), 'utf8');
    }
    if (!headersObj['content-length'] && !headersObj['Content-Length']) {
      headersObj['Content-Length'] = String(bodyBuf.byteLength);
    }
  }

  return await new Promise<Response>((resolve, reject) => {
    let settled = false;
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const pinnedFamily = pinnedIp ? (net.isIP(pinnedIp) === 6 ? 6 : 4) : undefined;
    const customLookup: http.ClientRequestArgs['lookup'] = pinnedIp
      ? (_host, opts, cb) => {
          const callback = typeof opts === 'function' ? opts : cb;
          const allRequested = typeof opts === 'object' && opts !== null && Boolean(opts.all);
          if (allRequested) {
            (callback as (err: NodeJS.ErrnoException | null, addresses: Array<{ address: string; family: number }>) => void)(
              null,
              [{ address: pinnedIp, family: pinnedFamily || 4 }]
            );
          } else {
            (callback as (err: NodeJS.ErrnoException | null, address: string, family: number) => void)(
              null,
              pinnedIp,
              pinnedFamily || 4
            );
          }
        }
      : undefined;

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: (init.method || 'GET').toUpperCase(),
        headers: headersObj,
        timeout: timeoutMs,
        ...(customLookup ? { lookup: customLookup } : {}),
        ...(isHttps ? { servername: parsed.hostname } : {}),
      },
      (res) => {
        const statusCode = res.statusCode ?? 502;
        if (statusCode >= 300 && statusCode < 400 && res.headers.location) {
          res.destroy();
          finishErr(new Error(`Outbound HTTP redirect (${statusCode}) is blocked for SSRF protection.`));
          return;
        }

        const contentLen = Number(res.headers['content-length'] || 0);
        if (Number.isFinite(contentLen) && contentLen > maxBytes) {
          res.destroy();
          finishErr(
            new Error(`Outbound response content-length (${contentLen}) exceeded limit (${maxBytes}).`)
          );
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > maxBytes) {
            res.destroy();
            req.destroy();
            finishErr(
              new Error(`Outbound response stream exceeded maximum allowed size (${maxBytes} bytes).`)
            );
            return;
          }
          chunks.push(chunk);
        });
        res.on('error', (err) => finishErr(err));
        res.on('end', () => {
          if (settled) return;
          settled = true;
          const respHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) {
              for (const item of v) respHeaders.append(k, item);
            } else if (typeof v === 'string') {
              respHeaders.set(k, v);
            }
          }
          const payload = Buffer.concat(chunks);
          // 204/304 responses cannot carry a body in standard Fetch Response constructor
          const noBodyStatus = statusCode === 204 || statusCode === 205 || statusCode === 304;
          resolve(
            new Response(noBodyStatus ? null : payload, {
              status: statusCode,
              statusText: res.statusMessage || '',
              headers: respHeaders,
            })
          );
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      finishErr(new Error(`Outbound request timed out after ${timeoutMs}ms.`));
    });
    req.on('error', (err) => finishErr(err));

    if (init.signal) {
      if (init.signal.aborted) {
        req.destroy();
        finishErr(new Error('Outbound request aborted.'));
        return;
      }
      init.signal.addEventListener(
        'abort',
        () => {
          req.destroy();
          finishErr(new Error('Outbound request aborted.'));
        },
        { once: true }
      );
    }

    if (bodyBuf) {
      req.write(bodyBuf);
    }
    req.end();
  });
}
