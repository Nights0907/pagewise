export function generationProgress(){
 const region=document.createElement('section');region.id='generation-progress';region.className='generation-card';region.hidden=true;region.setAttribute('aria-label','AI 生成状态');
 region.innerHTML='<div class="generation-heading"><strong id="generation-title"></strong><span id="generation-time"></span></div><progress aria-labelledby="generation-title"></progress><p id="generation-status" role="status"></p><p class="hint" id="generation-tip"></p>';
 document.querySelector('.tabs').after(region);
 const title=region.querySelector('strong'),time=region.querySelector('#generation-time'),status=region.querySelector('#generation-status'),tip=region.querySelector('#generation-tip'),bar=region.querySelector('progress');
 let timer=null;
 function stop(){clearInterval(timer);timer=null;}
 return {
  start(kind){stop();region.hidden=false;region.dataset.state='loading';bar.hidden=false;bar.removeAttribute('value');title.textContent=kind==='expert'?'正在提炼关键洞察':kind==='lecture'?'正在构建交互式网页':'正在转写录音';status.textContent='请求处理中，结果返回后会自动保存。';const started=Date.now();const tips=kind==='expert'?['只挑最值得理解的关键点，讲清机制与取舍。','读完后，可以用自己的例子检验这些洞察。','等待时间取决于素材长度与模型响应，请保持页面打开。']:['用一幅主图和有效交互，让关键机制更直观。','生成后可直接在预览里操作，也可以下载离线打开。','等待时间取决于页面复杂度与模型响应，请保持页面打开。'];const update=()=>{const seconds=Math.floor((Date.now()-started)/1000);time.textContent='已等待 '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');tip.textContent=tips[Math.min(Math.floor(seconds/20),tips.length-1)];};update();timer=setInterval(update,1000);region.scrollIntoView({block:'nearest'});},
  finish(error){stop();region.dataset.state=error?'error':'done';bar.hidden=Boolean(error);if(!error)bar.value=1;title.textContent=error?'本次生成未完成':'生成完成';status.textContent=error||'结果已保存，可以查看并继续编辑。';tip.textContent=error?'已有素材和之前的结果仍保留，可稍后重试。':'';},
  clear(){stop();region.hidden=true;}
 };
}
