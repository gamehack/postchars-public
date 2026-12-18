import { checkAllPosts, type CrossPlatformId } from './cross-platform-rules';

type Check = {
 id: CrossPlatformId; label:string; field:string; count:number; limit:number|null;
 remaining:number|null; exceeded:boolean; unit:string; scope:string;
 source:string; note:string; advisory:boolean; utf8Bytes:number|null; maxUtf8Bytes:number|undefined;
};
const units:Record<string,string>={graphemes:'visible graphemes',utf16:'UTF-16 units',codepoints:'code points','x-weighted':'X weighted characters'};
export function checksForDraft(text:string):Check[]{
 return checkAllPosts(text).map(r=>({
  id:r.rule.id,label:r.rule.name,field:r.rule.field,count:r.count,limit:r.rule.limit,
  remaining:r.remaining,exceeded:r.overLimit,unit:units[r.rule.unit]||r.rule.unit,
  scope:r.rule.scope,source:r.rule.source,note:(r.overBytes?'UTF-8 byte limit exceeded. ':'')+r.rule.note,
  advisory:r.rule.confidence!=='official',utf8Bytes:r.utf8Bytes,maxUtf8Bytes:r.rule.maxUtf8Bytes
 }));
}
const counterPaths:Partial<Record<CrossPlatformId,string>>={
 x:'/twitter-character-counter/', instagram:'/instagram-caption-counter/',
 linkedin:'/linkedin-character-counter/', threads:'/threads-character-counter/',
 youtube:'/youtube-title-counter/', tiktok:'/tiktok-caption-counter/',
 bluesky:'/bluesky-character-counter/', reddit:'/reddit-title-character-counter/',
 discord:'/discord-message-counter/', telegram:'/telegram-bot-message-counter/',
 pinterest:'/pinterest-description-counter/'
};
function excessDetail(item:Check){
 const count=Math.max(0,-(item.remaining??0));
 if(item.maxUtf8Bytes===undefined)return 'Over limit by '+count;
 const bytes=Math.max(0,(item.utf8Bytes??0)-item.maxUtf8Bytes);
 const parts=[];
 if(count)parts.push(count+(count===1?' visible character':' visible characters'));
 if(bytes)parts.push(bytes+(bytes===1?' UTF-8 byte':' UTF-8 bytes'));
 return 'Over limit by '+parts.join(' and ');
}
function hasDraft(text:string){return /[^\s\p{Cf}]/u.test(text);}
function previewSnippet(text:string){
 if(text.length<=240)return text;
 const segments=typeof Intl.Segmenter==='function' ? Array.from(new Intl.Segmenter().segment(text),s=>s.segment) : Array.from(text);
 let out='';
 for(const segment of segments){if(out.length+segment.length>240)break;out+=segment;}
 return out+'…';
}
function mount(){
 const input=document.getElementById('tool-input') as HTMLTextAreaElement|null;
 const sampleButton=document.querySelector<HTMLButtonElement>('#sample-button');
 const grid=document.getElementById('platform-grid');
 const summary=document.getElementById('summary');
 const status=document.getElementById('copy-status');
 if(!input||!grid||!summary||!status)return;
 const jumpRegion=document.getElementById('over-limit-shortcut');
 document.getElementById('over-limit-jump')?.addEventListener('click',()=>{
  const heading=grid.querySelector<HTMLElement>('.platform-card[data-status="over"] h3');
  if(!heading)return;
  heading.tabIndex=-1;
  heading.focus();
 });
 function buildCard(item: Check) {
  const card=document.createElement('section');card.className='platform-card';card.dataset.checkId=item.id;
  const heading=document.createElement('h3');heading.textContent=item.label;card.append(heading);
  const field=document.createElement('p');field.textContent=item.field+' · '+item.scope;card.append(field);
  const value=document.createElement('p');value.className='count';card.append(value);
  const info=document.createElement('p');card.append(info);
  const bar=document.createElement('progress');bar.max=item.limit??1;bar.hidden=item.limit===null;bar.setAttribute('aria-label',item.label+' usage');card.append(bar);
  const unit=document.createElement('p');unit.className='reference';unit.textContent=item.unit+(item.advisory?' · reference estimate':' · documented scope');card.append(unit);
  const bytes=item.maxUtf8Bytes===undefined?null:document.createElement('p');
  if(bytes){bytes.className='reference';card.append(bytes);}
  const note=document.createElement('p');card.append(note);
  if(item.source){const a=document.createElement('a');a.href=item.source;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Rule source';card.append(a);}
  let counter:HTMLAnchorElement|null=null;
  const path=counterPaths[item.id];
  if(path){
   counter=document.createElement('a');counter.className='open-counter';counter.hidden=true;
   counter.href=path;counter.target='_blank';counter.rel='noopener noreferrer';
   counter.textContent='Open '+item.label+' counter (opens in a new tab)';
   card.append(counter);
  }
  return {card,value,info,bar,bytes,note,counter};
 }
 // Platform metadata and ordering are fixed for this mount. Keep the
 // existing nodes and only change result fields when the draft changes.
 const cards=new Map<CrossPlatformId,ReturnType<typeof buildCard>>();
 grid.replaceChildren();
 function writeText(node: HTMLElement, text: string) {
  if(node.textContent!==text)node.textContent=text;
 }
 function render(){
  if(sampleButton)sampleButton.disabled=input!.value.length>0;
  const copy=document.querySelector<HTMLButtonElement>('#copy-button');if(copy)copy.disabled=!hasDraft(input!.value);
  const checks=checksForDraft(input!.value);
  for(const item of checks){
   let nodes=cards.get(item.id);
   if(!nodes){nodes=buildCard(item);cards.set(item.id,nodes);grid!.append(nodes.card);}
   const state=item.limit===null?'unknown':item.exceeded?'over':'within';
   if(nodes.card.dataset.status!==state)nodes.card.dataset.status=state;
   writeText(nodes.value,item.count.toLocaleString()+' / '+(item.limit?.toLocaleString()??'Unspecified'));
   const infoClass=item.limit===null?'reference':item.exceeded?'over':'within';
   if(nodes.info.className!==infoClass)nodes.info.className=infoClass;
   writeText(nodes.info,item.limit===null?'No verified universal limit':item.exceeded?excessDetail(item):'Remaining: '+(item.remaining??'N/A'));
   const charLimit=item.limit??1;
   const charRatio=item.count/charLimit;
   const byteRatio=item.maxUtf8Bytes===undefined?0:(item.utf8Bytes??0)/item.maxUtf8Bytes;
   const used=Math.min(charLimit,Math.max(item.count,byteRatio*charLimit));
   if(nodes.bar.value!==used)nodes.bar.value=used;
   if(item.maxUtf8Bytes!==undefined){
    const basis=byteRatio>charRatio?'closest to the UTF-8 byte limit':charRatio>byteRatio?'closest to the grapheme limit':'equal share of both limits';
    const label=item.label+' usage: '+basis;
    if(nodes.bar.getAttribute('aria-label')!==label)nodes.bar.setAttribute('aria-label',label);
   }
   if(nodes.bytes && item.maxUtf8Bytes!==undefined)writeText(nodes.bytes,'UTF-8: '+item.utf8Bytes?.toLocaleString('en-US')+' / '+item.maxUtf8Bytes.toLocaleString('en-US')+' bytes');
   writeText(nodes.note,item.note);
   if(nodes.counter)nodes.counter.hidden=!item.exceeded;
  }
  const exceeded=checks.filter(c=>c.exceeded).length;
  if(jumpRegion)jumpRegion.hidden=exceeded===0;
  summary!.textContent=hasDraft(input!.value)?checks.length+' checked · '+exceeded+' over a reference limit. Final validation happens in each platform.':'Start typing to compare '+checks.length+' platform fields.';
  const snippet=hasDraft(input!.value)?previewSnippet(input!.value):'';
  for(const id of ['preview-x','preview-instagram','preview-linkedin']){const node=document.getElementById(id);if(node)node.textContent=snippet||'Your text preview will appear here.';}
 }
 const pasteStatus=document.getElementById('paste-status');
 const undoClear=document.querySelector<HTMLButtonElement>('#undo-clear-button');
 let cleared:{value:string;start:number;end:number;direction:'forward'|'backward'|'none'}|null=null;
 function clearPasteStatus(){if(pasteStatus)pasteStatus.textContent='';}
 function forgetCleared(){cleared=null;if(undoClear)undoClear.hidden=true;}
 input.addEventListener('paste',(event)=>{
  if(!event.cancelable||!event.clipboardData||input.maxLength<0)return;
  const pasted=event.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n');
  if(!pasted)return;
  const kept=input.value.length-(input.selectionEnd-input.selectionStart);
  if(kept+pasted.length<=input.maxLength){clearPasteStatus();return;}
  event.preventDefault();
  if(pasteStatus)pasteStatus.textContent='This paste is too long for the editor. Your draft is unchanged. Paste a shorter excerpt.';
 });
 input.addEventListener('input',()=>{clearPasteStatus();forgetCleared();render();});
 window.addEventListener('pagehide',()=>{clearPasteStatus();forgetCleared();});
 undoClear?.addEventListener('click',()=>{
  if(!cleared||input.value)return;
  const {value,start,end,direction}=cleared;
  clearPasteStatus();forgetCleared();
  input.value=value;render();input.focus();input.setSelectionRange(start,end,direction);
 });
 sampleButton?.addEventListener('click',()=>{if(input.value)return;input.value='A launch update with emoji ✨ and a link https://example.com';input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();});
 document.getElementById('clear-button')?.addEventListener('click',()=>{
  clearPasteStatus();if(!input.value)return;
  cleared={value:input.value,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection};
  input.value='';status.textContent='';
  if(undoClear)undoClear.hidden=false;
  render();input.focus();
 });
 document.getElementById('copy-button')?.addEventListener('click',async()=>{if(!hasDraft(input.value))return;try{await navigator.clipboard.writeText(input.value);status.textContent='Copied';}catch{status.textContent='Copy unavailable. Select the text to copy manually.';}});
 render();
 input.disabled=false;
 const clear=document.querySelector<HTMLButtonElement>('#clear-button');if(clear)clear.disabled=false;
 const reference=document.getElementById('checker-reference');if(reference)reference.hidden=true;
}
if(typeof document!=='undefined')mount();
