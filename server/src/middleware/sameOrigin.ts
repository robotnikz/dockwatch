import type { NextFunction, Request, Response } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function configuredOrigins(): Set<string> {
  return new Set(
    String(process.env.DOCKWATCH_CORS_ORIGINS || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

function allowAllOrigins(): boolean {
  return String(process.env.DOCKWATCH_CORS_ALLOW_ALL || '').trim().toLowerCase() === 'true';
}

function requestHost(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  return (forwarded || String(req.headers.host || '')).toLowerCase();
}

/**
 * CSRF guard for state-changing API requests.
 *
 * The session cookie is SameSite=lax, which still lets any *same-site* page (another
 * port on the same host, a sibling subdomain) submit a plain form POST with the cookie
 * attached. Actions such as up/down/restart/self-update need no body, so such a POST
 * would run them. Browsers send Origin (and Sec-Fetch-Site) on every POST/PUT/DELETE;
 * we only accept requests from DockWatch's own origin or an origin listed in
 * DOCKWATCH_CORS_ORIGINS. Requests without these headers come from non-browser
 * clients (curl, scripts) and cannot carry a victim's cookie, so they pass.
 */
export function sameOriginGuard(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method) || allowAllOrigins()) {
    next();
    return;
  }

  const origin = req.headers.origin;
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();

  if (origin && origin !== 'null') {
    if (configuredOrigins().has(origin)) {
      next();
      return;
    }
    let originHost = '';
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      // Malformed Origin: treat as foreign.
    }
    if (originHost && originHost === requestHost(req)) {
      next();
      return;
    }
  } else if (!origin && (!fetchSite || fetchSite === 'same-origin' || fetchSite === 'none')) {
    next();
    return;
  }

  res.status(403).json({ error: 'Cross-origin request rejected', code: 'ORIGIN_REJECTED' });
}
