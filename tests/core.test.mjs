import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('storage persists notes, rejects stale writes, and detects outdated expert knowledge',async t=>{
 const {Store}=await import('../lib/store.mjs');const dir=mkdtempSync(join(tmpdir(),'pagewise-test-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const s=new Store(dir);let p=s.create('P1');p=s.update(p.id,p.revision,{notes:'我的思考'});assert.equal(new Store(dir).get(p.id).notes,'我的思考');
 assert.throws(()=>s.update(p.id,0,{notes:'覆盖'}),/其他操作/);
 p=s.update(p.id,p.revision,{expert:{summary:'知识',sourceVersion:p.sourceVersion}});p=s.update(p.id,p.revision,{transcript:'新的原文'});assert.notEqual(p.sourceVersion,p.expert.sourceVersion);assert.equal(p.notes,'我的思考');
 assert.throws(()=>s.get('../secret'),/无效/);
 p=s.attach(p.id,p.revision,'audio',{buffer:Buffer.from('audio'),mimetype:'audio/wav',originalname:'first.wav',size:5});
 p=s.update(p.id,p.revision,{transcript:'旧录音的内容'});
 p=s.attach(p.id,p.revision,'audio',{buffer:Buffer.from('new'),mimetype:'audio/wav',originalname:'new.wav',size:3});
 assert.equal(p.transcript,'');assert.equal(p.previousTranscript,'旧录音的内容');
});
test('AI input includes slide image and distinguishes personal notes; incomplete output never becomes knowledge',async()=>{
 const {makeExpertRequest,readOutput}=await import('../lib/ai.mjs');const r=makeExpertRequest({title:'页',transcript:'讲者原文',notes:'个人观点',questions:'为什么',extra:''},'data:image/png;base64,abc','test-model');
 assert.equal(r.model,'test-model');assert.equal(r.input[0].content[1].image_url,'data:image/png;base64,abc');assert.match(r.input[0].content[0].text,/个人观点/);assert.equal(r.text.format.type,'json_schema');
 assert.throws(()=>readOutput({status:'incomplete',output:[]}),/不完整/);assert.throws(()=>readOutput({status:'completed',output:[{content:[{type:'refusal',refusal:'拒绝'}]}]}),/拒绝/);
 assert.equal(readOutput({status:'completed',output:[{content:[{type:'output_text',text:'结果'}]}]}),'结果');
});
test('export isolates generated HTML and does not disclose personal material',async()=>{
 const {renderExport}=await import('../lib/export.mjs');const html=renderExport({title:'标题<script>',notes:'私有笔记',transcript:'私有录音',lecture:{html:'<html><body>讲解<script>document.body.dataset.done=1</script></body></html>'}});
 assert.match(html,/sandbox="allow-scripts"/);assert.doesNotMatch(html,/allow-same-origin|私有笔记|私有录音/);assert.match(html,/default-src/);assert.match(html,/标题&lt;script&gt;/);
});
