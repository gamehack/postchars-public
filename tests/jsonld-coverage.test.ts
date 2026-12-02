import { describe, expect, it } from 'vitest';
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  collectSchemaTypes,
  decodeText,
  enrichOrganizations,
  ensureStructuredData,
  extractFaqs,
  isToolPage,
  readMetaDescription,
  readTitle
} from '../scripts/jsonld-coverage.mjs';

const home = `<!doctype html><html lang="en"><head><title>PostChars — Free Character Counter &amp; Text Tools</title>
<meta name="description" content="Free online character and word counters."></head>
<body data-page="home"><main><section class="faq-section"><h2>Frequently asked questions</h2>
<details class="faq-item"><summary>Is PostChars free to use?<span class="faq-plus">+</span></summary><p>Yes. The tools are free.</p></details>
<details class="faq-item"><summary>Is my text uploaded?</summary><p>No. Counting stays in the browser.</p></details>
</section></main></body></html>`;

const tool = `<!doctype html><html lang="en"><head><title>Free Online Character Counter | PostChars</title>
<meta name="description" content="Count every character, including spaces."></head>
<body data-page="characterCounter"><main>
<details class="faq-item"><summary>Does the count include spaces?</summary><p>Yes. Spaces are included. A note about &lt;/script&gt; stays text.</p></details>
</main></body></html>`;

const guide = `<!doctype html><html lang="en"><head><title>Guide | PostChars</title>
<meta name="description" content="A guide.">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"Guide"}</script>
</head><body><main>
<h2>Frequently asked questions</h2>
<h3>Do spaces count?</h3><p>Yes. Ordinary spaces count.</p>
<p>Also useful: another tool.</p>
<h2>Next section</h2><h3>Not a question</h3><p>This sits outside the FAQ.</p>
</main></body></html>`;

describe('search snippet text', () => {
  it('decodes entities and drops the FAQ affordance from visible text', () => {
    expect(TITLE_MAX).toBe(60);
    expect(DESCRIPTION_MAX).toBe(160);
    expect(readTitle(home)).toBe('PostChars — Free Character Counter & Text Tools');
    expect(readTitle(home).length).toBeLessThanOrEqual(TITLE_MAX);
    expect(readMetaDescription(tool)).toBe('Count every character, including spaces.');
    expect(decodeText('Hello <span class="faq-plus">+</span>')).toBe('Hello');
  });
});

describe('structured data coverage', () => {
  it('adds WebSite and FAQPage to the homepage without treating it as an app', () => {
    expect(isToolPage(home, '/')).toBe(false);
    const html = ensureStructuredData(home, 'https://postchars.com/');
    const types = collectSchemaTypes(html);
    expect(types.has('WebSite')).toBe(true);
    expect(types.has('FAQPage')).toBe(true);
    expect(types.has('WebApplication')).toBe(false);
    expect(extractFaqs(html).map((faq) => faq.question)).toEqual([
      'Is PostChars free to use?',
      'Is my text uploaded?'
    ]);
    expect(ensureStructuredData(html, 'https://postchars.com/')).toBe(html);
    const website = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((match) => JSON.parse(match[1]))
      .find((block) => block['@type'] === 'WebSite');
    expect(website?.publisher.logo.url).toBe('https://postchars.com/apple-touch-icon.png');
    expect(website?.publisher.sameAs).toEqual([
      'https://github.com/gamehack/postchars-public',
      'https://www.producthunt.com/posts/postchars'
    ]);
  });

  it('adds WebApplication and FAQPage to a core tool and keeps markup inside JSON', () => {
    expect(isToolPage(tool, '/character-counter/')).toBe(true);
    const html = ensureStructuredData(tool, 'https://postchars.com/character-counter/');
    expect(collectSchemaTypes(html).has('WebApplication')).toBe(true);
    expect(html).toContain('"name":"Free Online Character Counter"');
    expect(html).toContain('\\u003c/script>');
    const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
    const faq = scripts.find((block) => block['@type'] === 'FAQPage');
    expect(faq?.mainEntity[0].acceptedAnswer.text).toContain('</script>');
  });

  it('adds FAQPage beside an existing Article and ignores headings after the FAQ', () => {
    const html = ensureStructuredData(guide, 'https://postchars.com/guides/example/');
    const types = collectSchemaTypes(html);
    expect(types.has('Article')).toBe(true);
    expect(types.has('FAQPage')).toBe(true);
    expect(types.has('WebApplication')).toBe(false);
    expect(extractFaqs(html)).toEqual([{ question: 'Do spaces count?', answer: 'Yes. Ordinary spaces count.' }]);
  });

  it('adds a logo and the public profile links to a PostChars organization', () => {
    const bare = '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"PostChars","url":"https://postchars.com/"}</script>';
    const once = enrichOrganizations(bare);
    expect(enrichOrganizations(once)).toBe(once);
    const data = JSON.parse(once.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    expect(data.logo).toMatchObject({ url: 'https://postchars.com/apple-touch-icon.png', width: 180, height: 180 });
    expect(data.sameAs).toEqual([
      'https://github.com/gamehack/postchars-public',
      'https://www.producthunt.com/posts/postchars'
    ]);
    const other = '<script type="application/ld+json">{"@type":"Organization","name":"Example"}</script>';
    expect(enrichOrganizations(other)).toBe(other);
  });
});
