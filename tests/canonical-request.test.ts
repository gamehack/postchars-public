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
      heading: 'Threads Character Counter (500-Character Reference)',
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
      ['threads-character-counter/index.html', 'Threads Character Counter (500-Character Reference)'],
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
      expect(html).not.toContain('SoftwareApplication');
    }
    const titles = [
      ['threads-character-counter/index.html', 'Threads Counter: 500-Character Reference | PostChars'],
      ['youtube-title-counter/index.html', 'YouTube Title Counter: 100 Characters | PostChars']
    ] as const;
    for (const [file, expectedTitle] of titles) {
      const html = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
      const title = decodeText(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
      expect(title).toBe(expectedTitle);
      expect(html).toContain('property="og:title" content="' + expectedTitle + '"');
    }
    expect(readMetaDescription(readFileSync(new URL('../youtube-title-counter/index.html', import.meta.url), 'utf8')))
      .toBe('Check a YouTube video title against the documented 100-character limit. Counts visible characters in your browser; this is not the description field.');
    expect(pageData.threadsCharacterCounter.faqs.map((faq) => faq.question)).toEqual([
      'What is the Threads character limit?',
      'How are Threads characters counted here?',
      'Do links use the X 23-character weight?',
      'Is this an official Threads or Meta tool?',
      'Is my Threads draft uploaded?',
      'Can I check the same draft on X, Instagram, or LinkedIn?'
    ]);
    expect(pageData.youtubeTitleCounter.faqs.at(-1)).toMatchObject({
      question: 'How are title characters counted here?',
      answer: 'This page counts visible grapheme clusters against the documented 100-character title limit, the same planning unit the cross-platform checker uses for the YouTube title field. YouTube Studio’s own counter is the final authority.'
    });
    const home = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(home).toContain('href="/threads-character-counter/">Threads Counter');
    expect(home).toContain('href="/youtube-title-counter/">YouTube Title Counter');
    const articles = readFileSync(new URL('../src/page-articles.tsx', import.meta.url), 'utf8');
    expect(articles.split('/threads-character-counter/').length - 1).toBeGreaterThanOrEqual(3);
  });

  it('keeps the cross-platform checker copy, static 12-field table and careful limits', () => {
    const html = readFileSync(new URL('../cross-platform-post-checker/index.html', import.meta.url), 'utf8');
    const title = decodeText(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
    expect(title).toBe('Cross-Platform Post Checker: 12 Fields | PostChars');
    expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(html).toContain('property="og:title" content="Cross-Platform Post Checker: 12 Fields | PostChars"');
    expect(readMetaDescription(html)).toBe('Compare 12 social and messaging fields, including X weighted rules, Bluesky UTF-8 and scoped Reddit, Facebook and Pinterest references. Free and private.');
    expect(html).toContain('<h1>Cross-Platform Post Checker for 12 Social and Messaging Fields</h1>');
    expect(html).not.toContain('SoftwareApplication');
    expect(html).toContain('"description":"Compare 12 social and messaging fields, including X weighted rules, Bluesky UTF-8 and scoped Reddit, Facebook and Pinterest references. Free and private."');
    expect(html).toContain('"@type":"HowTo"');
    expect(html).toContain('"@type":"BreadcrumbList"');
    expect(html).toContain('Paste the draft exactly as you intend to publish it, including links, mentions, hashtags and line breaks.');
    const table = html.match(/<table\b[^>]*\bid="field-guide"[\s\S]*?<\/table>/i);
    expect(table?.[0].match(/<tr><td>/g)).toHaveLength(12);
    expect(table?.[0]).toContain('Planning reference for a standard post');
    expect(table?.[0]).toContain('not a verified universal title cap');
    expect(table?.[0]).toContain('No verified universal cap');
    expect(table?.[0]).toContain('Not the description, and not a mobile truncation cutoff');
    expect(table?.[0]).not.toMatch(/40\s*[–-]\s*50|under-70|under 70/);
    for (const href of [
      '/reddit-title-character-counter/',
      '/facebook-post-character-counter/',
      '/pinterest-description-counter/',
      '/threads-character-counter/',
      '/youtube-title-counter/',
      '/youtube-description-counter/',
      '/guides/social-media-character-limits/'
    ]) {
      expect(html).toContain('href="' + href + '"');
    }
    for (const question of [
      'Is the same text valid everywhere?',
      'Is my text uploaded?',
      'Why are counts different?',
      'Which 12 fields does this checker compare?',
      'Which limits are official, and which are only planning references?',
      'Is the YouTube description one of the 12 fields?'
    ]) {
      expect(html).toContain('<h3>' + question + '</h3>');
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
