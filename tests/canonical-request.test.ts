import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DESCRIPTION_MAX, TITLE_MAX, decodeText, readMetaDescription } from '../scripts/jsonld-coverage.mjs';
import {
  HSTS_VALUE,
  canonicalRedirectResponse,
  canonicalRedirectTarget,
  ensureSecurityHeaders,
  isTrackingParam
} from '../functions/canonical-request.js';

function headers(values: Record<string, string>) {
  return new Headers(values);
}

describe('canonical request redirects', () => {
  it('sends plain HTTP on the apex to HTTPS', () => {
    expect(canonicalRedirectTarget('http://postchars.com/', headers({ 'cf-visitor': '{"scheme":"http"}' })))
      .toBe('https://postchars.com/');
  });

  it('sends www to the HTTPS apex in one hop', () => {
    expect(canonicalRedirectTarget('https://www.postchars.com/readability-checker/?utm_source=google', headers({ host: 'www.postchars.com' })))
      .toBe('https://postchars.com/readability-checker/');
  });

  it('strips marketing parameters and keeps application parameters', () => {
    const target = canonicalRedirectTarget(
      'https://postchars.com/keyword-density-checker/?utm_source=newsletter&privacy=1&gclid=abc&ad_debug=1&fbclid=z',
      headers({ 'cf-visitor': '{"scheme":"https"}' })
    );
    const url = new URL(target || '');
    expect(url.origin + url.pathname).toBe('https://postchars.com/keyword-density-checker/');
    expect(url.searchParams.get('privacy')).toBe('1');
    expect(url.searchParams.get('ad_debug')).toBe('1');
    expect(url.searchParams.has('utm_source')).toBe(false);
    expect(url.searchParams.has('gclid')).toBe(false);
    expect(url.searchParams.has('fbclid')).toBe(false);
  });

  it('leaves a clean HTTPS URL alone', () => {
    expect(canonicalRedirectTarget('https://postchars.com/text-diff-checker/', headers({ host: 'postchars.com' }))).toBeNull();
  });

  it('does not send preview or ad-frame hosts to the apex', () => {
    expect(canonicalRedirectTarget('https://preview-fixture.pages.dev/native-ad-frame.html', headers({ host: 'preview-fixture.pages.dev' }))).toBeNull();
    expect(canonicalRedirectTarget('https://abc.pages.dev/guide-ad-frame.html?utm_source=x', headers({ host: 'abc.pages.dev' })))
      .toBe('https://abc.pages.dev/guide-ad-frame.html');
  });

  it('upgrades HTTP when the URL was rewritten but CF-Visitor is still http', () => {
    expect(canonicalRedirectTarget('https://postchars.com/privacy/', headers({ 'cf-visitor': '{"scheme":"http"}', host: 'postchars.com' })))
      .toBe('https://postchars.com/privacy/');
  });

  it('treats every utm_* name as a tracking parameter', () => {
    expect(isTrackingParam('UTM_Campaign')).toBe(true);
    expect(isTrackingParam('privacy')).toBe(false);
    expect(isTrackingParam('ad_debug')).toBe(false);
  });

  it('returns a 301 with HSTS only when the redirect response is HTTPS', () => {
    const httpsRedirect = canonicalRedirectResponse('https://postchars.com/?utm_medium=email', headers({ host: 'postchars.com' }));
    expect(httpsRedirect?.status).toBe(301);
    expect(httpsRedirect?.headers.get('location')).toBe('https://postchars.com/');
    expect(httpsRedirect?.headers.get('strict-transport-security')).toBe(HSTS_VALUE);

    const httpRedirect = canonicalRedirectResponse('http://postchars.com/', headers({ 'cf-visitor': '{"scheme":"http"}' }));
    expect(httpRedirect?.status).toBe(301);
    expect(httpRedirect?.headers.get('location')).toBe('https://postchars.com/');
    expect(httpRedirect?.headers.get('strict-transport-security')).toBeNull();

    const preview = canonicalRedirectResponse('https://abc.pages.dev/?utm_source=preview', headers({ host: 'abc.pages.dev' }));
    expect(preview?.headers.get('location')).toBe('https://abc.pages.dev/');
    expect(preview?.headers.get('strict-transport-security')).toBeNull();
  });

  it('adds missing security headers on HTTPS responses and does not duplicate them', () => {
    const bare = new Response('ok', { status: 200, headers: { 'content-type': 'text/html' } });
    const secured = ensureSecurityHeaders(bare, true);
    expect(secured.headers.get('strict-transport-security')).toBe(HSTS_VALUE);
    expect(secured.headers.get('x-content-type-options')).toBe('nosniff');
    const again = ensureSecurityHeaders(secured, true);
    expect(again).toBe(secured);
  });

  it('does not attach HSTS to an HTTP pass-through', () => {
    const secured = ensureSecurityHeaders(new Response('ok'), false);
    expect(secured.headers.get('strict-transport-security')).toBeNull();
    expect(secured.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('static SEO configuration', () => {
  it('publishes HSTS from the Pages headers file', () => {
    const file = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
    expect(file).toContain('Strict-Transport-Security: ' + HSTS_VALUE);
  });

  it('keeps ad frames and static assets out of the HTML redirect function', () => {
    const routes = JSON.parse(readFileSync(new URL('../public/_routes.json', import.meta.url), 'utf8'));
    expect(routes.version).toBe(1);
    expect(routes.include).toContain('/*');
    expect(routes.exclude).toEqual(expect.arrayContaining([
      '/native-ad-frame.html',
      '/guide-ad-frame.html',
      '/assets/*'
    ]));
  });

  it('keeps impression-page titles and descriptions within the audit limits', () => {
    const pages = [
      ['readability-checker/index.html', 'readability check', 'Readability Checker'],
      ['text-diff-checker/index.html', 'text compare', 'Text Diff Checker'],
      ['keyword-density-checker/index.html', 'word density', 'Keyword Density Checker']
    ] as const;
    for (const [file, phrase, h1Start] of pages) {
      const html = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
      const title = decodeText(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
      const description = readMetaDescription(html);
      expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
      expect(description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(title.toLowerCase()).toContain(phrase);
      expect(html).toContain('<h1>' + h1Start);
      expect(html.toLowerCase()).toContain(phrase);
    }
  });
});
