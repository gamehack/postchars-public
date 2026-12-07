/**
 * Canonical host, scheme and tracking-parameter redirects for Pages.
 * Pure helpers so unit tests can cover the rules without the Workers runtime.
 *
 * Cloudflare's edge "Always Use HTTPS" redirect is not in this repository.
 * If a request still reaches Pages over HTTP, or with a www host or indexing
 * parameters, this module builds one 301 to the HTTPS apex without those
 * parameters. Preview hosts and the ad-frame origin are not rewritten to the
 * apex. privacy=1 and ad_debug=1 are application parameters and are kept.
 * One exact, bounded campaign is retained on its designated guide only.
 */

export const HSTS_VALUE = 'max-age=31536000; includeSubDomains';

const SOCIAL_PILOT_PATH = '/guides/social-media-character-limits/';
const SOCIAL_PILOT_PARAMS = new Map([
  ['utm_source', new Set(['bluesky', 'threads'])],
  ['utm_medium', new Set(['social'])],
  ['utm_campaign', new Set(['postchars_checker_pilot_v2'])],
  ['utm_content', new Set(['url_weight'])]
]);

function hasSocialPilotTags(url) {
  if (url.pathname !== SOCIAL_PILOT_PATH) return false;

  // Reject duplicate or differently cased spellings of the allowed keys.
  const trackingNames = [...url.searchParams.keys()].map((key) => key.toLowerCase());
  return [...SOCIAL_PILOT_PARAMS].every(([key, allowed]) => {
    const values = url.searchParams.getAll(key);
    return values.length === 1 && allowed.has(values[0]) &&
      trackingNames.filter((name) => name === key).length === 1;
  });
}

const PRODUCTION_HOSTS = new Set(['postchars.com', 'www.postchars.com']);

/**
 * Old public paths that must not become a second indexable page.
 * Both slash forms land on the existing canonical tool in one 301,
 * together with the host, HTTPS and tracking-parameter rules below.
 */
const LEGACY_PATHS = new Map([
  ['/x-character-counter', '/twitter-character-counter/'],
  ['/x-character-counter/', '/twitter-character-counter/']
]);

/** Click IDs and linker parameters that create indexed duplicates of a URL. */
const CLICK_IDS = new Set([
  'gclid', 'gbraid', 'wbraid', 'gad_source', 'gad_campaignid', 'dclid',
  'fbclid', 'msclkid', 'twclid', 'ttclid', 'li_fat_id',
  'mc_cid', 'mc_eid', 'igshid', 'yclid',
  '_ga', '_gl'
]);

const SECURITY_HEADERS = [
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=()'],
  ['Content-Security-Policy', "object-src 'none'; base-uri 'self'; form-action 'self'"],
  ['Strict-Transport-Security', HSTS_VALUE]
];

export function isTrackingParam(name) {
  const key = String(name).toLowerCase();
  return key.startsWith('utm_') || CLICK_IDS.has(key);
}

function toHeaders(source) {
  if (!source) return new Headers();
  if (typeof source.get === 'function') return source;
  return new Headers(source);
}

function headerScheme(headers) {
  const visitor = headers.get('cf-visitor');
  if (visitor) {
    try {
      const parsed = JSON.parse(visitor);
      if (parsed && (parsed.scheme === 'http' || parsed.scheme === 'https')) return parsed.scheme;
    } catch {
      // Ignore a malformed CF-Visitor value and fall through.
    }
  }
  const forwarded = headers.get('x-forwarded-proto');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim().toLowerCase();
    if (first === 'http' || first === 'https') return first;
  }
  return '';
}

export function requestScheme(requestUrl, headerSource) {
  const headers = toHeaders(headerSource);
  return headerScheme(headers) || (new URL(requestUrl).protocol === 'http:' ? 'http' : 'https');
}

function requestHost(requestUrl, headers) {
  const raw = headers.get('host') || new URL(requestUrl).host;
  return raw.split(':')[0].toLowerCase();
}

/** HSTS belongs on the production apex and www, not on pages.dev previews. */
export function shouldSendHsts(requestUrl, headerSource) {
  const headers = toHeaders(headerSource);
  return requestScheme(requestUrl, headerSource) === 'https' && PRODUCTION_HOSTS.has(requestHost(requestUrl, headers));
}

/**
 * @param {string} requestUrl
 * @param {Headers | Record<string, string> | undefined} headerSource
 * @returns {string | null} Absolute URL to 301 to, or null when the request is already canonical.
 */
export function canonicalRedirectTarget(requestUrl, headerSource) {
  const headers = toHeaders(headerSource);
  const current = new URL(requestUrl);
  const host = requestHost(requestUrl, headers);
  const scheme = headerScheme(headers) || (current.protocol === 'http:' ? 'http' : 'https');

  const effective = new URL(current.href);
  effective.protocol = scheme === 'http' ? 'http:' : 'https:';
  if (headers.get('host')) {
    const [name, port] = headers.get('host').split(':');
    effective.hostname = name.toLowerCase();
    effective.port = port || '';
  }

  const target = new URL(effective.href);
  if (PRODUCTION_HOSTS.has(host)) {
    target.protocol = 'https:';
    target.hostname = 'postchars.com';
    target.port = '';
  }

  const retainSocialPilotTags = hasSocialPilotTags(target);
  for (const key of [...target.searchParams.keys()]) {
    if (isTrackingParam(key) && !(retainSocialPilotTags && SOCIAL_PILOT_PARAMS.has(key))) {
      target.searchParams.delete(key);
    }
  }

  const legacyPath = LEGACY_PATHS.get(target.pathname);
  if (legacyPath) target.pathname = legacyPath;

  if (target.href === effective.href) return null;
  return target.href;
}

export function canonicalRedirectResponse(requestUrl, headerSource) {
  const location = canonicalRedirectTarget(requestUrl, headerSource);
  if (!location) return null;
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'public, max-age=3600'
  });
  // HSTS is ignored on plain HTTP, and includeSubDomains must not be sent
  // from a pages.dev host. Other security headers still go on HTTPS redirects.
  if (requestScheme(requestUrl, headerSource) === 'https') {
    for (const [name, value] of SECURITY_HEADERS) {
      if (name === 'Strict-Transport-Security' && !shouldSendHsts(requestUrl, headerSource)) continue;
      headers.set(name, value);
    }
  }
  return new Response(null, { status: 301, headers });
}

/**
 * Pages does not apply public/_headers to responses produced by a Function.
 * Add the static security headers, including HSTS, when the asset response
 * does not already have them. Never overwrite a more specific policy.
 */
export function ensureSecurityHeaders(response, https) {
  const headers = new Headers(response.headers);
  let changed = false;
  for (const [name, value] of SECURITY_HEADERS) {
    if (name === 'Strict-Transport-Security' && !https) continue;
    if (!headers.has(name)) {
      headers.set(name, value);
      changed = true;
    }
  }
  if (!changed) return response;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
