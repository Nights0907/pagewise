import {generationProgress} from './generation.js';
import {projectMaterials} from './materials.js';
import {projectShare} from './share.js';
import {pickTranscript} from './pick-transcript.js';
import {enableSidebarResize} from './sidebar.js';
import {projectNavigation} from './projects.js';
import {transcriptionWav} from './audio.js';
import {enableReordering} from './reorder.js';
import {projectSwitcher} from './project-switcher.js';
const $=id=>document.getElementById(id);
let projectId='default',projectName='';
let pages=[],current=null,tab='materials',dirty=false,busy=false;
const previousTranscript=document.createElement('details');previousTranscript.hidden=true;const previousTitle=document.createElement('summary');previousTitle.textContent='上一份原文（已更换录音，仅供核对或复制）';const previousText=document.createElement('p');previousText.style.whiteSpace='pre-wrap';previousTranscript.append(previousTitle,previousText);$('transcript').after(previousTranscript);
const fields=['transcript','notes','questions','extra'];
const generation=generationProgress();
async function api(path,options={}){if(path==='/pages'&&(!options.method||options.method==='GET'))path+='?projectId='+encodeURIComponent(projectId);if((path==='/pages'||path==='/pages/reorder')&&options.method==='POST'){options={...options,body:JSON.stringify({...JSON.parse(options.body),projectId})};}const r=await fetch('/api'+path,options);if(!r.ok){const body=await r.json().catch(()=>({error:'请求失败'}));throw new Error(body.error);}return r.json();}
function json(method,body){return {method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};}
function message(text,error=false){$('message').textContent=text;$('message').classList.toggle('error',error);}
function markDirty(){dirty=true;$('save-state').textContent='有未保存修改';}
function renderProjectName(){const name=projectName||'';$('ppt-project-name').textContent=name;$('ppt-welcome-title').textContent=name||'开启你的 PPT 项目';}
function setBusy(value){busy=value;document.querySelectorAll('button,input[type=file],textarea,#page-title').forEach(e=>{if(!e.closest('#reading-app,#knowledge-app,.knowledge-dialog,.project-dialog,#workspace-launcher,#workspace-menu,#project-switcher'))e.disabled=value;});if(!value)renderAvailability();}
async function task(fn){if(busy)return;setBusy(true);try{await fn();}catch(e){message(e.message,true);}finally{setBusy(false);}}
function renderAvailability(){const p=current;$('export-lecture').disabled=!p?.lecture||p.lecture.sourceVersion!==p.sourceVersion||p.lecture.expertVersion!==p.expertVersion;$('generate-lecture').disabled=!p?.expert||p.expert.sourceVersion!==p.sourceVersion;$('regenerate-lecture').disabled=$('generate-lecture').disabled;$('transcribe').disabled=!p?.audio;}
function asset(p,kind){return `/api/pages/${p.id}/asset/${kind}?v=${p.revision}`;}
function renderPages(){const nav=$('pages');nav.replaceChildren();pages.forEach((p,i)=>{const b=document.createElement('button');b.className='page-item';b.setAttribute('aria-current',p.id===current?.id?'page':'false');const thumb=document.createElement(p.image?'img':'span');if(p.image){thumb.src=asset(p,'image');thumb.alt='';}else thumb.textContent=String(i+1).padStart(2,'0');const label=document.createElement('span');label.textContent=p.title||'未命名页面';const status=document.createElement('small');status.textContent=p.lecture?'已有讲解':p.expert?'已有专家理解':'素材整理中';label.append(status);const visual=document.createElement('span');visual.className='page-visual';const number=document.createElement('span');number.className='page-index';number.textContent=String(i+1).padStart(2,'0');number.setAttribute('aria-label','第 '+(i+1)+' 页');if(!p.image)thumb.textContent='PPT';visual.append(thumb,number);b.append(visual,label);b.addEventListener('click',()=>task(async()=>{await save();current=await api('/pages/'+p.id);generation.clear();dirty=false;render();message('');}));nav.append(b);});}
const renderPageButtons=renderPages;
renderPages = function () {
 renderPageButtons();
 [...$('pages').children].forEach((button, index) => {
  const page = pages[index];
  const row = document.createElement('div');
  row.className = 'page-row';
  row.dataset.id = page.id;
  const handle = document.createElement('button');
  handle.className = 'drag-handle';
  handle.type = 'button';
  handle.textContent = '⠿';
  handle.setAttribute('aria-label', `调整「${page.title}」的位置`);
  handle.setAttribute('aria-describedby', 'sort-hint');
  handle.title = '拖动排序；键盘 Alt + 上下方向键';
  const remove = document.createElement('button');
  remove.className = 'record-remove';
  remove.type = 'button';
  remove.textContent = '×';
  remove.setAttribute('aria-label', `删除 PPT 页面：${page.title || '未命名页面'}`);
  remove.onclick = () => trashPage(page);
  handle.disabled = remove.disabled = busy;
  button.before(row);
  row.append(handle, remove, button);
 });
};
const sortHint=document.createElement('p');sortHint.id='sort-hint';sortHint.className='hint';sortHint.textContent='拖动 ⠿ 调整顺序；也可聚焦手柄，按 Alt + ↑ / ↓。';$('pages').before(sortHint);
enableReordering($('pages'),{isBusy:()=>busy,announce:message,onMove:(ids,movedId)=>task(async()=>{const expected=pages.map(p=>p.id);await save();pages=await api('/pages/reorder',json('POST',{ids,expected}));if(current)current=pages.find(p=>p.id===current.id);render();const row=[...$('pages').children].find(r=>r.dataset.id===movedId);if(row){const handle=row.querySelector('.drag-handle');handle.disabled=false;row.scrollIntoView({block:'nearest'});handle.focus({preventScroll:true});}message(`顺序已保存，移动至第 ${ids.indexOf(movedId)+1} 页。`);})});
function list(id,values){$(id).replaceChildren(...values.map(v=>{const li=document.createElement('li');li.textContent=v;return li;}));}
function render(){renderProjectName();renderPages();$('welcome').hidden=Boolean(current);$('workspace').hidden=!current;if(!current){renderLecturePreview();return;}const p=current;$('page-number').textContent=`学习页 ${String(pages.findIndex(x=>x.id===p.id)+1).padStart(2,'0')} / ${pages.length}`;$('page-title').value=p.title;fields.forEach(f=>$(f).value=p[f]);$('save-state').textContent=dirty?'有未保存修改':'已保存到本机';$('slide-image-preview').hidden=!p.image;$('replace-slide-image').hidden=!p.image;$('image-empty').hidden=Boolean(p.image);if(p.image)$('slide-image').src=asset(p,'image');$('audio-player').hidden=!p.audio;if(p.audio){const src=asset(p,'audio');if($('audio-player').getAttribute('src')!==src)$('audio-player').src=src;$('audio-name').textContent=p.audio.originalName;}else{$('audio-player').removeAttribute('src');$('audio-name').textContent='上传对应本页的录音片段，最多24MB；AI转写限120秒。';}$('expert-empty').hidden=Boolean(p.expert);$('expert-content').hidden=!p.expert;$('expert-stale').hidden=!p.expert||p.expert.sourceVersion===p.sourceVersion;if(p.expert){$('expert-summary').textContent=p.expert.summary;$('concepts').replaceChildren(...p.expert.concepts.map(c=>{const node=document.createElement('article');node.className='concept';const h=document.createElement('h3');h.textContent=c.name;const text=document.createElement('p');text.textContent=c.explanation;const ev=document.createElement('p');ev.className='evidence';ev.textContent=`${c.source} · ${c.evidence}`;node.append(h,text,ev);return node;}));for(const k of ['relationships','boundaries','answers'])list(k,p.expert[k]);$('explanation').value=p.expert.explanation;}$('lecture-empty').hidden=Boolean(p.lecture);$('lecture-stale').hidden=!p.lecture||(p.lecture.sourceVersion===p.sourceVersion&&p.lecture.expertVersion===p.expertVersion);showTab(tab);if(!busy)renderAvailability();}
const renderWorkspace=render;
render=function(){renderWorkspace();previousTranscript.hidden=!current?.previousTranscript;previousText.textContent=current?.previousTranscript||'';};
function accept(p){current=p;const i=pages.findIndex(x=>x.id===p.id);if(i<0)pages.push(p);else pages[i]=p;dirty=false;render();}
async function save(){if(!current||!dirty)return;const patch={revision:current.revision,title:$('page-title').value};fields.forEach(f=>patch[f]=$(f).value);if(current.expert&&$('explanation').value!==current.expert.explanation)patch.explanation=$('explanation').value;accept(await api('/pages/'+current.id,json('PATCH',patch)));}
function renderLecturePreview(){
 const frame=$('lecture-frame');
 const lecture=current?.lecture;
 frame.hidden=!lecture;
 const url=lecture ? '/api/pages/'+current.id+'/preview?v='+encodeURIComponent(lecture.generatedAt || '') : null;
 const loaded=frame.getAttribute('src');
 if(url===loaded)return;
 if(url && tab==='lecture' && !['#reading','#knowledge'].includes(location.hash))frame.src=url;
 else if(loaded)frame.removeAttribute('src');
}
function showTab(value) {
 const order = ['materials', 'expert', 'lecture'];
 const navigation = $('workspace').querySelector('.tabs');
 if (value !== tab) {
  $(value + '-panel').dataset.direction = order.indexOf(value) < order.indexOf(tab) ? 'back' : 'forward';
  navigation.classList.remove('is-switching');
  void navigation.offsetWidth;
  navigation.classList.add('is-switching');
 }
 tab = value;
 navigation.style.setProperty('--active-step', order.indexOf(value));
 document.querySelectorAll('[data-tab]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tab === tab)));
 for (const key of order) $(key + '-panel').hidden = key !== tab;
 renderLecturePreview();
}
async function create(){await save();generation.clear();accept(await api('/pages',json('POST',{title:'未命名学习页'})));showTab('materials');message('已创建学习页，可以上传原图和对应录音。');}
async function upload(kind,file){const form=new FormData();form.append('revision',current.revision);form.append('file',file);accept(await api(`/pages/${current.id}/upload/${kind}`,{method:'POST',body:form}));}
async function generate(kind){await save();generation.start(kind);try{message(kind==='transcript'?'正在转写录音，请稍候…':kind==='expert'?'正在挑选关键内容，提炼核心洞察，可能需要一两分钟…':'正在生成本页的交互式网页，可能需要几分钟…');let request=json('POST',{revision:current.revision});if(kind==='transcript'){const audio=await fetch(asset(current,'audio'));if(!audio.ok)throw new Error('无法读取录音');const wav=await transcriptionWav(await audio.blob());const form=new FormData();form.append('revision',current.revision);form.append('file',wav,'speech.wav');request={method:'POST',body:form};}accept(await api(`/pages/${current.id}/generate/${kind}`,request));showTab(kind==='transcript'?'materials':kind);message(kind==='transcript'?'录音原文已保存，请校正专有名词。':'生成结果已保存，请检查内容是否准确。');generation.finish();}catch(e){generation.finish(e.message);throw e;}}
fields.concat('page-title','explanation').forEach(id=>$(id).addEventListener('input',markDirty));
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.tab)));
$('new-page').addEventListener('click',()=>task(create));$('welcome-create').addEventListener('click',()=>task(create));$('save-page').addEventListener('click',()=>task(async()=>{await save();message('修改已保存到本机。');}));
for(const [id,kind] of [['transcribe','transcript'],['generate-expert','expert'],['regenerate-expert','expert'],['generate-lecture','lecture'],['regenerate-lecture','lecture']])$(id).addEventListener('click',()=>task(()=>generate(kind)));
for (const id of ['image-empty','replace-slide-image']) $(id).onclick = () => $('image-file').click();
for(const kind of ['image','audio'])$(kind+'-file').addEventListener('change',e=>{const file=e.target.files[0];if(!file)return;task(async()=>{await save();await upload(kind,file);message('素材已保存。更新素材后请重新生成专家理解。');}).finally(()=>{e.target.value='';});});
$('batch-images').addEventListener('change',e=>{const files=[...e.target.files].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));task(async()=>{await save();for(let i=0;i<files.length;i++){const file=files[i];message(`正在导入 ${i+1} / ${files.length}：${file.name}`);accept(await api('/pages',json('POST',{title:file.name.replace(/\.[^.]+$/,'')})));await upload('image',file);}showTab('materials');message(`已导入 ${files.length} 张截图，每张对应一个学习页。`);}).finally(()=>{e.target.value='';});});
$('export-lecture').addEventListener('click',()=>task(async()=>{await save();const r=await fetch(`/api/pages/${current.id}/export`);if(!r.ok)throw new Error((await r.json()).error);const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download=(current.title||'知页讲解').replace(/[<>:"/\\|?*]/g,'_')+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message('讲解页面已导出，可将 HTML 文件发送给别人。');}));
enableSidebarResize();
function showStatus(status){$('api-status').textContent=status.configured?'DeepSeek 已配置':'DeepSeek 尚未配置';$('model-name').value=status.model;$('settings-detail').textContent=(status.configured?'已保存密钥；留空可保留。':'尚未配置密钥。')+' 转写模型：'+status.transcribeModel;}
$('settings-button').addEventListener('click',async()=>{try{showStatus(await api('/status'));$('model-key').value='';$('settings-message').textContent='';$('settings').showModal();}catch(e){message(e.message,true);}});
$('settings-close').addEventListener('click',()=>$('settings').close());
$('settings').addEventListener('close',()=>{$('model-key').value='';});
$('settings-form').addEventListener('submit',async e=>{e.preventDefault();const button=$('settings-save');if(button.disabled)return;button.disabled=true;try{const status=await api('/settings',json('PUT',{apiKey:$('model-key').value.trim(),model:$('model-name').value.trim()}));showStatus(status);$('model-key').value='';$('settings-message').textContent='配置已保存，下次生成立即使用。';}catch(err){$('settings-message').textContent=err.message;}finally{button.disabled=false;}});
window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}});
await task(async()=>{const [status,data,projects]=await Promise.all([api('/status'),api('/pages'),api('/projects')]);pages=data;current=pages[0]||null;projectName=projects.find(project=>project.id===projectId)?.name||'';renderProjectName();$('api-status').textContent=status.configured?'DeepSeek 已配置':'DeepSeek 尚未配置';$('settings-detail').textContent=`当前知识模型：${status.model}；转写模型：${status.transcribeModel}`;render();if(!status.configured)message('可以先整理素材。使用 AI 前，请点击右上角「模型配置」完成密钥配置。');});

projectMaterials({api,getProjectId:()=>projectId});
const shareUI=projectShare({api,getProjectId:()=>projectId,getPages:()=>pages});
$('export-share').addEventListener('click',()=>{if(!busy)shareUI.open();});
const transcriptPicker=pickTranscript({api,getProjectId:()=>projectId,onPick:async(text,{replace})=>{
 if(!current)throw new Error('请先创建或选择一张 PPT 学习页');
 await save();
 const next=replace?text:($('transcript').value?$('transcript').value+'\n\n'+text:text);
 if(next.length>60000)throw new Error('本页原文最多60000字，请少选一些内容');
 $('transcript').value=next;markDirty();
 message(replace?'已用选中内容替换本页原文，请保存修改。':'已插入整篇讲稿的选中内容，请保存修改。');
}});
$('pick-project-transcript').addEventListener('click',async()=>{if(busy)return;try{await transcriptPicker.open({replaceable:Boolean($('transcript').value.trim())});}catch(e){message(e.message,true);}});
function trashPage(page) {
 if (busy || !confirm('将「' + page.title + '」移入回收站？可随时恢复。')) return;
 task(async () => {
  await save();
  const selected = current?.id === page.id;
  await api('/pages/' + page.id, json('DELETE', {revision: selected ? current.revision : page.revision}));
  pages = await api('/pages');
  if (selected) {
   current = pages[0] || null;
   generation.clear();
  }
  render();
  message('学习页已移入回收站，可在左侧恢复。');
  ($('pages').querySelector('[aria-current="page"]') || $('new-page')).focus();
 });
}
const trashDialog=document.createElement('dialog');trashDialog.setAttribute('aria-label','回收站');document.body.append(trashDialog);
async function openTrash(){const items=await api('/trash?projectId='+encodeURIComponent(projectId));trashDialog.replaceChildren();const title=document.createElement('h2');title.textContent='回收站';trashDialog.append(title);if(!items.length){const empty=document.createElement('p');empty.textContent='当前项目没有已删除页面。';trashDialog.append(empty);}for(const p of items){const row=document.createElement('div');row.className='section-heading';const name=document.createElement('span');name.textContent=p.title;const restore=document.createElement('button');restore.textContent='恢复';restore.onclick=async()=>{restore.disabled=true;try{await api('/pages/'+p.id+'/restore',json('POST',{}));pages=await api('/pages');if(!current)current=pages[0]||null;render();await openTrash();}catch(e){message(e.message,true);restore.disabled=false;}};row.append(name,restore);trashDialog.append(row);}const close=document.createElement('button');close.textContent='关闭';close.dataset.uiClose='';close.onclick=()=>trashDialog.close();trashDialog.append(close);if(!trashDialog.open)trashDialog.showModal();}
$('trash-pages').onclick=()=>openTrash().catch(e=>message(e.message,true));
const projectsUI=projectNavigation({api,onSelect:async p=>{if(busy)throw new Error('请等待当前操作完成');await save();const data=await api('/pages?projectId='+encodeURIComponent(p.id));generation.clear();projectId=p.id;projectName=p.name;pages=data;current=pages[0]||null;dirty=false;tab='materials';render();message('已打开项目：'+p.name);}});
const reading = await import('./reading.js');
const knowledge = await import('./knowledge.js');
const updateProjectSwitcher = projectSwitcher({
 ppt:{label:'切换 PPT 项目',manageLabel:'打开 PPT 画廊',load:()=>api('/projects'),name:item=>item.name,
  active:projectsUI.active,select:projectsUI.select,manage:projectsUI.open},
 reading:{label:'切换书目',manageLabel:'打开书目画廊',load:()=>api('/reading/books'),name:item=>item.title || '未命名书籍',
  active:reading.activeReadingBook,select:reading.switchReadingBook,manage:reading.openReading},
 knowledge:{label:'切换知识主题',knowledge:true,load:knowledge.refreshKnowledgeProjects,
  manageLabel:'打开主题画廊',manage:knowledge.openKnowledge}
});
const launcher = $('workspace-launcher');
const launcherButton = $('workspace-menu');
launcherButton.onclick = () => launcher.showModal();
$('launcher-close').onclick = () => launcher.close();
launcher.addEventListener('close', () => {
 if (!document.querySelector('dialog[open]')) launcherButton.focus({preventScroll:true});
});
for (const link of launcher.querySelectorAll('a')) {
 link.onclick = event => {
  if(event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return;
  launcher.close();
  if(link.hash===location.hash){
   if(link.hash==='#reading')reading.openReading();
   else if(link.hash==='#knowledge')knowledge.openKnowledge();
   else projectsUI.open();
  }
 };
}
function switchWorkspace(event){
 const isReading=location.hash==='#reading';
 const isKnowledge=location.hash==='#knowledge';
 $('reading-app').hidden=!isReading;
 $('knowledge-app').hidden=!isKnowledge;
 $('ppt-app').hidden=isReading||isKnowledge;
 syncNavigation();
 updateProjectSwitcher(isReading?'reading':isKnowledge?'knowledge':'ppt');
 for(const link of launcher.querySelectorAll('a')){
  if(link.hash===location.hash)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 }
 if(isReading)reading.openReading();
 else if(isKnowledge)knowledge.openKnowledge({choose:Boolean(event)||!new URLSearchParams(location.search).has('lesson')});
 else {
  renderLecturePreview();
  if(location.hash==='#ppt')projectsUI.open();
 }
}
function syncNavigation() {
 const main = document.querySelector('.app:not([hidden]) > main');
 document.querySelector('.topbar').classList.toggle('topbar--scrolled', (main?.scrollTop || window.scrollY) > 80);
}
document.addEventListener('scroll', event => {
 if (event.target === document || event.target.matches?.('.app:not([hidden]) > main')) syncNavigation();
}, {capture: true, passive: true});
window.addEventListener('hashchange',switchWorkspace);
switchWorkspace();
if(!location.hash)launcher.showModal();
