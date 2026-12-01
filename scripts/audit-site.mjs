import {readFile,access} from 'node:fs/promises';
import {join,extname} from 'node:path';
import {TITLE_MAX,DESCRIPTION_MAX,decodeText,readMetaDescription,isToolPage,extractFaqs,collectSchemaTypes} from './jsonld-coverage.mjs';

const dist=join(process.cwd(),'dist');
const sitemap=await readFile(join(dist,'sitemap.xml'),'utf8');
const urls=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
const seenTitles=new Map();
let jsonLdCount=0, internalLinks=0, missing=[];
const MIN_MAIN_WORDS=400;

for(const url of urls){
 const path=new URL(url).pathname;
 const file=join(dist,path==='/'?'index.html':path.slice(1)+'index.html');
 const html=await readFile(file,'utf8');
 const title=html.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim();
 if(!title)throw new Error('Missing title: '+url);
 const visibleTitle=decodeText(title);
 if(visibleTitle.length>TITLE_MAX)throw new Error('Title is '+visibleTitle.length+' characters (max '+TITLE_MAX+'): '+url+' → '+visibleTitle);
 const description=readMetaDescription(html);
 if(!description)throw new Error('Missing meta description: '+url);
 if(description.length>DESCRIPTION_MAX)throw new Error('Meta description is '+description.length+' characters (max '+DESCRIPTION_MAX+'): '+url);
 if(seenTitles.has(title))throw new Error('Duplicate page title: '+title+' at '+url+' and '+seenTitles.get(title));
 seenTitles.set(title,url);
 // Thin-content guard: every indexable tool, guide and about page must carry
 // substantive, crawlable prose inside <main> (scripts and styles excluded).
 if(!['/contact/','/privacy/'].includes(path)){
   const main=(html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi,'').match(/<main[\s\S]*<\/main>/i)||[''])[0];
   const words=main.replace(/<[^>]+>/g,' ').replace(/&[a-z#0-9]+;/gi,' ').split(/\s+/).filter(w=>/[A-Za-z0-9]/.test(w)).length;
   if(words<MIN_MAIN_WORDS)throw new Error('Thin page ('+words+' words in <main>, minimum '+MIN_MAIN_WORDS+'): '+url);
 }
 if(!/<html[^>]*\blang=["']en["']/i.test(html))throw new Error('Missing English page language: '+url);
 if(/<meta[^>]*name=["']robots["'][^>]*noindex/i.test(html))throw new Error('Canonical page accidentally marked noindex: '+url);
 for(const script of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
   try{JSON.parse(script[1]);jsonLdCount++;}catch(e){throw new Error('Invalid JSON-LD at '+url+': '+String(e));}
 }
 const types=collectSchemaTypes(html);
 if(path==='/' && !types.has('WebSite'))throw new Error('Homepage is missing WebSite JSON-LD: '+url);
 if(isToolPage(html,path) && !types.has('WebApplication'))throw new Error('Tool page is missing WebApplication JSON-LD: '+url);
 if(extractFaqs(html).length && !types.has('FAQPage'))throw new Error('FAQ content is missing FAQPage JSON-LD: '+url);
 for(const match of html.matchAll(/\bhref=["']([^"']+)["']/gi)){
   const href=match[1].replaceAll('&amp;','&');
   if(!href.startsWith('/')||href.startsWith('//'))continue;
   const target=new URL(href,'https://postchars.com');
   if(target.origin!=='https://postchars.com')continue;
   const p=target.pathname;
   const relative=p==='/'?'index.html':p.slice(1)+(extname(p)?'':'index.html');
   try{await access(join(dist,relative));internalLinks++;}
   catch{missing.push(url+' -> '+href);}
 }
}
if(missing.length)throw new Error('Broken internal links:\n'+missing.slice(0,30).join('\n'));
console.log('Site audit passed: '+urls.length+' canonical pages; '+seenTitles.size+' unique titles; titles <='+TITLE_MAX+' and descriptions <='+DESCRIPTION_MAX+'; '+jsonLdCount+' valid JSON-LD blocks; '+internalLinks+' working internal links.');
