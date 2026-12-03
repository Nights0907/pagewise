import express from 'express';
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import multer from 'multer';
import {fileURLToPath} from 'node:url';
import {dirname,join,extname,resolve} from 'node:path';
import {Store,fail} from './lib/store.mjs';
import {DeepSeekService} from './lib/ai.mjs';
import {renderExport,isolatedDocument,lectureDocument,renderShare,lectureContentPolicy} from './lib/export.mjs';
import {isTiffContainer,extractJpegPreview} from './lib/raw.mjs';
import {installReading} from './lib/reading.mjs';
import {installKnowledge} from './lib/knowledge.mjs';
import {knowledgeCoverGenerator} from './lib/knowledge-cover.mjs';
const base=dirname(fileURLToPath(import.meta.url));
const publicHosts=new Set(String(process.env.PUBLIC_HOSTS||'').split(',').map(host=>host.trim().toLowerCase()).filter(Boolean));
export function createApp({dataDir=join(base,'data'),ai=new DeepSeekService(),
 coverGenerator=ai instanceof DeepSeekService ? knowledgeCoverGenerator(ai) : undefined}={}){
 const app=express(),store=new Store(dataDir);const upload=multer({storage:multer.memoryStorage(),defParamCharset:'utf8',limits:{fileSize:24*1024*1024,files:1,fields:5}});const imageUpload=multer({storage:multer.memoryStorage(),defParamCharset:'utf8',limits:{fileSize:120*1024*1024,files:1,fields:5}});app.disable('x-powered-by');
 const settingsFile=join(dataDir,'settings.json');
 if(existsSync(settingsFile)){const saved=JSON.parse(readFileSync(settingsFile,'utf8'));ai.key=saved.apiKey;ai.model=saved.model;}
 app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');res.set('Referrer-Policy','no-referrer');res.set('Cache-Control','no-store');const host=req.headers.host||'',hostname=host.replace(/:\d+$/,'').toLowerCase();if(!/^(127\.0\.0\.1|localhost)$/.test(hostname)&&!publicHosts.has(hostname))return res.status(403).json({error:'仅支持本机或已授权的主机访问。'});if(req.headers.origin&&req.headers.origin!==`http://${host}`)return res.status(403).json({error:'拒绝跨来源访问。'});if(req.headers['sec-fetch-site']==='cross-site')return res.status(403).json({error:'拒绝跨站访问。'});next();});
 app.use(express.json({limit:'1mb'}));
 installReading(app,{dataDir,ai});
 installKnowledge(app,{dataDir,ai,coverGenerator});
 app.get('/api/projects',(req,res)=>res.json(store.projects().map(project=>{
  const pages=store.list(project.id);
  const cover=pages.find(page=>page.image);
  return {...project,pageCount:pages.length,thumbnail:cover ? `/api/pages/${cover.id}/asset/image?v=${cover.revision}` : null};
 })));
 app.post('/api/projects',(req,res)=>res.status(201).json(store.createProject(req.body.name)));
 app.get('/api/status',(req,res)=>res.json({configured:Boolean(ai.key),model:ai.model,transcribeModel:ai.transcribeModel}));
 app.get('/api/pages',(req,res)=>res.json(store.list(req.query.projectId)));
 app.post('/api/pages/reorder',(req,res)=>res.json(store.reorder(req.body.ids,req.body.expected,req.body.projectId)));
 app.post('/api/projects/:id/share',(req,res)=>{
  const project=store.projects().find(p=>p.id===req.params.id);if(!project)throw fail('项目不存在',404);
  const ids=req.body.pageIds;if(!Array.isArray(ids)||!ids.length)throw fail('请选择要导出的页面');
  if(ids.some(id=>typeof id!=='string')||new Set(ids).size!==ids.length)throw fail('页面选择无效');
  const pages=store.list(project.id).filter(p=>ids.includes(p.id));if(pages.length!==ids.length)throw fail('页面不存在或不属于当前项目');
  for(const p of pages){if(!p.lecture)throw fail('「'+p.title+'」还没有交互式页面，请先生成讲解',409);if(p.lecture.sourceVersion!==p.sourceVersion||p.lecture.expertVersion!==p.expertVersion)throw fail('「'+p.title+'」的讲解已过期，请重新生成后再导出',409);}
  const title=project.name+' · 分享讲解';
  const shareId=store.saveShare(renderShare({title,pages:pages.map(p=>({title:p.title,html:p.lecture.html}))}));
  res.status(201).json({url:'/share/'+shareId,pageCount:pages.length,title});
 });
 app.get('/share/:id',(req,res)=>{const file=store.sharePath(req.params.id);if(!existsSync(file))throw fail('分享链接不存在',404);res.type('html');if(req.query.download!==undefined)res.attachment('pagewise-share-'+req.params.id.slice(0,8)+'.html');res.send(readFileSync(file));});
 app.post('/api/pages',(req,res)=>res.status(201).json(store.create(String(req.body.title||'未命名页面').slice(0,200),req.body.projectId)));
 app.get('/api/pages/:id',(req,res)=>res.json(store.get(req.params.id)));
 app.patch('/api/pages/:id',(req,res)=>{const patch={};for(const k of ['title','transcript','notes','questions','extra'])if(k in req.body){if(typeof req.body[k]!=='string'||req.body[k].length>60000)throw fail('文字格式错误或超过 60000 字限制');patch[k]=req.body[k];}if('explanation'in req.body){const p=store.get(req.params.id);if(!p.expert)throw fail('请先生成专家理解');if(typeof req.body.explanation!=='string'||req.body.explanation.length>60000)throw fail('讲解文字无效');patch.expert={...p.expert,explanation:req.body.explanation};}res.json(store.update(req.params.id,req.body.revision,patch));});
 app.post('/api/pages/:id/upload/:kind',imageUpload.single('file'),(req,res)=>{const {kind,id}=req.params;const f=req.file;if(!f||!['image','audio'].includes(kind))throw fail('请选择图片或音频文件');if(kind==='image'){const b=f.buffer;const png=b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpeg=b[0]===255&&b[1]===216&&b[2]===255,webp=b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP';const mime=png?'image/png':jpeg?'image/jpeg':webp?'image/webp':null;if(mime){if(f.size>10*1024*1024)throw fail('图片不能超过10MB');f.mimetype=mime;}else if(isTiffContainer(b)){const preview=extractJpegPreview(b);if(!preview)throw fail('这个 DNG / TIFF 里没有可用的预览图，请先在原图软件里导出为 JPEG 再上传。');f.buffer=preview.buffer;f.mimetype='image/jpeg';f.size=preview.buffer.length;f.originalname=String(f.originalname||'slide.jpg').replace(/\.(dng|tif|tiff)$/i,'')+'.jpg';if(f.size>10*1024*1024)throw fail('这张 DNG 的内嵌预览图超过 10MB，请先压缩后再上传。');}else throw fail('请上传 PNG、JPEG、WebP、DNG 或 TIFF 原图');}else{if(f.size>24*1024*1024)throw fail('单页录音不能超过24MB');if(!['.mp3','.mp4','.m4a','.mpeg','.mpga','.wav','.webm','.ogg','.flac'].includes(extname(f.originalname).toLowerCase()))throw fail('不支持此音频格式');}res.json(store.attach(id,Number(req.body.revision),kind,f));});
 app.get('/api/pages/:id/asset/:kind',(req,res)=>{if(!['image','audio'].includes(req.params.kind))throw fail('无效素材');const file=store.get(req.params.id)[req.params.kind];if(!file)throw fail('素材不存在',404);res.type(file.mime).send(store.asset(file));});
 const jobs=new Set();
 const projectUpload=multer({storage:multer.memoryStorage(),defParamCharset:'utf8',limits:{fileSize:200*1024*1024,files:1,fields:2}});
 app.delete('/api/pages/:id',(req,res)=>res.json(store.trash(req.params.id,req.body.revision)));
 app.get('/api/trash',(req,res)=>res.json(store.trashList(req.query.projectId||'default')));
 app.post('/api/pages/:id/restore',(req,res)=>res.json(store.restore(req.params.id)));
 app.get('/api/projects/:id/materials',(req,res)=>res.json(store.materials(req.params.id)));
 app.put('/api/projects/:id/materials',(req,res)=>{if(typeof req.body.transcript!=='string'||req.body.transcript.length>200000)throw fail('讲稿最多20万字');res.json(store.saveMaterials(req.params.id,req.body.revision,{transcript:req.body.transcript}));});
 app.post('/api/projects/:id/audio',projectUpload.single('file'),(req,res)=>{
  const f=req.file;if(!f||!['.mp3','.wav','.m4a','.mp4','.webm','.ogg','.flac','.mpeg','.mpga'].includes(extname(f.originalname).toLowerCase()))throw fail('请选择支持的录音文件');
  res.json(store.attachProject(req.params.id,Number(req.body.revision),f));
 });
 app.get('/api/projects/:id/audio',(req,res)=>{const m=store.materials(req.params.id);if(!m.audio)throw fail('请先上传整篇录音',404);res.type(m.audio.mime).send(store.asset(m.audio));});
 app.post('/api/projects/:id/transcribe',upload.single('file'),async(req,res)=>{
  const id=req.params.id,key='project:'+id,m=store.materials(id),index=Number(req.body.index),total=Number(req.body.total);
  if(!m.audio||!req.file)throw fail('请先上传录音');
  if(req.body.audioName!==m.audio.name)throw fail('录音已更换，请重新开始',409);
  if(!Number.isInteger(index)||!Number.isInteger(total)||total<1||total>66||index<0||index>=total)throw fail('录音分段参数无效');
  if(m.totalChunks&&m.totalChunks!==total)throw fail('录音分段不一致，请重新上传',409);
  if(index<m.chunks.length)return res.json(m);
  if(index!==m.chunks.length)throw fail('请按录音顺序转写',409);
  if(jobs.has(key))throw fail('正在转写本项目，请稍候',409);
  jobs.add(key);try{const text=await ai.transcribe(m.audio,req.file.buffer);res.json(store.saveMaterials(id,m.revision,{chunks:[...m.chunks,text],totalChunks:total}));}finally{jobs.delete(key);}
 });

 app.put('/api/settings',(req,res)=>{
  const {apiKey,model}=req.body;
  if(typeof model!=='string'||! /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$/.test(model))throw fail('请填写有效的模型名称（最多120个字符）');
  if(apiKey!==undefined&&(typeof apiKey!=='string'||apiKey.length>512||/\s/.test(apiKey)))throw fail('API Key 格式无效，请检查空格或换行');
  if(jobs.size)throw fail('请等待当前 AI 生成完成后再修改配置',409);
  const next={apiKey:apiKey||ai.key||'',model};
  writeFileSync(settingsFile+'.tmp',JSON.stringify(next),{mode:0o600});renameSync(settingsFile+'.tmp',settingsFile);
  ai.key=next.apiKey;ai.model=next.model;
  res.json({configured:Boolean(ai.key),model:ai.model,transcribeModel:ai.transcribeModel});
 });
 app.post('/api/pages/:id/generate/:kind',upload.single('file'),async(req,res)=>{const {id,kind}=req.params;const p=store.get(id);if(p.revision!==Number(req.body.revision))throw fail('页面已被其他操作更新，请先重新载入。',409);if(jobs.has(id))throw fail('此页正在生成，请等待完成。',409);if(!['expert','lecture','transcript'].includes(kind))throw fail('无效生成类型');jobs.add(id);try{let patch;if(kind==='expert'){if(!p.image&&!p.transcript.trim())throw fail('请先上传原图或填写录音原文');const img=p.image?`data:${p.image.mime};base64,${store.asset(p.image).toString('base64')}`:null;patch={expert:{...await ai.expert(p,img),sourceVersion:p.sourceVersion,generatedAt:new Date().toISOString()}};}else if(kind==='transcript'){if(!p.audio)throw fail('请先上传录音片段');patch={transcript:await ai.transcribe(p.audio,req.file?.buffer||store.asset(p.audio))};}else{if(!p.expert||p.expert.sourceVersion!==p.sourceVersion)throw fail('请先根据当前素材生成 AI 专家理解');patch={lecture:{html:await ai.lecture(p,p.image?`data:${p.image.mime};base64,${store.asset(p.image).toString('base64')}`:null),expertVersion:p.expertVersion,sourceVersion:p.sourceVersion,generatedAt:new Date().toISOString()}};}res.json(store.update(id,p.revision,patch));}finally{jobs.delete(id);}});
 app.get('/api/pages/:id/preview',(req,res)=>{const p=store.get(req.params.id);if(!p.lecture)throw fail('请先生成交互式网页');res.set('Content-Security-Policy',`sandbox allow-scripts; ${lectureContentPolicy}`).type('html').send(lectureDocument(p.lecture.html,{scroll:true}));});
 app.get('/api/pages/:id/export',(req,res)=>{const p=store.get(req.params.id);if(!p.lecture)throw fail('请先生成交互式讲解');if(p.lecture.sourceVersion!==p.sourceVersion||p.lecture.expertVersion!==p.expertVersion)throw fail('素材或专家理解已改变，请重新生成讲解后导出。',409);res.attachment('pagewise-'+p.id.slice(0,8)+'.html').type('html').send(renderExport(p));});
 app.use(express.static(join(base,'public')));
 app.use((err,req,res,next)=>{const status=err.code==='LIMIT_FILE_SIZE'?413:err.status||500;res.status(status).json({error:err.code==='LIMIT_FILE_SIZE'?'文件太大：整篇录音最多200MB，单页录音最多24MB，图片最多10MB，DNG / TIFF 原片最多120MB。':status===500?'处理失败，请检查文件内容或稍后重试。':err.message});});
 return app;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const port=Number(process.env.PORT||4318),host=process.env.HOST||'127.0.0.1';createApp().listen(port,host,()=>console.log(`知页已启动：http://${host}:${port}`));}
