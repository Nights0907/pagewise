import express from 'express';
import multer from 'multer';
import {fileURLToPath} from 'node:url';
import {dirname,join,extname,resolve} from 'node:path';
import {Store,fail} from './lib/store.mjs';
import {DeepSeekService} from './lib/ai.mjs';
import {renderExport,isolatedDocument} from './lib/export.mjs';
const base=dirname(fileURLToPath(import.meta.url));
export function createApp({dataDir=join(base,'data'),ai=new DeepSeekService()}={}){
 const app=express(),store=new Store(dataDir);const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:24*1024*1024,files:1,fields:2}});app.disable('x-powered-by');
 app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');res.set('Referrer-Policy','no-referrer');res.set('Cache-Control','no-store');const host=req.headers.host||'';if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host))return res.status(403).json({error:'仅支持本机访问。'});if(req.headers.origin&&req.headers.origin!==`http://${host}`)return res.status(403).json({error:'拒绝跨来源访问。'});if(req.headers['sec-fetch-site']==='cross-site')return res.status(403).json({error:'拒绝跨站访问。'});next();});
 app.use(express.json({limit:'1mb'}));
 app.get('/api/status',(req,res)=>res.json({configured:Boolean(ai.key),model:ai.model,transcribeModel:ai.transcribeModel}));
 app.get('/api/pages',(req,res)=>res.json(store.list()));
 app.post('/api/pages/reorder',(req,res)=>res.json(store.reorder(req.body.ids,req.body.expected)));
 app.post('/api/pages',(req,res)=>res.status(201).json(store.create(String(req.body.title||'未命名页面').slice(0,200))));
 app.get('/api/pages/:id',(req,res)=>res.json(store.get(req.params.id)));
 app.patch('/api/pages/:id',(req,res)=>{const patch={};for(const k of ['title','transcript','notes','questions','extra'])if(k in req.body){if(typeof req.body[k]!=='string'||req.body[k].length>60000)throw fail('文字格式错误或超过 60000 字限制');patch[k]=req.body[k];}if('explanation'in req.body){const p=store.get(req.params.id);if(!p.expert)throw fail('请先生成专家理解');if(typeof req.body.explanation!=='string'||req.body.explanation.length>60000)throw fail('讲解文字无效');patch.expert={...p.expert,explanation:req.body.explanation};}res.json(store.update(req.params.id,req.body.revision,patch));});
 app.post('/api/pages/:id/upload/:kind',upload.single('file'),(req,res)=>{const {kind,id}=req.params;const f=req.file;if(!f||!['image','audio'].includes(kind))throw fail('请选择图片或音频文件');if(kind==='image'){if(f.size>10*1024*1024)throw fail('图片不能超过10MB');const b=f.buffer;const mime=b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP'?'image/webp':null;if(!mime)throw fail('请上传 PNG、JPEG 或 WebP 原图');f.mimetype=mime;}else{if(!['.mp3','.mp4','.m4a','.mpeg','.mpga','.wav','.webm','.ogg','.flac'].includes(extname(f.originalname).toLowerCase()))throw fail('不支持此音频格式');}res.json(store.attach(id,Number(req.body.revision),kind,f));});
 app.get('/api/pages/:id/asset/:kind',(req,res)=>{if(!['image','audio'].includes(req.params.kind))throw fail('无效素材');const file=store.get(req.params.id)[req.params.kind];if(!file)throw fail('素材不存在',404);res.type(file.mime).send(store.asset(file));});
 const jobs=new Set();
 app.post('/api/pages/:id/generate/:kind',upload.single('file'),async(req,res)=>{const {id,kind}=req.params;const p=store.get(id);if(p.revision!==Number(req.body.revision))throw fail('页面已被其他操作更新，请先重新载入。',409);if(jobs.has(id))throw fail('此页正在生成，请等待完成。',409);if(!['expert','lecture','transcript'].includes(kind))throw fail('无效生成类型');jobs.add(id);try{let patch;if(kind==='expert'){if(!p.image&&!p.transcript.trim())throw fail('请先上传原图或填写录音原文');const img=p.image?`data:${p.image.mime};base64,${store.asset(p.image).toString('base64')}`:null;patch={expert:{...await ai.expert(p,img),sourceVersion:p.sourceVersion,generatedAt:new Date().toISOString()}};}else if(kind==='transcript'){if(!p.audio)throw fail('请先上传录音片段');patch={transcript:await ai.transcribe(p.audio,req.file?.buffer||store.asset(p.audio))};}else{if(!p.expert||p.expert.sourceVersion!==p.sourceVersion)throw fail('请先根据当前素材生成 AI 专家理解');patch={lecture:{html:await ai.lecture(p),expertVersion:p.expertVersion,sourceVersion:p.sourceVersion,generatedAt:new Date().toISOString()}};}res.json(store.update(id,p.revision,patch));}finally{jobs.delete(id);}});
 app.get('/api/pages/:id/preview',(req,res)=>{const p=store.get(req.params.id);if(!p.lecture)throw fail('请先生成交互式讲解');res.set('Content-Security-Policy',"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'").type('html').send(isolatedDocument(p.lecture.html));});
 app.get('/api/pages/:id/export',(req,res)=>{const p=store.get(req.params.id);if(!p.lecture)throw fail('请先生成交互式讲解');if(p.lecture.sourceVersion!==p.sourceVersion||p.lecture.expertVersion!==p.expertVersion)throw fail('素材或专家理解已改变，请重新生成讲解后导出。',409);res.attachment('pagewise-'+p.id.slice(0,8)+'.html').type('html').send(renderExport(p));});
 app.use(express.static(join(base,'public')));
 app.use((err,req,res,next)=>{const status=err.code==='LIMIT_FILE_SIZE'?413:err.status||500;res.status(status).json({error:err.code==='LIMIT_FILE_SIZE'?'文件太大，音频最多24MB，图片最多10MB。':status===500?'处理失败，请检查文件内容或稍后重试。':err.message});});
 return app;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const port=Number(process.env.PORT||4318);createApp().listen(port,'127.0.0.1',()=>console.log(`知页已启动：http://127.0.0.1:${port}`));}
