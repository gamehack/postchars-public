/**
 * Build-time structured data for pages that ship visible content without
 * JSON-LD. This module only copies the page's own title, description and FAQ
 * text. It never reads operator environment variables or account identifiers.
 */

export const TITLE_MAX = 60;
export const DESCRIPTION_MAX = 160;

export const POSTCHARS_SAME_AS = [
  'https://github.com/gamehack/postchars-public',
  'https://www.producthunt.com/posts/postchars'
];

export const POSTCHARS_LOGO = {
  '@type': 'ImageObject',
  url: 'https://postchars.com/apple-touch-icon.png',
  width: 180,
  height: 180
};

export function postcharsOrganization() {
  return {
    '@type': 'Organization',
    name: 'PostChars',
    url: 'https://postchars.com/',
    email: 'hello@postchars.com',
    logo: POSTCHARS_LOGO,
    sameAs: [...POSTCHARS_SAME_AS]
  };
}

function isPostcharsOrganization(node) {
  const type = node['@type'];
  const types = Array.isArray(type) ? type : [type];
  return types.includes('Organization') && node.name === 'PostChars';
}

function enrichNode(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) enrichNode(item);
    return;
  }
  if (isPostcharsOrganization(node)) {
    if (!node.url) node.url = 'https://postchars.com/';
    if (!node.email) node.email = 'hello@postchars.com';
    if (!node.logo) node.logo = POSTCHARS_LOGO;
    const current = node.sameAs == null ? [] : (Array.isArray(node.sameAs) ? node.sameAs : [node.sameAs]);
    const merged = [...current];
    for (const url of POSTCHARS_SAME_AS) {
      if (!merged.includes(url)) merged.push(url);
    }
    node.sameAs = merged;
  }
  for (const value of Object.values(node)) enrichNode(value);
}

export function enrichOrganizations(html) {
  return html.replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi, (full, json) => {
    let data;
    try { data = JSON.parse(json); } catch { return full; }
    const before = JSON.stringify(data);
    enrichNode(data);
    if (JSON.stringify(data) === before) return full;
    return jsonLdScript(data);
  });
}

export function decodeText(value) {
  return String(value)
    .replace(/<span\b[^>]*class=["'][^"']*\bfaq-plus\b[^"']*["'][^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

export function readMetaDescription(html) {
  const tag = html.match(/<meta\b[^>]*\bname=["']description["'][^>]*>/i);
  if (!tag) return '';
  const content = tag[0].match(/\bcontent=["']([\s\S]*?)["']/i);
  return content ? decodeText(content[1]) : '';
}

export function readTitle(html) {
  const title = html.match(/<title>([\s\S]*?)<\/title>/i);
  return title ? decodeText(title[1]) : '';
}

export function isToolPage(html, pathname) {
  if (pathname === '/') return false;
  if (/<body\b[^>]*\bdata-page=["'](?!home["'])[^"']+["']/i.test(html)) return true;
  return /\bdata-(?:special|completion|editor|growth)-tool=/.test(html);
}

function collectTypes(value, out) {
  if (!value || typeof value !== 'object') return out;
  if (Array.isArray(value)) {
    for (const item of value) collectTypes(item, out);
    return out;
  }
  const type = value['@type'];
  if (typeof type === 'string') out.add(type);
  else if (Array.isArray(type)) {
    for (const item of type) if (typeof item === 'string') out.add(item);
  }
  for (const nested of Object.values(value)) collectTypes(nested, out);
  return out;
}

export function collectSchemaTypes(html) {
  const types = new Set();
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { collectTypes(JSON.parse(match[1]), types); } catch { /* invalid JSON is reported by the site audit */ }
  }
  return types;
}

export function extractFaqs(html) {
  const faqs = [];
  const seen = new Set();
  const add = (question, answer) => {
    const name = decodeText(question);
    const text = decodeText(answer);
    const key = name.toLowerCase();
    if (!name || !text || seen.has(key)) return;
    seen.add(key);
    faqs.push({ question: name, answer: text });
  };

  for (const match of html.matchAll(/<details\b[^>]*\bclass=["'][^"']*\bfaq-item\b[^"']*["'][^>]*>([\s\S]*?)<\/details>/gi)) {
    const summary = match[1].match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
    const answer = match[1].match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    if (summary && answer) add(summary[1], answer[1]);
  }

  for (const heading of html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)) {
    if (!/\bfaq\b|frequently asked/i.test(decodeText(heading[1]))) continue;
    const start = heading.index + heading[0].length;
    const rest = html.slice(start);
    const next = rest.search(/<h2\b/i);
    const region = next < 0 ? rest : rest.slice(0, next);
    for (const part of region.split(/<h3\b[^>]*>/i).slice(1)) {
      const end = part.search(/<\/h3>/i);
      if (end < 0) continue;
      const answer = part.slice(end).match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
      if (answer) add(part.slice(0, end), answer[1]);
    }
  }
  return faqs;
}

function jsonLdScript(data) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return '<script type="application/ld+json">' + json + '</script>';
}

function applicationName(title) {
  return title.replace(/\s+\|\s+PostChars\s*$/u, '').trim();
}

export function ensureStructuredData(html, canonicalUrl) {
  const pathname = new URL(canonicalUrl).pathname;
  const types = collectSchemaTypes(html);
  const title = readTitle(html);
  const description = readMetaDescription(html);
  const blocks = [];

  if (pathname === '/' && !types.has('WebSite')) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'PostChars',
      url: 'https://postchars.com/',
      description,
      inLanguage: 'en',
      publisher: postcharsOrganization()
    });
  }

  if (isToolPage(html, pathname) && !types.has('WebApplication')) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: applicationName(title) || 'PostChars tool',
      url: canonicalUrl,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript',
      description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      provider: { '@type': 'Organization', name: 'PostChars', url: 'https://postchars.com/' }
    });
  }

  const faqs = extractFaqs(html);
  if (faqs.length && !types.has('FAQPage')) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer }
      }))
    });
  }

  if (!blocks.length) return html;
  return html.replace(/<\/head>/i, blocks.map(jsonLdScript).join('') + '</head>');
}
