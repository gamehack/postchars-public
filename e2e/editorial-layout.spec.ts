import { expect, test } from '@playwright/test';

const directoryName = 'One place for everyday text tasks.';
const editorialPages = [
  { path: '/character-counter/', article: 'How this character counter works, step by step', deeper: null },
  { path: '/word-counter/', article: 'How words, sentences and reading time are counted', deeper: null },
  { path: '/twitter-character-counter/', article: 'Practical X post examples and editing tips', deeper: 'Why URLs and emoji count differently on X' },
  { path: '/threads-character-counter/', article: 'How to check a standard Threads post', deeper: 'Where the 500-character Threads reference comes from' },
  { path: '/youtube-title-counter/', article: 'How to check a YouTube title before Studio truncates it', deeper: 'YouTube title and description limits' },
  { path: '/google-ads-character-counter/', article: 'From character limits to headlines that work together', deeper: 'Google Ads headline and description limits' },
  { path: '/instagram-caption-counter/', article: 'How to plan an Instagram caption that fits and gets read', deeper: 'What counts toward an Instagram caption?' },
  { path: '/linkedin-character-counter/', article: 'Writing a LinkedIn post that fits and is worth expanding', deeper: "LinkedIn's 3,000-character post limit" },
  { path: '/text-case-converter/', article: 'Choosing the right text case, with examples', deeper: null },
  { path: '/remove-line-breaks/', article: 'Why copied text breaks, and how to fix it cleanly', deeper: null }
] as const;

test('tool pages lead with the article and keep directory card titles unheaded', async ({ page }) => {
  for (const entry of editorialPages) {
    await page.goto(entry.path);
    const article = page.getByRole('heading', { name: entry.article });
    const faq = page.getByRole('heading', { name: 'Frequently asked questions' });
    const directory = page.getByRole('heading', { name: directoryName });
    await expect(article).toBeVisible();
    await expect(faq).toBeVisible();
    await expect(directory).toBeVisible();

    const articleBox = await article.boundingBox();
    const faqBox = await faq.boundingBox();
    const directoryBox = await directory.boundingBox();
    expect(articleBox && faqBox && directoryBox).toBeTruthy();
    expect(articleBox!.y).toBeLessThan(faqBox!.y);
    expect(faqBox!.y).toBeLessThan(directoryBox!.y);

    if (entry.deeper) {
      const deeper = page.getByRole('heading', { name: entry.deeper });
      await expect(deeper).toBeVisible();
      const deeperBox = await deeper.boundingBox();
      expect(deeperBox).toBeTruthy();
      expect(faqBox!.y).toBeLessThan(deeperBox!.y);
      expect(deeperBox!.y).toBeLessThan(directoryBox!.y);
    } else {
      await expect(page.getByText('GO DEEPER')).toHaveCount(0);
    }

    const cards = page.locator('#all-tools .tool-card');
    await expect(cards).toHaveCount(35);
    await expect(page.locator('#all-tools h3')).toHaveCount(0);
    const title = cards.first().locator('.tool-card-title');
    await expect(title).toBeVisible();
    const fontSize = await title.evaluate((node) => getComputedStyle(node).fontSize);
    const fontWeight = await title.evaluate((node) => getComputedStyle(node).fontWeight);
    const color = await title.evaluate((node) => getComputedStyle(node).color);
    expect(['11px', '12px']).toContain(fontSize);
    expect(fontWeight).toBe('800');
    expect(color).toBe('rgb(42, 54, 77)');
  }
});

test('homepage keeps the tool directory ahead of its article', async ({ page }) => {
  await page.goto('/');
  const directory = page.getByRole('heading', { name: directoryName });
  const article = page.getByRole('heading', { name: 'Why character counts differ between tools and platforms' });
  const faq = page.getByRole('heading', { name: 'Frequently asked questions' });
  await expect(directory).toBeVisible();
  const directoryBox = await directory.boundingBox();
  const articleBox = await article.boundingBox();
  const faqBox = await faq.boundingBox();
  expect(directoryBox && articleBox && faqBox).toBeTruthy();
  expect(directoryBox!.y).toBeLessThan(articleBox!.y);
  expect(articleBox!.y).toBeLessThan(faqBox!.y);
  await expect(page.locator('#all-tools h3')).toHaveCount(35);
  await expect(page.locator('#all-tools .tool-card-title')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'See PostChars on Product Hunt (opens in a new tab)' })).toBeVisible();
});
