import test from 'node:test';
import assert from 'node:assert/strict';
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
