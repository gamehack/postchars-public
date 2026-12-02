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
import { pageData, toolCards } from '../src/catalog';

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

  it('redirects /x-character-counter with and without a trailing slash', () => {
    expect(canonicalRedirectTarget('https://postchars.com/x-character-counter', headers({ host: 'postchars.com' })))
      .toBe('https://postchars.com/twitter-character-counter/');
    expect(canonicalRedirectTarget('https://postchars.com/x-character-counter/', headers({ host: 'postchars.com' })))
      .toBe('https://postchars.com/twitter-character-counter/');
  });

  it('folds canonical host, HTTPS and query stripping into the legacy X redirect', () => {
    expect(canonicalRedirectTarget(
      'http://www.postchars.com/x-character-counter/?utm_source=google&privacy=1&gclid=abc',
      headers({ host: 'www.postchars.com', 'cf-visitor': '{"scheme":"http"}' })
    )).toBe('https://postchars.com/twitter-character-counter/?privacy=1');

    const response = canonicalRedirectResponse(
      'https://postchars.com/x-character-counter/?fbclid=z&ad_debug=1',
      headers({ host: 'postchars.com' })
    );
    expect(response?.status).toBe(301);
    expect(response?.headers.get('location')).toBe('https://postchars.com/twitter-character-counter/?ad_debug=1');
    expect(response?.headers.get('strict-transport-security')).toBe(HSTS_VALUE);
  });

  it('rewrites the legacy X path on preview hosts without sending them to the apex', () => {
    expect(canonicalRedirectTarget(
      'https://preview-fixture.pages.dev/x-character-counter/?utm_source=x',
      headers({ host: 'preview-fixture.pages.dev' })
    )).toBe('https://preview-fixture.pages.dev/twitter-character-counter/');
  });

  it('does not redirect the canonical X counter or a longer legacy path', () => {
    expect(canonicalRedirectTarget('https://postchars.com/twitter-character-counter/', headers({ host: 'postchars.com' }))).toBeNull();
    expect(canonicalRedirectTarget('https://postchars.com/x-character-counter/extra', headers({ host: 'postchars.com' }))).toBeNull();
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

  it('publishes Threads and YouTube title counters without a second X page', () => {
    expect(toolCards).toHaveLength(35);
    const hrefs = toolCards.map((tool) => tool.href);
    expect(hrefs).toEqual(expect.arrayContaining([
      '/threads-character-counter/',
      '/youtube-title-counter/',
      '/twitter-character-counter/'
    ]));
    expect(hrefs).not.toContain('/x-character-counter/');
    expect(pageData.threadsCharacterCounter).toMatchObject({
      heading: 'Threads Character Counter',
      defaultPlatform: 'threads'
    });
    expect(pageData.youtubeTitleCounter).toMatchObject({
      heading: 'YouTube Title Character Counter',
      defaultPlatform: 'youtube'
    });

    const sitemap = readFileSync(new URL('../public/sitemap.xml', import.meta.url), 'utf8');
    expect(sitemap).not.toContain('/x-character-counter');
    expect(sitemap).toContain('<loc>https://postchars.com/threads-character-counter/</loc><lastmod>2026-12-02</lastmod>');
    expect(sitemap).toContain('<loc>https://postchars.com/youtube-title-counter/</loc><lastmod>2026-12-02</lastmod>');

    for (const [file, h1] of [
      ['threads-character-counter/index.html', 'Threads Character Counter'],
      ['youtube-title-counter/index.html', 'YouTube Title Character Counter']
    ] as const) {
      const html = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
      const title = decodeText(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
      const description = readMetaDescription(html);
      const og = decodeText(html.match(/property="og:description" content="([\s\S]*?)"/i)?.[1] || '');
      expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
      expect(description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(og).toBe(description);
      expect(html).toContain('<h1>' + h1 + '</h1>');
      expect(html).toContain('rel="apple-touch-icon" href="/apple-touch-icon.png"');
      expect(html).toContain('"@type":"WebApplication"');
      expect(html).not.toContain('utm_');
    }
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
