import {decodeRecording,recordingChunk} from './audio.js';
const timeLabel=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
export function projectMaterials({api,getProjectId}){
 const dialog=document.createElement('dialog');dialog.className='materials-dialog';dialog.setAttribute('aria-label','整篇录音与讲稿');
 dialog.innerHTML=`<header class="dialog-head"><div><h2>整篇录音与讲稿</h2><p class="hint">先导入整场分享的录音或讲稿；转写完成后，回到任意一页就能从整篇内容中挑选本页原文。</p></div><button class="dialog-close" data-action="close" aria-label="关闭">✕</button></header>
 <section class="material-card"><div class="card-head"><h3>整篇录音</h3><span class="badge" data-field="audio-badge" hidden></span></div>
 <div class="row"><label class="file-button">上传 / 更换录音<input data-field="audio" type="file" accept=".mp3,.wav,.m4a,.mp4,.ogg,.webm,.flac,.mpeg,.mpga"></label><label class="file-button">导入 TXT 讲稿<input data-field="text-file" type="file" accept=".txt,text/plain"></label></div>
 <p class="hint" data-field="audio-name"></p><audio data-field="player" controls hidden></audio>
 <div class="row"><button data-action="transcribe" class="primary">开始语音转文字</button><button data-action="stop" class="quiet" hidden>完成本段后暂停</button></div>
 <div class="progress-row" data-field="progress-row" hidden><progress data-field="progress" max="1" value="0" aria-label="录音转写进度"></progress><span class="hint" data-field="progress-text"></span></div>
 <p class="material-status" data-field="status" role="status"></p></section>
 <section class="material-card" data-field="chunks-card" hidden><div class="card-head"><h3>分段转写</h3><button data-action="adopt" class="quiet small">合并进讲稿</button></div><ol class="chunk-list" data-field="chunks"></ol></section>
 <section class="material-card"><div class="card-head"><h3>整篇讲稿</h3><span class="hint" data-field="count"></span></div><textarea id="project-transcript" maxlength="200000" rows="10" placeholder="整篇分享的原文或已有讲稿"></textarea><div class="row"><button data-action="save" class="primary">保存讲稿</button></div></section>`;
 document.body.append(dialog);
 const find=s=>dialog.querySelector(s),field=n=>find('[data-field="'+n+'"]'),action=n=>find('[data-action="'+n+'"]'),editor=find('textarea');
 let id=null,m=null,running=false,stop=false,dirty=false;
 const status=t=>field('status').textContent=t;
 function renderCount(){field('count').textContent=editor.value.length.toLocaleString('zh-CN')+' / 200,000 字';}
 function render(){
  const a=m.audio;field('audio-name').textContent=a?'已上传：'+a.originalName:'尚未上传整篇录音';field('audio-badge').hidden=!a;if(a)field('audio-badge').textContent=(a.size/1024/1024).toFixed(1)+' MB';
  const player=field('player');player.hidden=!a;if(a){const src='/api/projects/'+id+'/audio?v='+a.name;if(player.getAttribute('src')!==src)player.src=src;}else player.removeAttribute('src');
  field('chunks').replaceChildren(...m.chunks.map((text,i)=>{const li=document.createElement('li');const time=document.createElement('time');time.textContent=timeLabel(i*110);const p=document.createElement('p');p.textContent=text;li.append(time,p);return li;}));
  field('chunks-card').hidden=!m.chunks.length;
  field('progress-row').hidden=!m.totalChunks;const progress=field('progress');progress.max=m.totalChunks||1;progress.value=m.chunks.length;field('progress-text').textContent=m.totalChunks?m.chunks.length+' / '+m.totalChunks+' 段':'';
  const done=Boolean(m.totalChunks&&m.chunks.length>=m.totalChunks);action('transcribe').disabled=running||!m.audio||done;action('transcribe').textContent=done?'转写已完成':m.chunks.length?'继续语音转文字':'开始语音转文字';
  action('adopt').disabled=running||!m.chunks.length;action('save').disabled=running||!dirty;renderCount();
 }
 function lock(value){running=value;dialog.querySelectorAll('button,input,textarea').forEach(e=>e.disabled=value);action('stop').hidden=!value;action('stop').disabled=false;if(!value)render();}
 async function run(fn){if(running)return;lock(true);try{await fn();}catch(e){status(e.message+'；已完成的转写片段会保留。');}finally{lock(false);}}
 async function save(){m=await api('/projects/'+id+'/materials',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:m.revision,transcript:editor.value})});dirty=false;render();}
 async function open(){if(running)return;id=getProjectId();try{m=await api('/projects/'+id+'/materials');editor.value=m.transcript;dirty=false;stop=false;status('');render();dialog.showModal();}catch(e){alert(e.message);}}
 editor.addEventListener('input',()=>{dirty=true;action('save').disabled=running;renderCount();});
 action('close').onclick=()=>{if(!running&&(!dirty||confirm('讲稿尚未保存，放弃本次修改？')))dialog.close();};
 dialog.addEventListener('cancel',e=>{if(running||(dirty&&!confirm('讲稿尚未保存，放弃本次修改？')))e.preventDefault();});
 window.addEventListener('beforeunload',e=>{if(running||dirty){e.preventDefault();e.returnValue='';}});
 field('audio').onchange=e=>{const file=e.target.files[0];if(!file)return;if(file.size>200*1024*1024){status('整篇录音不能超过200MB');e.target.value='';return;}if(m.audio&&!confirm('更换录音将重置分段转写进度，已保存讲稿会保留。继续？')){e.target.value='';return;}run(async()=>{await save();status('正在上传整篇录音…');const form=new FormData();form.append('revision',m.revision);form.append('file',file);m=await api('/projects/'+id+'/audio',{method:'POST',body:form});status('录音已保存，可以开始语音转文字。');}).finally(()=>e.target.value='');};
 field('text-file').onchange=e=>{const file=e.target.files[0];if(!file)return;run(async()=>{if(file.size>800000)throw new Error('TXT 讲稿文件过大');const text=await file.text();if(editor.value.length+text.length>200000)throw new Error('讲稿最多20万字');editor.value+=(editor.value?'\n\n':'')+text;dirty=true;status('TXT 已追加，请检查后保存讲稿。');}).finally(()=>e.target.value='');};
 action('save').onclick=()=>run(async()=>{await save();status('整篇讲稿已保存。');});
 action('adopt').onclick=()=>{const text=m.chunks.map((t,i)=>'['+timeLabel(i*110)+'] '+t).join('\n\n');if(editor.value.length+text.length+2>200000){status('讲稿最多20万字');return;}editor.value+=(editor.value?'\n\n':'')+text;dirty=true;action('save').disabled=false;renderCount();status('分段转写已追加，请校正后保存讲稿。');};
 action('stop').onclick=()=>{stop=true;action('stop').disabled=true;status('正在完成本段，随后暂停…');};
 action('transcribe').onclick=()=>run(async()=>{
  await save();stop=false;status('正在准备音频，长录音可能需要一些时间…');
  const r=await fetch('/api/projects/'+id+'/audio');if(!r.ok)throw new Error('无法读取录音');
  const decoded=await decodeRecording(await r.blob()),total=Math.ceil(decoded.duration/110);
  for(let i=m.chunks.length;i<total;i++){if(stop)break;status('正在转写第 '+(i+1)+' / '+total+' 段，结果返回后自动保存');const progress=field('progress');field('progress-row').hidden=false;field('progress-text').textContent=i+' / '+total+' 段';progress.max=total;progress.value=i;
   const wav=await recordingChunk(decoded,i*110,Math.min(110,decoded.duration-i*110));const form=new FormData();form.append('index',i);form.append('total',total);form.append('audioName',m.audio.name);form.append('file',wav,'speech.wav');
   m=await api('/projects/'+id+'/transcribe',{method:'POST',body:form});render();
  }
  status(m.chunks.length===total?'转写完成，可以把分段转写合并进讲稿后保存。':'已暂停，点击「继续语音转文字」可从已完成位置接着转。');
 });
 document.getElementById('project-materials').onclick=open;
 document.addEventListener('new-project-opened',open);
 return {open};
}
