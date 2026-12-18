import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { decodeText } from '../scripts/jsonld-coverage.mjs';
import { pageData } from '../src/catalog';
import { App } from '../src/main';

const directoryHeading = 'One place for everyday text tasks.';
const faqHeading = 'Frequently asked questions';

/** Non-home React tool pages: article H2, optional GO DEEPER H2, then the directory. */
const editorialPages = [
  ['characterCounter', 'How this character counter works, step by step', null],
  ['wordCounter', 'How words, sentences and reading time are counted', null],
  ['twitterCharacterCounter', 'Practical X post examples and editing tips', 'Why URLs and emoji count differently on X'],
  ['threadsCharacterCounter', 'How to check a standard Threads post', 'Where the 500-character Threads reference comes from'],
  ['youtubeTitleCounter', 'How to check a YouTube title before Studio truncates it', 'YouTube title and description limits'],
  ['googleAdsCounter', 'From character limits to headlines that work together', 'Google Ads headline and description limits'],
  ['instagramCaptionCounter', 'How to plan an Instagram caption that fits and gets read', 'What counts toward an Instagram caption?'],
  ['linkedinCharacterCounter', 'Writing a LinkedIn post that fits and is worth expanding', "LinkedIn's 3,000-character post limit"],
  ['textCaseConverter', 'Choosing the right text case, with examples', null],
  ['removeLineBreaks', 'Why copied text breaks, and how to fix it cleanly', null]
] as const;

function renderPage(page: string) {
  return renderToString(createElement(App, { page }));
}

function toolGridMarkup(html: string) {
  const marker = '<div class="tool-grid">';
  const start = html.indexOf(marker);
  if (start < 0) return '';
  let depth = 0;
  for (let i = start; i < html.length; i++) {
    if (html.startsWith('<div', i)) depth += 1;
    else if (html.startsWith('</div>', i)) {
      depth -= 1;
      if (depth === 0) return html.slice(start, i + '</div>'.length);
    }
  }
  return '';
}

describe('editorial-first tool pages', () => {
  it('covers every non-home React tool page and leaves home directory-first', () => {
    expect(editorialPages.map(([page]) => page).sort()).toEqual(
      Object.keys(pageData).filter((page) => page !== 'home').sort()
    );
  });

  it.each(editorialPages)('%s places its article and FAQ before the tool directory', (page, articleHeading, deeperHeading) => {
    const html = renderPage(page);
    const text = decodeText(html);
    const articleAt = text.indexOf(articleHeading);
    const faqAt = text.indexOf(faqHeading);
    const gridAt = text.indexOf(directoryHeading);
    expect(articleAt).toBeGreaterThanOrEqual(0);
    expect(faqAt).toBeGreaterThan(articleAt);
    expect(gridAt).toBeGreaterThan(faqAt);
    if (deeperHeading) {
      const deeperAt = text.indexOf(deeperHeading);
      expect(deeperAt).toBeGreaterThan(faqAt);
      expect(gridAt).toBeGreaterThan(deeperAt);
    } else {
      expect(text).not.toContain('GO DEEPER');
    }

    const grid = toolGridMarkup(html);
    expect(grid.match(/class="tool-card-title"/g)).toHaveLength(35);
    expect(grid).not.toMatch(/<h3\b/i);
  });

  it('keeps the homepage directory ahead of its article and FAQ', () => {
    const html = renderPage('home');
    const text = decodeText(html);
    const articleAt = text.indexOf('Why character counts differ between tools and platforms');
    const faqAt = text.indexOf(faqHeading);
    const gridAt = text.indexOf(directoryHeading);
    expect(gridAt).toBeGreaterThanOrEqual(0);
    expect(articleAt).toBeGreaterThan(gridAt);
    expect(faqAt).toBeGreaterThan(articleAt);

    const grid = toolGridMarkup(html);
    expect(grid.match(/<h3\b/gi)).toHaveLength(35);
    expect(grid).not.toContain('tool-card-title');
    expect(html).toContain('producthunt.com/products/postchars');
    expect(html).not.toContain('api.producthunt.com/widgets/embed-image');
  });
});
