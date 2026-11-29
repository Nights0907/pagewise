import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.mjs';
const expert={summary:'核心知识',concepts:[{name:'协同',explanation:'配合完成任务',evidence:'录音',source:'录音原文'}],relationships:['需求与能力'],explanation:'解释',answers:['答复'],boundaries:['需授权']};
async function setup(t,ai){const dir=mkdtempSync(join(tmpdir(),'pagewise-http-'));const server=createApp({dataDir:dir,ai}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(async()=>{await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});});const base='http://127.0.0.1:'+server.address().port;return {call:(path,opt)=>fetch(base+path,opt),base};}
const send=(method,body)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
test('HTTP lifecycle persists uploaded image, knowledge and isolated export; changed sources block outdated lecture export',async t=>{
 const ai={key:'not-real-secret',model:'fixture',expert:async(p,img)=>{assert.match(img,/^data:image\/png;base64,/);assert.equal(p.notes,'我的感触');return expert;},lecture:async()=>'<html><body><button onclick="this.textContent=2">1</button></body></html>'};
 const {call}=await setup(t,ai);let p=await(await call('/api/pages',send('POST',{title:'演示页'}))).json();
 p=await(await call('/api/pages/'+p.id,send('PATCH',{revision:p.revision,notes:'我的感触'}))).json();
 const form=new FormData();form.append('revision',p.revision);form.append('file',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jxWYAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'slide.png');
 p=await(await call('/api/pages/'+p.id+'/upload/image',{method:'POST',body:form})).json();assert.equal(p.image.mime,'image/png');
 p=await(await call('/api/pages/'+p.id+'/generate/expert',send('POST',{revision:p.revision}))).json();assert.equal(p.expert.summary,'核心知识');
 p=await(await call('/api/pages/'+p.id+'/generate/lecture',send('POST',{revision:p.revision}))).json();assert.match(p.lecture.html,/<button/);
 const preview=await call('/api/pages/'+p.id+'/preview');assert.match(preview.headers.get('content-security-policy')||'',/sandbox allow-scripts/);
 const exported=await call('/api/pages/'+p.id+'/export');assert.equal(exported.status,200);assert.match(await exported.text(),/sandbox="allow-scripts"/);
 p=await(await call('/api/pages/'+p.id,send('PATCH',{revision:p.revision,transcript:'资料变更'}))).json();assert.equal((await call('/api/pages/'+p.id+'/export')).status,409);assert.equal((await call('/api/pages/'+p.id+'/generate/lecture',send('POST',{revision:p.revision}))).status,400);
 const status=await(await call('/api/status')).text();assert.doesNotMatch(status,/not-real-secret/);
 assert.equal((await call('/api/pages',{headers:{Origin:'https://untrusted.example'}})).status,403);
 assert.equal((await call('/.env')).status,404);
});
test('AI result cannot overwrite edits saved while generation is in flight',async t=>{
 let resolveAI,started;const begun=new Promise(r=>started=r);const ai={expert:async()=>{started();return new Promise(r=>resolveAI=r);}};const {call}=await setup(t,ai);
 let p=await(await call('/api/pages',send('POST',{title:'页'}))).json();p=await(await call('/api/pages/'+p.id,send('PATCH',{revision:p.revision,transcript:'原文'}))).json();
 const pending=call('/api/pages/'+p.id+'/generate/expert',send('POST',{revision:p.revision}));await begun;
 await call('/api/pages/'+p.id,send('PATCH',{revision:p.revision,notes:'保留的新笔记'}));resolveAI(expert);assert.equal((await pending).status,409);
 p=await(await call('/api/pages/'+p.id)).json();assert.equal(p.notes,'保留的新笔记');assert.equal(p.expert,null);
});
test('missing key and unsupported image fail clearly without destroying page',async t=>{
 const {DeepSeekService}=await import('../lib/ai.mjs');const {call}=await setup(t,new DeepSeekService({key:''}));let p=await(await call('/api/pages',send('POST',{}))).json();p=await(await call('/api/pages/'+p.id,send('PATCH',{revision:p.revision,transcript:'讲者内容'}))).json();
 const result=await call('/api/pages/'+p.id+'/generate/expert',send('POST',{revision:p.revision}));assert.equal(result.status,503);assert.match((await result.json()).error,/API Key/);
 const f=new FormData();f.append('revision',p.revision);f.append('file',new Blob(['<script>bad</script>'],{type:'image/png'}),'bad.png');assert.equal((await call('/api/pages/'+p.id+'/upload/image',{method:'POST',body:f})).status,400);assert.equal((await(await call('/api/pages/'+p.id)).json()).transcript,'讲者内容');
});
