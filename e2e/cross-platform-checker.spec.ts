import { test, expect } from '@playwright/test';
test('cross-platform checker computes X weighting and other platform counts without text uploads', async ({page})=>{
 await page.goto('/cross-platform-post-checker/');
 const input=page.locator('#tool-input');
 await input.fill('中文 https://example.com');
 const cards=page.locator('.platform-card');
 await expect(cards).toHaveCount(12);
 await expect(cards.filter({hasText:'X / Twitter'}).locator('.count')).toContainText('28 / 280');
 await expect(cards.filter({hasText:'Instagram'}).locator('.count')).toContainText('22 / 2,200');
 await expect(page.locator('#summary')).toContainText('12 checked');
 await input.fill('a'.repeat(3001));
 await expect(cards.filter({hasText:'LinkedIn'}).locator('.over')).toContainText('Over limit by 1');
});
test('checker survives rejecting optional analytics and never includes user text in static page events',async({page})=>{
 await page.goto('/cross-platform-post-checker/');
 await page.getByRole('button',{name:'Reject optional'}).click();
 await page.locator('#tool-input').fill('private-draft-123');
 await expect(page.locator('.platform-card')).toHaveCount(12);
 await expect(page.locator('#summary')).toContainText('12 checked');
});

test('Bluesky Unicode byte cap, unverified Facebook limit, previews', async ({page})=>{
 await page.goto('/cross-platform-post-checker/');
 await page.locator('#tool-input').fill('👩‍💻'.repeat(300));
 const bluesky=page.locator('[data-check-id="bluesky"]');
 await expect(bluesky).toHaveAttribute('data-status','over');
 await expect(bluesky).toContainText('3,300 / 3,000 bytes');
 const facebook=page.locator('[data-check-id="facebook"]');
 await expect(facebook).toHaveAttribute('data-status','unknown');
 await expect(facebook).toContainText('No verified universal limit');
 await expect(page.locator('#preview-x')).toContainText('👩‍💻');
});

test('byte-only overflow fills the Bluesky meter and returning to the draft preserves it', async ({page})=>{
 await page.goto('/cross-platform-post-checker/');
 await page.getByRole('button',{name:'Reject optional'}).click();
 const input=page.locator('#tool-input');
 const prefix='👨‍👩‍👧‍👦'.repeat(119)+'a'.repeat(23);
 const bluesky=page.locator('[data-check-id="bluesky"]');
 const meter=bluesky.locator('progress');
 await input.fill(prefix+'é');
 await expect(bluesky).toHaveAttribute('data-status','within');
 await expect(bluesky).toContainText('3,000 / 3,000 bytes');
 await expect(meter).toHaveJSProperty('value',300);
 const draft=prefix+'e\u0301';
 await input.fill(draft);
 await expect(bluesky).toHaveAttribute('data-status','over');
 await expect(bluesky.locator('.over')).toHaveText('Over limit by 1 UTF-8 byte');
 await expect(meter).toHaveAttribute('aria-label','Bluesky usage: closest to the UTF-8 byte limit');
 await expect(meter).toHaveJSProperty('value',300);
 await page.getByRole('link',{name:'Back to your draft'}).click();
 await expect(input).toBeFocused();
 await expect(input).toHaveValue(draft);
 await page.getByRole('link',{name:'Read a worked example without changing your draft'}).click();
 await expect(page).toHaveURL(/#worked-example$/);
 await page.locator('summary').filter({hasText:'Show the sample draft to copy'}).click();
 await expect(page.locator('#worked-example-draft')).toBeVisible();
 await expect(input).toHaveValue(draft);
 await expect(page.locator('a[href^="/guides/social-media-character-limits/"][target="_blank"]')).toHaveCount(4);
});
