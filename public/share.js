export function projectShare({api,getProjectId,getPages}){
 const dialog=document.createElement('dialog');dialog.className='share-dialog';dialog.setAttribute('aria-label','导出分享');
 dialog.innerHTML=`<header class="dialog-head"><div><h2>导出分享</h2><p class="hint">勾选要打包的页面，生成一个可整体浏览的分享链接；链接内容为导出时的讲解快照。</p></div><button class="dialog-close" data-action="close" aria-label="关闭">✕</button></header>
 <div class="share-toolbar"><label class="check-all"><input type="checkbox" data-field="all"> 全选可用页面</label><span class="hint" data-field="count"></span></div>
 <ol class="share-list" data-field="list"></ol>
 <p class="share-status" data-field="status" role="status"></p>
 <footer class="dialog-actions" data-field="actions"><button data-action="cancel">取消</button><button class="primary" data-action="create">生成分享链接</button></footer>
 <div class="share-result" data-field="result" hidden><p class="share-done">分享链接已生成，包含 <b data-field="done"></b>。链接是本机服务上的静态快照，课件内容不会随之后改动的讲解变化。</p><div class="share-link"><input data-field="url" readonly aria-label="分享链接"><button data-action="copy">复制链接</button></div><div class="row share-actions"><a class="link-button primary" data-field="open" target="_blank" rel="noopener">在新标签页打开</a><a class="link-button" data-field="download">下载 HTML</a><button class="quiet" data-action="again">重新选择</button></div></div>`;
 document.body.append(dialog);
 const find=s=>dialog.querySelector(s),field=n=>find('[data-field="'+n+'"]'),action=n=>find('[data-action="'+n+'"]');
 let working=false,url='';
 const ready=p=>Boolean(p.lecture)&&p.lecture.sourceVersion===p.sourceVersion&&p.lecture.expertVersion===p.expertVersion;
 const stateText=p=>ready(p)?'可导出':p.lecture?'讲解已过期':p.expert?'讲解未生成':'缺少专家理解';
 const chosen=()=>[...field('list').querySelectorAll('input:not(:disabled):checked')];
 function sync(){const boxes=[...field('list').querySelectorAll('input')],able=boxes.filter(b=>!b.disabled),picked=chosen();field('count').textContent=able.length?'已选 '+picked.length+' 页 · 共 '+able.length+' 页可用':'还没有可导出的页面';field('all').checked=Boolean(able.length)&&picked.length===able.length;field('all').indeterminate=picked.length>0&&picked.length<able.length;field('all').disabled=working||!able.length;action('create').disabled=working||!picked.length;}
 function build(){const list=field('list');list.replaceChildren();getPages().forEach((p,i)=>{const li=document.createElement('li');li.className='share-item';const index=document.createElement('span');index.className='share-index';index.textContent=String(i+1).padStart(2,'0');const label=document.createElement('label');label.className='share-main';const box=document.createElement('input');box.type='checkbox';box.value=p.id;box.checked=ready(p);box.disabled=!ready(p)||working;box.addEventListener('change',sync);const name=document.createElement('span');name.className='share-title';name.textContent=p.title||'未命名页面';label.append(box,name);const state=document.createElement('span');state.className='share-state'+(ready(p)?' ready':'');state.textContent=stateText(p);li.append(index,label,state);list.append(li);});sync();}
 function reset(){field('result').hidden=true;field('actions').hidden=false;find('.share-toolbar').hidden=false;field('list').hidden=false;field('status').textContent='';}
 function open(){working=false;url='';reset();build();dialog.showModal();}
 async function create(){
  if(working)return;const ids=chosen().map(b=>b.value);
  if(!ids.length){field('status').textContent='请至少选择一页可导出的页面。';return;}
  working=true;sync();field('status').textContent='正在打包所选页面，生成分享链接…';
  try{const r=await api('/projects/'+getProjectId()+'/share',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pageIds:ids})});
   url=location.origin+r.url;field('url').value=url;field('open').href=r.url;field('download').href=r.url+'?download=1';field('done').textContent=r.pageCount+' 页';
   find('.share-toolbar').hidden=true;field('list').hidden=true;field('status').textContent='';field('actions').hidden=true;field('result').hidden=false;
  }catch(e){field('status').textContent=e.message;}
  finally{working=false;build();}
 }
 async function copy(){field('url').select();try{await navigator.clipboard.writeText(url);field('status').textContent='链接已复制。';}catch{field('status').textContent=document.execCommand('copy')?'链接已复制。':'复制失败，请手动选择链接。';}}
 action('close').onclick=action('cancel').onclick=()=>{if(!working)dialog.close();};
 action('create').onclick=create;action('copy').onclick=copy;
 action('again').onclick=()=>{reset();build();};
 field('all').addEventListener('change',e=>{field('list').querySelectorAll('input:not(:disabled)').forEach(b=>b.checked=e.target.checked);sync();});
 dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();});
 return {open};
}
