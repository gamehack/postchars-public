import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decodeText, readMetaDescription } from './jsonld-coverage.mjs';

const sitemap = await readFile(join(process.cwd(), 'dist', 'sitemap.xml'), 'utf8');
const urls = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((match) => {
  const loc = match[1].match(/<loc>([^<]+)<\/loc>/)?.[1];
  if (!loc) throw new Error('Sitemap entry is missing a location');
  if (!/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(match[1])) throw new Error('Sitemap entry is missing lastmod: ' + loc);
  return loc;
});
if (urls.length !== 51) throw new Error('Expected 51 canonical URLs; found ' + urls.length);

const seenDescriptions = new Map();
let checkedPrerenders = 0;
for (const url of urls) {
  const parsed = new URL(url);
  if (parsed.origin !== 'https://postchars.com') {
    throw new Error('Sitemap contains an unexpected origin: ' + url);
  }

  const path = parsed.pathname === '/' ? 'index.html' : parsed.pathname.slice(1) + 'index.html';
  const html = await readFile(join(process.cwd(), 'dist', path), 'utf8');
  if (!html.includes('<link rel="canonical" href="' + url + '"')) {
    throw new Error('Canonical URL mismatch for ' + path);
  }
  if (!/<h1(?:\s|>)/i.test(html)) throw new Error('Missing H1 in ' + path);
  if (!html.includes('name="description"')) throw new Error('Missing meta description in ' + path);
  const description = readMetaDescription(html);
  const ogTag = html.match(/<meta\b[^>]*property=["']og:description["'][^>]*>/i);
  const ogDescription = ogTag ? decodeText(ogTag[0].match(/\bcontent=["']([\s\S]*?)["']/i)?.[1] ?? '') : '';
  if (!ogDescription) throw new Error('Missing og:description in ' + path);
  if (ogDescription !== description) throw new Error('og:description does not match the meta description in ' + path);
  if (seenDescriptions.has(ogDescription)) throw new Error('Duplicate description at ' + url + ' and ' + seenDescriptions.get(ogDescription));
  seenDescriptions.set(ogDescription, url);
  if (!html.includes('href="/favicon.ico"') || !html.includes('rel="apple-touch-icon" href="/apple-touch-icon.png"') || !html.includes('href="/favicon.svg"')) {
    throw new Error('Missing favicon or apple touch icon link in ' + path);
  }
  if (!html.includes('property="og:image" content="https://postchars.com/postchars-og.png"')) throw new Error('Missing social sharing cover for ' + path);
  if (!html.includes('name="twitter:card" content="summary_large_image"')) throw new Error('Missing large Twitter card for ' + path);
  const adPattern = new RegExp(
    '(?:ca-' + 'pub-\\d{10,})|googlesyndication\\.com/pagead/js/adsbygoogle\\.js|' +
    '(?:highrevenueformat|profitableratecpmnetwork)\\.com|(?:guide|native)-ad-frame\\.html',
    'i'
  );
  if (adPattern.test(html) || html.includes('class="guide-ad-slot"')) {
    throw new Error('Public build must not include publisher-specific advertising integrations: ' + path);
  }
  if (/<meta\b[^>]*name=["']postchars-ga4-id["'][^>]*content=["']G-/i.test(html)) {
    throw new Error('Public build must not include a preconfigured GA4 measurement ID: ' + path);
  }
  if (html.includes('data-page=')) {
    if (!html.includes('data-prerendered="true"')) throw new Error('Not pre-rendered: ' + path);
    if (!html.includes('Frequently asked questions')) throw new Error('Tool page is missing static FAQ: ' + path);
    checkedPrerenders += 1;
  }
}
if (checkedPrerenders !== 11) throw new Error('Expected 11 pre-rendered pages');
const privacyPolicy = await readFile(join(process.cwd(), 'dist', 'privacy/index.html'), 'utf8');
if (!privacyPolicy.includes('Advertising integrations, publisher identifiers, ad-network scripts and ad frames are not included')) {
  throw new Error('Privacy policy must disclose that advertising is disabled in the default public release');
}
if (!privacyPolicy.includes('Google AdSense') || !privacyPolicy.includes('Adsterra')) {
  throw new Error('Privacy policy must name the AdSense and Adsterra placements implemented in this repository');
}
if (!privacyPolicy.includes('does not grant Google ad storage')) {
  throw new Error('Privacy policy must state that the on-site advertising choice does not grant Google ad storage');
}
if (/ca-pub-\d|profitableratecpmnetwork|highrevenueformat|postchars\.pages\.dev/i.test(privacyPolicy)) {
  throw new Error('Privacy policy must describe advertising without embedding production publisher identifiers');
}
console.log('Public deployment configuration verified: no preconfigured analytics IDs or advertising publisher integrations');

const multi = await readFile(join(process.cwd(), 'dist', 'cross-platform-post-checker/index.html'), 'utf8');
if (!multi.includes('id="platform-grid"') || !multi.includes('src="/src/cross-platform-checker.ts"') && !multi.includes('crossPlatformPostChecker-')) throw new Error('Multi-platform checker missing executable entry or results grid');
if (!(await readFile(join(process.cwd(), 'dist', 'index.html'), 'utf8')).includes('href="/cross-platform-post-checker/')) throw new Error('Cross-platform checker missing from home directory');
console.log('SEO output verified: ' + urls.length + ' canonical URLs, ' + checkedPrerenders + ' pre-rendered tool pages');






const platformEditorPages = [
 ['tiktok-caption-counter','social','tiktok'],
 ['bluesky-character-counter','social','bluesky'],
 ['reddit-title-character-counter','social','reddit'],
 ['discord-message-counter','social','discord'],
 ['telegram-bot-message-counter','social','telegram'],
 ['facebook-post-character-counter','social','facebook'],
 ['pinterest-description-counter','social','pinterest'],
 ['x-thread-splitter','thread',''],
 ['identifier-case-converter','identifier',''],
 ['email-url-extractor','extract',''],
 ['syllable-counter','extract','']
];
const newToolHome = await readFile(join(process.cwd(),'dist','index.html'),'utf8');
for(const [slug,mode,key] of platformEditorPages) {
 const html=await readFile(join(process.cwd(),'dist',slug,'index.html'),'utf8');
 if(!html.includes('data-special-tool="'+mode+'"'))throw new Error('Tool mode is not initialized: '+slug);
 if(!html.includes('id="tool-input"'))throw new Error('Missing functional input: '+slug);
 if(!html.includes('/platform-editor-tools.css'))throw new Error('Missing responsive tool layout: '+slug);
 if(!html.includes('application/ld+json'))throw new Error('Missing WebApplication structured data: '+slug);
 if(!html.includes('href="https://postchars.com/'+slug+'/'))throw new Error('Missing canonical URL: '+slug);
 if(!html.includes('data-privacy-open'))throw new Error('Missing consent choices: '+slug);
 if(key && !html.includes('data-social-key="'+key+'"'))throw new Error('Wrong platform rule: '+slug);
 if(!newToolHome.includes('href="/'+slug+'/'))throw new Error('Missing homepage tool link: '+slug);
}
if(!newToolHome.includes('Save version') || !newToolHome.includes('Reading speed') || !newToolHome.includes('Undo'))
 throw new Error('Missing accessible writing history features from React workspace');
console.log('Platform and editing expansion verified: 11 tools linked, 35 directory entries, version controls');

// Completion acceptance: all new tools must ship static indexable HTML,
// functional inputs and a direct link from the prerendered tool directory.
const completionPages = [
 ['sort-lines-alphabetically','list','tool-input'],
 ['text-cleaner-online','cleaner','tool-input'],
 ['unicode-character-inspector','unicode','tool-input'],
 ['detailed-word-counter','stats','tool-input'],
 ['instagram-bio-character-counter','platform','tool-input'],
 ['youtube-description-counter','platform','tool-input'],
 ['linkedin-headline-counter','platform','tool-input']
];
const completionHome = await readFile(join(process.cwd(), 'dist','index.html'),'utf8');
for(const [slug,mode,input] of completionPages) {
 const html=await readFile(join(process.cwd(),'dist',slug,'index.html'),'utf8');
 if(!html.includes('data-completion-tool="'+mode+'"'))throw new Error('Missing working tool mode: '+slug);
 if(!html.includes('id="'+input+'"'))throw new Error('Missing input field: '+slug);
 if(!html.includes('application/ld+json'))throw new Error('Missing WebApplication schema: '+slug);
 if(!html.includes('href="https://postchars.com/'+slug+'/'))throw new Error('Missing canonical URL: '+slug);
 if(!html.includes('/completion-tools.css'))throw new Error('Missing responsive styles: '+slug);
 if(!html.includes('data-privacy-open'))throw new Error('Missing privacy controls: '+slug);
 if(!completionHome.includes('href="/'+slug+'/'))throw new Error('Missing homepage discovery: '+slug);
}
if(!completionHome.includes('id="tool-search"') || !completionHome.includes('id="tool-group"')) throw new Error('Missing searchable tool directory');
if(!completionHome.includes('postchars-draft-enabled-v1') && !(await readFile(join(process.cwd(),'src','main.tsx'),'utf8')).includes('postchars-draft-enabled-v1')) throw new Error('Missing opt-in draft feature');
console.log('Completion acceptance verified: 7 earlier tools, 35 searchable tool cards, opt-in local draft, and structured metadata');

for (const [slug, heading, textareaId, mode] of [
  ['text-diff-checker', 'Text Diff Checker', 'diff-original', 'diff'],
  ['find-and-replace-text', 'Find and Replace Text', 'replace-original', 'replace'],
  ['readability-checker', 'Readability Checker', 'readability-input', 'readability']
]) {
  const html = await readFile(join(process.cwd(), 'dist', slug, 'index.html'), 'utf8');
  if (!html.includes('<h1>'+heading)) throw new Error('Missing search-intent H1: '+slug);
  if (!html.includes('id="'+textareaId+'"')) throw new Error('Missing functional editor input: '+slug);
  if (!html.includes('data-editor-tool="'+mode+'"')) throw new Error('Missing editor initialization: '+slug);
  if (!html.includes('name="description"')) throw new Error('Missing meta description: '+slug);
  if (!html.includes('application/ld+json')) throw new Error('Missing WebApplication schema: '+slug);
  if (!html.includes('href="https://postchars.com/'+slug+'/')) throw new Error('Missing canonical URL: '+slug);
  if (!html.includes('/editor-tools.css') || !html.includes('/growth-tools.css')) throw new Error('Missing editor layout: '+slug);
  if (!html.includes('/guide-consent.js') || !html.includes('data-privacy-open')) throw new Error('Missing privacy controls: '+slug);
}
const editorHome = await readFile(join(process.cwd(), 'dist', 'index.html'), 'utf8');
for (const slug of ['text-diff-checker','find-and-replace-text','readability-checker']) {
  if (!editorHome.includes('href="/'+slug+'/')) throw new Error('New tool is not discoverable from homepage: '+slug);
}
console.log('Editor tool discovery verified: 3 unique interactive pages, privacy controls and homepage links');

for (const [tool, keyword, inputId] of [
  ['sms-character-counter', 'SMS Character Counter', 'tool-text'],
  ['serp-snippet-preview', 'SERP Snippet Preview', 'seo-title'],
  ['keyword-density-checker', 'Keyword Density Checker', 'tool-text']
]) {
  const html = await readFile(join(process.cwd(), 'dist', tool, 'index.html'), 'utf8');
  if (!html.includes('<h1>'+keyword) && !html.includes('<h1>'+keyword+'&')) throw new Error('Missing keyword-oriented H1: '+tool);
  if (!html.includes('id="'+inputId+'"')) throw new Error('Missing usable text input: '+tool);
  if (!html.includes('application/ld+json')) throw new Error('Missing WebApplication structured data: '+tool);
  if (!html.includes('href="https://postchars.com/'+tool+'/')) throw new Error('Missing canonical URL: '+tool);
  if (!html.includes('/growth-tools.css') || !html.includes('data-growth-tool=')) throw new Error('Missing browser utility: '+tool);
  if (!html.includes('/guide-consent.js')) throw new Error('Missing privacy choices: '+tool);
}
const homeGrowth = await readFile(join(process.cwd(), 'dist', 'index.html'), 'utf8');
for (const tool of ['sms-character-counter', 'serp-snippet-preview', 'keyword-density-checker']) {
  if (!homeGrowth.includes('href="/'+tool+'/')) throw new Error('Missing homepage tool link: '+tool);
}
console.log('Competitor-gap tools verified: 3 usable canonical pages linked from homepage');

// The new publishing guides must be prerender-free, discoverable HTML, with
// unique canonical URLs and a direct route back to their interactive tool.
for (const [guide,tool,expectedHeading] of [
  ['guides/linkedin-post-character-limit/index.html','/linkedin-character-counter/','LinkedIn Post Character Limit'],
  ['guides/instagram-caption-character-limit/index.html','/instagram-caption-counter/','Instagram Caption Character Limit'],
  ['guides/social-media-character-limits/index.html','/cross-platform-post-checker/','Social Media Character Limits: 12 Platforms Compared']
]) {
  const html = await readFile(join(process.cwd(), 'dist', guide), 'utf8');
  if (!html.includes('<h1>'+expectedHeading) && !html.includes('<h1>'+expectedHeading+':')) throw new Error('Guide is missing keyword-aligned primary heading: ' + guide);
  if (!html.includes('href="'+tool+'"')) throw new Error('Guide must link to functional counter: ' + guide);
  if (!html.includes('application/ld+json')) throw new Error('Guide is missing Article and Breadcrumb structured data: ' + guide);
  if (!html.includes('https://postchars.com/guides/')) throw new Error('Guide canonical host mismatch: ' + guide);
}
const appHtml = await readFile(join(process.cwd(), 'dist', 'index.html'), 'utf8');
for (const path of ['linkedin-post-character-limit','instagram-caption-character-limit','social-media-character-limits']) {
  const link = '/guides/'+path+'/';
  if (!appHtml.includes('href="'+link+'"')) throw new Error('Home must link to ' + link);
}
for (const [file,guideSlug] of [
  ['linkedin-character-counter/index.html','linkedin-post-character-limit'],
  ['instagram-caption-counter/index.html','instagram-caption-character-limit'],
  ['cross-platform-post-checker/index.html','social-media-character-limits']
]) {
  const html = await readFile(join(process.cwd(), 'dist', file), 'utf8');
  if (!html.includes('href="/guides/'+guideSlug+'/')) throw new Error('Tool must link to its guide: ' + file);
}
console.log('Publishing guide discovery verified: LinkedIn, Instagram and 12-platform limits guide with contextual internal links');
for (const guide of ['guides/twitter-urls-emoji-counting/index.html','guides/linkedin-post-character-limit/index.html','guides/instagram-caption-character-limit/index.html']) {
  const html = await readFile(join(process.cwd(), 'dist', guide), 'utf8');
  if (!html.includes('href="/cross-platform-post-checker/')) throw new Error('Social guide must link to cross-platform checker: ' + guide);
}


for (const guide of ['guides/google-ads-character-limits/index.html', 'guides/twitter-urls-emoji-counting/index.html', 'guides/social-media-character-limits/index.html']) {
  const html = await readFile(join(process.cwd(), 'dist', guide), 'utf8');
  if (!html.includes('/analytics-config.js')) throw new Error('Missing centralized optional analytics config in ' + guide);
  if (!html.includes('/guide-consent.js')) throw new Error('Guide consent controller missing in ' + guide);
  if (html.includes('/guide-ad-config.js') || html.includes('guide-ad-slot')) {
    throw new Error('Editorial guides must not contain publisher-specific ad configuration or ad slots: ' + guide);
  }
  if (!html.includes('application/ld+json')) throw new Error('Missing Article structured data in ' + guide);
  if (!html.includes('data-privacy-open')) throw new Error('Missing privacy controls in ' + guide);
}
const guideConsent = await readFile(join(process.cwd(), 'dist', 'guide-consent.js'), 'utf8');
if (!guideConsent.includes('function loadAnalytics()')) throw new Error('Optional analytics consent controller missing');
if (/adsbygoogle|googlesyndication|highrevenueformat|profitableratecpmnetwork/i.test(guideConsent)) {
  throw new Error('Public guide consent must not contain account-specific provider URLs');
}
if (!guideConsent.includes('if(guideAd.enabled&&settings.advertising)loadAd();else unloadAd()')) {
  throw new Error('Optional guide ad consent gate missing');
}
if (!guideConsent.includes("guidePath.includes('social-media-character-limits')?'social_media_limits'")) throw new Error('Social limits guide analytics classification missing');
if (!guideConsent.includes('cross-platform-post-checker')) throw new Error('Cross-platform guide tool click tracking missing');
console.log('Editorial guides verified: Article schema, privacy controls and opt-in analytics; no advertising integrations');

// Search intent and contextual topic-cluster acceptance. This runs against
// built, prerendered HTML rather than React source or a head-only shell.
const intentPages = [
  ['/', 'Free Character Counter & Text Tools', ['/cross-platform-post-checker/', '/character-counter/', '/google-ads-character-counter/']],
  ['/character-counter/', 'Free Online Character Counter', ['/cross-platform-post-checker/', '/readability-checker/']],
  ['/word-counter/', 'Free Online Word Counter', ['/readability-checker/']],
  ['/instagram-caption-counter/', 'Instagram Caption Character Counter', ['/guides/instagram-caption-character-limit/']],
  ['/google-ads-character-counter/', 'Google Ads Character Counter', ['/guides/google-ads-character-limits/', '/serp-snippet-preview/']],
  ['/guides/google-ads-character-limits/', 'Google Ads Character Limits', ['/google-ads-character-counter/', '/serp-snippet-preview/']],
  ['/cross-platform-post-checker/', 'Cross-Platform Post Checker', ['/guides/social-media-character-limits/', '/twitter-character-counter/', '/instagram-caption-counter/']],
  ['/readability-checker/', 'Readability Checker', ['/word-counter/', '/keyword-density-checker/', '/serp-snippet-preview/']],
  ['/serp-snippet-preview/', 'SERP Snippet Preview', ['/readability-checker/', '/keyword-density-checker/']]
];
for (const [pathname, keyword, internalHrefs] of intentPages) {
  const file = join(process.cwd(), 'dist', pathname === '/' ? 'index.html' : pathname.slice(1) + 'index.html');
  const html = await readFile(file, 'utf8');
  const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.replaceAll('&amp;', '&') ?? '';
  const headings = [...html.matchAll(/<h1(?:\s[^>]*)?>([\s\S]*?)<\/h1>/gi)];
  if (headings.length !== 1) throw new Error('Expected one H1 on SEO priority page: ' + pathname);
  const h1 = headings[0][1].replace(/<[^>]+>/g, '').replaceAll('&amp;', '&');
  if (!title.toLowerCase().includes(keyword.toLowerCase().slice(0, keyword.length > 42 ? 32 : keyword.length))) {
    throw new Error('Priority title misses search intent: ' + pathname + ' → ' + keyword);
  }
  if (!h1.toLowerCase().includes(keyword.toLowerCase().slice(0, keyword.length > 42 ? 32 : keyword.length))) {
    throw new Error('Priority H1 misses search intent: ' + pathname + ' → ' + keyword);
  }
  for (const href of internalHrefs) {
    if (!html.includes('href="' + href + '"')) throw new Error('Missing topic-cluster link: ' + pathname + ' → ' + href);
  }
}
const snippet = await readFile(join(process.cwd(), 'dist', 'serp-snippet-preview/index.html'), 'utf8');
for (const id of ['preview-desktop', 'preview-mobile', 'serp-preview', 'sample-button']) {
  if (!snippet.includes('id="' + id + '"')) throw new Error('SERP preview control missing: ' + id);
}
const readability = await readFile(join(process.cwd(), 'dist', 'readability-checker/index.html'), 'utf8');
if (!readability.toLowerCase().includes('flesch-kincaid grade level') || !readability.includes('What does my Flesch Reading Ease score mean?')) {
  throw new Error('Readability search-intent explanations missing');
}
console.log('SEO intent audit passed: 9 priority pages, contextual clusters and SERP preview controls');

const coreSchema = [
  ['index.html', ['WebSite', 'FAQPage']],
  ['character-counter/index.html', ['WebApplication', 'FAQPage']],
  ['word-counter/index.html', ['WebApplication', 'FAQPage']],
  ['twitter-character-counter/index.html', ['WebApplication', 'FAQPage']],
  ['google-ads-character-counter/index.html', ['WebApplication', 'FAQPage']],
  ['instagram-caption-counter/index.html', ['WebApplication', 'FAQPage']],
  ['linkedin-character-counter/index.html', ['WebApplication', 'FAQPage']],
  ['text-case-converter/index.html', ['WebApplication', 'FAQPage']],
  ['remove-line-breaks/index.html', ['WebApplication', 'FAQPage']],
  ['cross-platform-post-checker/index.html', ['WebApplication', 'FAQPage']],
  ['threads-character-counter/index.html', ['WebApplication', 'FAQPage']],
  ['youtube-title-counter/index.html', ['WebApplication', 'FAQPage']]
];
for (const [file, requiredTypes] of coreSchema) {
  const html = await readFile(join(process.cwd(), 'dist', file), 'utf8');
  for (const type of requiredTypes) {
    if (!html.includes('"@type":"' + type + '"')) throw new Error('Missing ' + type + ' JSON-LD on ' + file);
  }
}
console.log('Core structured data verified: WebSite on the homepage, WebApplication and FAQPage on 11 tool pages');

function pngSize(buffer, label) {
  if (buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error(label + ' is not a PNG');
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
}
const appleIcon = await readFile(join(process.cwd(), 'dist', 'apple-touch-icon.png'));
const [appleWidth, appleHeight] = pngSize(appleIcon, 'apple-touch-icon.png');
if (appleWidth !== 180 || appleHeight !== 180) throw new Error('apple-touch-icon.png must be 180x180');
const faviconIco = await readFile(join(process.cwd(), 'dist', 'favicon.ico'));
if (faviconIco.subarray(0, 4).toString('hex') !== '00000100') throw new Error('favicon.ico is not an ICO file');
const routes = JSON.parse(await readFile(join(process.cwd(), 'dist', '_routes.json'), 'utf8'));
for (const pattern of ['/*.ico', '/*.png', '/*.txt', '/favicon.ico', '/apple-touch-icon.png', '/llms.txt']) {
  if (!routes.exclude.includes(pattern)) throw new Error('Pages function routes no longer exclude ' + pattern);
}
const headers = await readFile(join(process.cwd(), 'dist', '_headers'), 'utf8');
if (!/\/llms\.txt\s+Content-Type:\s*text\/plain;\s*charset=utf-8/i.test(headers)) {
  throw new Error('llms.txt must be served as text/plain; charset=utf-8');
}
const llms = await readFile(join(process.cwd(), 'dist', 'llms.txt'), 'utf8');
if (!llms.startsWith('# PostChars\n')) throw new Error('llms.txt is missing its title');
if (/utm_/i.test(llms)) throw new Error('llms.txt must use canonical links without campaign parameters');

const catalog = await readFile(join(process.cwd(), 'src', 'catalog.ts'), 'utf8');
const toolBlock = catalog.slice(catalog.indexOf('export const toolCards'), catalog.indexOf('export const toolGroups'));
const toolCount = [...toolBlock.matchAll(/href:\s*'\/[^']+\/'/g)].length;
const rules = await readFile(join(process.cwd(), 'src', 'cross-platform-rules.ts'), 'utf8');
const idBlock = rules.slice(rules.indexOf('export const CROSS_PLATFORM_IDS'), rules.indexOf('export const MAIN_PLATFORMS'));
const platformCount = [...idBlock.matchAll(/'([a-z]+)'/g)].length;
if (toolCount < 30 || platformCount !== 12) throw new Error('Unexpected tool or platform count: ' + toolCount + ' tools, ' + platformCount + ' platforms');
const homeHtml = await readFile(join(process.cwd(), 'dist', 'index.html'), 'utf8');
const aboutHtml = await readFile(join(process.cwd(), 'dist', 'about', 'index.html'), 'utf8');
for (const [label, text] of [['homepage', homeHtml], ['about', aboutHtml], ['llms.txt', llms]]) {
  if (!text.includes(toolCount + ' free') || !text.includes(platformCount + ' social')) {
    throw new Error(label + ' does not state the ' + toolCount + ' tools and ' + platformCount + ' social fields consistently');
  }
}
if (/more than thirty/i.test(aboutHtml) || /more than thirty/i.test(homeHtml)) {
  throw new Error('Product copy still uses a vague tool count');
}
const aboutOrg = [...aboutHtml.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
  .map((match) => JSON.parse(match[1]))
  .find((block) => block.mainEntity?.['@type'] === 'Organization');
if (aboutOrg?.mainEntity?.logo?.url !== 'https://postchars.com/apple-touch-icon.png') throw new Error('About organization is missing its logo');
for (const profile of ['https://github.com/gamehack/postchars-public', 'https://www.producthunt.com/posts/postchars']) {
  if (!aboutOrg?.mainEntity?.sameAs?.includes(profile)) throw new Error('About organization sameAs is missing ' + profile);
  if (!aboutHtml.includes('href="' + profile + '"')) throw new Error('About page does not link to ' + profile);
}

function visibleMain(html) {
  const main = (html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, '').match(/<main[\s\S]*<\/main>/i) || [''])[0];
  return decodeText(main);
}
function collectHowTos(html) {
  const found = [];
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const data = JSON.parse(match[1]);
    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(visit); return; }
      if (node['@type'] === 'HowTo') found.push(node);
      Object.values(node).forEach(visit);
    };
    visit(data);
  }
  return found;
}
const howToPages = [
  'guides/how-to-write-an-x-thread/index.html',
  'guides/google-ads-rsa-headlines/index.html',
  'guides/linkedin-hook-see-more/index.html',
  'guides/youtube-title-description-best-practices/index.html',
  'guides/twitter-urls-emoji-counting/index.html'
];
for (const file of howToPages) {
  const html = await readFile(join(process.cwd(), 'dist', file), 'utf8');
  const howTos = collectHowTos(html);
  if (!howTos.length) throw new Error('Procedural guide is missing HowTo structured data: ' + file);
  const visible = visibleMain(html);
  for (const howTo of howTos) {
    if (!howTo.name || !visible.includes(decodeText(howTo.name))) throw new Error('HowTo name is not visible on ' + file);
    const steps = Array.isArray(howTo.step) ? howTo.step : [];
    if (steps.length < 3) throw new Error('HowTo on ' + file + ' does not have its visible steps');
    for (const step of steps) {
      if (step['@type'] !== 'HowToStep' || !step.text || !visible.includes(decodeText(step.text))) {
        throw new Error('HowTo step is not visible on ' + file + ': ' + (step.text || step.name || ''));
      }
    }
  }
}
for (const [file, heading] of [
  ['remove-line-breaks/index.html', 'Remove Line Breaks from Copied Text'],
  ['text-case-converter/index.html', 'Text Case Converter'],
  ['word-counter/index.html', 'Free Online Word Counter'],
  ['character-counter/index.html', 'Free Online Character Counter'],
  ['threads-character-counter/index.html', 'Threads Character Counter (500-Character Reference)'],
  ['youtube-title-counter/index.html', 'YouTube Title Character Counter']
]) {
  const html = await readFile(join(process.cwd(), 'dist', file), 'utf8');
  const h1 = [...html.matchAll(/<h1(?:\s[^>]*)?>([\s\S]*?)<\/h1>/gi)].map((match) => decodeText(match[1]));
  if (h1.length !== 1 || h1[0] !== heading) throw new Error('Expected H1 "' + heading + '" in ' + file + ', found ' + h1.join(' | '));
}
function toolGridMarkup(html) {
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
const directoryHeading = 'One place for everyday text tasks.';
const faqHeading = 'Frequently asked questions';
// Article H2, then FAQ, then any GO DEEPER card, then the 35-tool directory.
// Pages without a related-guide card pass null for the third column.
const editorialLayout = [
  ['character-counter/index.html', 'How this character counter works, step by step', null],
  ['word-counter/index.html', 'How words, sentences and reading time are counted', null],
  ['twitter-character-counter/index.html', 'Practical X post examples and editing tips', 'Why URLs and emoji count differently on X'],
  ['threads-character-counter/index.html', 'How to check a standard Threads post', 'Where the 500-character Threads reference comes from'],
  ['youtube-title-counter/index.html', 'How to check a YouTube title before Studio truncates it', 'YouTube title and description limits'],
  ['google-ads-character-counter/index.html', 'From character limits to headlines that work together', 'Google Ads headline and description limits'],
  ['instagram-caption-counter/index.html', 'How to plan an Instagram caption that fits and gets read', 'What counts toward an Instagram caption?'],
  ['linkedin-character-counter/index.html', 'Writing a LinkedIn post that fits and is worth expanding', "LinkedIn's 3,000-character post limit"],
  ['text-case-converter/index.html', 'Choosing the right text case, with examples', null],
  ['remove-line-breaks/index.html', 'Why copied text breaks, and how to fix it cleanly', null]
];
for (const [file, articleHeading, deeperHeading] of editorialLayout) {
  const html = await readFile(join(process.cwd(), 'dist', file), 'utf8');
  const text = decodeText(html);
  const articleAt = text.indexOf(articleHeading);
  const faqAt = text.indexOf(faqHeading);
  const gridAt = text.indexOf(directoryHeading);
  const deeperAt = deeperHeading ? text.indexOf(deeperHeading) : -1;
  if (articleAt < 0 || faqAt < 0 || gridAt < 0 || (deeperHeading && deeperAt < 0)) {
    throw new Error('Editorial layout markers missing on ' + file);
  }
  const ordered = deeperHeading
    ? articleAt < faqAt && faqAt < deeperAt && deeperAt < gridAt
    : articleAt < faqAt && faqAt < gridAt;
  if (!ordered) {
    throw new Error('Article and FAQ must precede the GO DEEPER card and the 35-tool directory on ' + file);
  }
  if (!deeperHeading && text.includes('GO DEEPER')) {
    throw new Error('Unexpected GO DEEPER card on ' + file);
  }
  const grid = toolGridMarkup(html);
  const titles = grid.match(/class="tool-card-title"/g) || [];
  if (titles.length !== 35) throw new Error('Expected 35 tool-card titles in the directory on ' + file + ', found ' + titles.length);
  if (/<h3\b/i.test(grid)) throw new Error('Tool directory headings compete with the page article on ' + file);
}
const homeText = decodeText(homeHtml);
const homeArticleAt = homeText.indexOf('Why character counts differ between tools and platforms');
const homeFaqAt = homeText.indexOf(faqHeading);
const homeGridAt = homeText.indexOf(directoryHeading);
if (homeArticleAt < 0 || homeFaqAt < 0 || homeGridAt < 0 || !(homeGridAt < homeArticleAt && homeArticleAt < homeFaqAt)) {
  throw new Error('Homepage must stay directory-first: the 35-tool directory precedes its article and FAQ');
}
const homeGrid = toolGridMarkup(homeHtml);
const homeHeadings = homeGrid.match(/<h3\b/gi) || [];
if (homeHeadings.length !== 35 || /tool-card-title/.test(homeGrid)) {
  throw new Error('Homepage tool directory should keep its 35 card headings');
}
const clusterLinks = [
  ['remove-line-breaks/index.html', ['/text-diff-checker/', '/readability-checker/', '/keyword-density-checker/', '/twitter-character-counter/', '/telegram-bot-message-counter/', '/guides/twitter-urls-emoji-counting/']],
  ['twitter-character-counter/index.html', ['/guides/twitter-urls-emoji-counting/', '/remove-line-breaks/', '/telegram-bot-message-counter/', '/text-diff-checker/', '/readability-checker/', '/keyword-density-checker/']],
  ['guides/twitter-urls-emoji-counting/index.html', ['/twitter-character-counter/', '/remove-line-breaks/', '/telegram-bot-message-counter/', '/readability-checker/', '/text-diff-checker/', '/keyword-density-checker/']],
  ['telegram-bot-message-counter/index.html', ['/remove-line-breaks/', '/twitter-character-counter/', '/guides/twitter-urls-emoji-counting/', '/readability-checker/', '/text-diff-checker/', '/keyword-density-checker/']],
  ['readability-checker/index.html', ['/remove-line-breaks/', '/text-diff-checker/', '/keyword-density-checker/', '/twitter-character-counter/', '/guides/twitter-urls-emoji-counting/', '/telegram-bot-message-counter/']],
  ['text-diff-checker/index.html', ['/remove-line-breaks/', '/readability-checker/', '/keyword-density-checker/', '/twitter-character-counter/', '/guides/twitter-urls-emoji-counting/', '/telegram-bot-message-counter/']],
  ['keyword-density-checker/index.html', ['/text-diff-checker/', '/remove-line-breaks/', '/twitter-character-counter/', '/guides/twitter-urls-emoji-counting/', '/telegram-bot-message-counter/']]
];
for (const [file, hrefs] of clusterLinks) {
  const html = await readFile(join(process.cwd(), 'dist', file), 'utf8');
  for (const href of hrefs) {
    if (!html.includes('href="' + href + '"')) throw new Error('Missing contextual link ' + file + ' -> ' + href);
  }
}
const discoveryLinks = [
  ['index.html', ['/threads-character-counter/', '/youtube-title-counter/']],
  ['threads-character-counter/index.html', ['/cross-platform-post-checker/', '/guides/social-media-character-limits/']],
  ['youtube-title-counter/index.html', ['/youtube-description-counter/', '/guides/youtube-title-description-best-practices/', '/cross-platform-post-checker/']],
  ['youtube-description-counter/index.html', ['/youtube-title-counter/', '/guides/youtube-title-description-best-practices/']],
  ['guides/youtube-title-description-best-practices/index.html', ['/youtube-title-counter/', '/youtube-description-counter/']],
  ['guides/social-media-character-limits/index.html', ['/threads-character-counter/', '/youtube-title-counter/']],
  ['cross-platform-post-checker/index.html', ['/threads-character-counter/', '/youtube-title-counter/']]
];
for (const [file, hrefs] of discoveryLinks) {
  const html = await readFile(join(process.cwd(), 'dist', file), 'utf8');
  for (const href of hrefs) {
    if (!html.includes('href="' + href + '"')) throw new Error('Missing discovery link ' + file + ' -> ' + href);
    if (html.includes('href="' + href + '?utm_')) throw new Error('Discovery link includes a campaign parameter: ' + file + ' -> ' + href);
  }
}
if (sitemap.includes('/x-character-counter')) throw new Error('Legacy X counter path must not be added to the sitemap');
console.log('Icons, sitemap dates, Open Graph descriptions, llms.txt, organization data and HowTo steps verified');
