import type { Request, Response, NextFunction } from 'express';

export const BASE_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self), payment=(self)',
};

export function isHttpsRequest(req: {
  secure?: boolean;
  protocol?: string;
  headers?: Record<string, string | string[] | undefined>;
}): boolean {
  if (req.secure) return true;
  if (typeof req.protocol === 'string' && req.protocol.toLowerCase() === 'https') return true;
  const rawProto = req.headers?.['x-forwarded-proto'];
  const protoStr = Array.isArray(rawProto) ? rawProto[0] : rawProto;
  if (typeof protoStr === 'string') {
    const first = protoStr.split(',')[0].trim().toLowerCase();
    if (first === 'https') return true;
  }
  return false;
}

export function buildSecurityHeaders(isHttps: boolean): Record<string, string> {
  if (isHttps) {
    return {
      ...BASE_SECURITY_HEADERS,
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    };
  }
  return { ...BASE_SECURITY_HEADERS };
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  const headers = buildSecurityHeaders(isHttpsRequest(req));
  for (const [name, value] of Object.entries(headers)) {
    res.setHeader(name, value);
  }
  next();
}
