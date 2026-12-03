export async function decodeRecording(blob){
 const context=new AudioContext();let decoded;
 try{decoded=await context.decodeAudioData(await blob.arrayBuffer());}
 catch{throw new Error('浏览器无法解码这段录音，请改用 WAV 或 MP3。');}
 finally{await context.close();}
 if(decoded.duration>7200)throw new Error('整篇录音最多支持2小时，请拆成多个项目录音。');
 if(!decoded.length)throw new Error('录音为空。');
 return decoded;
}
export async function recordingChunk(decoded,start=0,duration=decoded.duration){
 const offline=new OfflineAudioContext(1,Math.ceil(duration*16000),16000);
 const source=offline.createBufferSource();source.buffer=decoded;source.connect(offline.destination);source.start(0,start,duration);
 const pcm=(await offline.startRendering()).getChannelData(0),buffer=new ArrayBuffer(44+pcm.length*2),view=new DataView(buffer);
 const text=(offset,value)=>[...value].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
 text(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,pcm.length*2,true);
 for(let i=0;i<pcm.length;i++){const sample=Math.max(-1,Math.min(1,pcm[i]));view.setInt16(44+i*2,sample<0?sample*32768:sample*32767,true);}
 return new Blob([buffer],{type:'audio/wav'});
}

export async function transcriptionWav(blob){const decoded=await decodeRecording(blob);if(decoded.duration>120)throw new Error('单页录音最多120秒，整篇录音请使用「整篇录音与讲稿」。');return recordingChunk(decoded);}
