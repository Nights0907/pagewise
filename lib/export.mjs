import {lessonPagerMarkup} from './lecture-pager.mjs';
export const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const lectureContentPolicy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
export function isolatedDocument(html,{transparent=false}={}){
 const document=html.trimStart().replace(/^<!doctype\s+html\b[^>]*>\s*/i,'');
 const prefix=document.match(/^(?:<html\b[^>]*>\s*)?(?:<head\b[^>]*>)?/i)[0];
 const policy=`<meta http-equiv="Content-Security-Policy" content="${lectureContentPolicy}">`;
 const theme = `<style>html, html body { background: ${transparent ? 'transparent' : '#f5ede0'} !important; } body > :is(main,.app,.container,.page,.shell) { background: transparent !important; }</style>`;
 const contents = document.slice(prefix.length);
 const ending = /<\/body>\s*(?:<\/html>)?\s*$/i;
 const themed = ending.test(contents) ? contents.replace(ending, closing => theme + closing) : contents + theme;
 return `<!doctype html>\n${prefix}${policy}${themed}`;
}
export function lectureDocument(html,{transparent=false,scroll=false}={}){
 const markup=lessonPagerMarkup({scroll});
 const ending=/<\/body>\s*(?:<\/html>)?\s*$/i;
 const paged=ending.test(html) ? html.replace(ending,closing=>markup+closing) : html+markup;
 return isolatedDocument(paged,{transparent});
}
export function renderExport(p){
 const title=escapeHtml(p.title);
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · 知页</title><style>body{margin:0;block-size:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr);font:16px system-ui;background:#f4ebdc}header{padding:12px 20px;overflow-wrap:anywhere}iframe{display:block;inline-size:100%;block-size:100%;border:0;background:#fffbf3}</style></head><body><header>${title} · 交互式网页</header><iframe title="${title} · 交互式网页" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${escapeHtml(lectureDocument(p.lecture.html,{scroll:true}))}"></iframe></body></html>`;
}
const shareStyle=`*{box-sizing:border-box}body{margin:0;block-size:100dvh;display:grid;grid-template-columns:250px minmax(0,1fr);font:15px/1.6 Inter,"Microsoft YaHei",system-ui,sans-serif;color:#2c1c12;background:#f4ebdc}aside{padding:22px 16px;display:flex;flex-direction:column;gap:12px;border-inline-end:1px solid #e3d1b9;background:#fff8ea;overflow:auto}h1{font-size:17px;margin:0;letter-spacing:.5px}.sub{margin:0;font-size:12px;color:#6b5140}nav{display:grid;gap:8px;margin-top:6px}.nav-item{display:grid;grid-template-columns:26px minmax(0,1fr);gap:8px;align-items:baseline;text-align:start;padding:9px 10px;border:1px solid #e3d1b9;border-radius:10px;background:#fff;font:inherit;color:inherit;cursor:pointer;line-height:1.5;overflow-wrap:anywhere}.nav-item:hover{background:#f7eddc}.nav-item .n{font-size:12px;font-weight:600;color:#785030;font-variant-numeric:tabular-nums}.nav-item[aria-current=true]{border-color:#a07e62;background:#f0e1cb;box-shadow:0 2px 8px #2c1c1212}main{min-width:0;min-block-size:0}iframe{display:block;inline-size:100%;block-size:100%;border:0;background:#fffbf3}@media(max-width:760px){body{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}aside{flex-direction:row;align-items:center;gap:10px;padding:10px 12px;border-inline-end:0;border-block-end:1px solid #e3d1b9}h1{font-size:14px;max-inline-size:42%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.sub{display:none}nav{display:flex;min-inline-size:0;gap:8px;margin:0;overflow:auto}.nav-item{white-space:nowrap;padding:6px 10px;grid-template-columns:auto}.nav-item .n{display:none}}`;
const shareScript=`const docs=JSON.parse(document.getElementById('page-data').textContent);const items=[...document.querySelectorAll('.nav-item')];const view=document.getElementById('view');function show(i){view.title=docs[i].title+' · 交互式网页';view.srcdoc=docs[i].html;items.forEach((b,n)=>b.setAttribute('aria-current',String(n===i)));document.title=docs[i].title+' · 知页分享';}items.forEach((b,i)=>b.addEventListener('click',()=>show(i)));document.addEventListener('keydown',e=>{const i=items.findIndex(b=>b.getAttribute('aria-current')==='true');if(e.key==='ArrowRight'&&i<docs.length-1)show(i+1);else if(e.key==='ArrowLeft'&&i>0)show(i-1);});if(docs.length)show(0);`;
export function renderShare({title,pages}){
 const docs=pages.map(p=>({title:p.title,html:lectureDocument(p.html,{scroll:true})}));
 const nav=pages.map((p,i)=>`<button class="nav-item" type="button" aria-current="${i===0}"><span class="n">${String(i+1).padStart(2,'0')}</span><span>${escapeHtml(p.title)}</span></button>`).join('');
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · 知页分享</title><style>${shareStyle}</style></head><body><aside><h1>${escapeHtml(title)}</h1><p class="sub">共 ${pages.length} 页 · 键盘 ← → 切换</p><nav>${nav}</nav></aside><main><iframe id="view" title="项目交互式网页预览" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe></main><script id="page-data" type="application/json">${JSON.stringify(docs).replace(/</g,'\\u003c')}</script><script>${shareScript}</script></body></html>`;
}
