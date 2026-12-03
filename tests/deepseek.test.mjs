import test from 'node:test';
import assert from 'node:assert/strict';

test('reading expert requests a short explanation and caps an oversized reply at complete sentences', async () => {
 const {DeepSeekService}=await import('../lib/ai.mjs');
 const sentence='作者用具体的日常练习说明，理解需要反复检验。';
 let instructions;
 const ai=new DeepSeekService({key:'fixture',fetchImpl:async(url,options)=>{
  const request=JSON.parse(options.body);
  instructions=request.instructions;
  assert.match(request.instructions,/最多180字/);
  assert.match(request.input[0].content[0].text,/我的阅读体会/);
  return Response.json({status:'completed',output:[{content:[{type:'output_text',text:sentence.repeat(15)}]}]});
 }});
 const result=await ai.readingExpert({source:'读书需要回顾。',thoughts:'我的阅读体会'});
 assert.match(instructions,/观点、依据、推论/);
 assert.ok(result.length<=180);
 assert.ok(result.length>=80);
 assert.ok(result.endsWith('。'));
 assert.equal(result,sentence.repeat(Math.floor(180/sentence.length)));
 await ai.readingExpert({source:'读书需要回顾。',thoughts:'我的阅读体会'},'approachable');
 assert.match(instructions,/用日常语言/);
});
test('lecture sends original slide as vision input and separates auxiliary expert knowledge',async()=>{
 const {DeepSeekService}=await import('../lib/ai.mjs');let request;
 const ai=new DeepSeekService({key:'fixture',fetchImpl:async(url,options)=>{request=JSON.parse(options.body);return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'<html><body>讲解</body></html>'}]}]});}});
 const page={title:'原图优先',transcript:'讲者补充',notes:'不直接传递的私人笔记',expert:{summary:'辅助解读'}};
 await ai.lecture(page,'data:image/png;base64,original');
 assert.equal(request.input[0].content[1].image_url,'data:image/png;base64,original');
 const text=JSON.parse(request.input[0].content[0].text);assert.equal(text.辅助知识.专家讲解.summary,'辅助解读');assert.equal(text.辅助知识.本页录音原文,'讲者补充');assert.doesNotMatch(JSON.stringify(request.input),/不直接传递的私人笔记/);
 await ai.lecture(page,null);assert.equal(request.input[0].content.length,1);assert.equal(JSON.parse(request.input[0].content[0].text).原图状态,'未提供原图，只能依据本页录音原文，不得声称看到了PPT');
});

test('lecture accepts a fenced page with visible content and rejects a missing body', async () => {
 const {DeepSeekService}=await import('../lib/ai.mjs');
 let output='\n```html\n<!doctype html><html><body><main>图解</main></body></html>\n```\n';
 const ai=new DeepSeekService({key:'fixture',fetchImpl:async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:output}]}]})});
 assert.match(await ai.lecture({title:'图解'},null),/^<!doctype html>/);
 output='<html><head><title>空页面</title></head></html>';
 await assert.rejects(()=>ai.lecture({title:'图解'},null),/交互式网页生成不完整/);
});
test('knowledge page extracts a complete document even if the model wraps HTML in prose', async () => {
 const {DeepSeekService}=await import('../lib/ai.mjs');
 const html='<!doctype html><html><body><main data-lesson-book><section data-lesson-page="section-1"><details><summary>反馈</summary>测量后调整</details></section></main></body></html>';
 const sections=[{id:'section-1',title:'反馈',body:'测量后调整'}];
 let output=JSON.stringify({html});
 const ai=new DeepSeekService({key:'fixture',fetchImpl:async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:output}]}]})});
 assert.equal(await ai.knowledgePage('反馈',sections),html);
 output=['下面是网页。','```html',html,'```'].join('\n');
 assert.equal(await ai.knowledgePage('反馈',sections),html);
 await assert.rejects(()=>ai.knowledgePage('反馈',[{id:'section-2'}]),/分页与讲解章节不一致/);
 output=html.replace('</body></html>','');
 await assert.rejects(()=>ai.knowledgePage('反馈',sections),/交互式网页生成不完整/);
});
test('DeepSeek sends vision request and ASR to official endpoints with DeepSeek credentials',async()=>{
 const {DeepSeekService}=await import('../lib/ai.mjs');
 const expert={summary:'理解',explanation:'解释',concepts:[],relationships:[],answers:[],boundaries:[]};
 const ai=new DeepSeekService({key:'fixture-deepseek',model:'deepseek-flash',fetchImpl:async(url,options)=>{
  assert.equal(options.headers.Authorization,'Bearer fixture-deepseek');
  if(url==='https://api.deepseek.com/responses'){const body=JSON.parse(options.body);assert.equal(body.model,'deepseek-flash');assert.equal(body.input[0].content[1].image_url,'data:image/png;base64,abc');return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(expert)}]}]});}
  assert.equal(url,'https://api.deepseek.com/v1/tools/asr');assert.ok(options.body.get('file'));assert.equal(options.body.get('model'),null);return Response.json({text:'讲者原文'});
 }});
 assert.equal((await ai.expert({title:'PPT'},'data:image/png;base64,abc')).summary,'理解');
 const wav=Buffer.alloc(44+32000);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(32000,40);
 assert.equal(await ai.transcribe({mime:'audio/wav',originalName:'speech.wav'},wav),'讲者原文');
 await assert.rejects(()=>ai.transcribe({mime:'audio/mp3',originalName:'bad.mp3'},Buffer.from('bad')),/WAV/);
});
