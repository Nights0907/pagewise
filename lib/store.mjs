import {mkdirSync,readFileSync,writeFileSync,renameSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
export function fail(message,status=400){return Object.assign(new Error(message),{status});}
export class Store{
 constructor(dir){this.dir=dir;mkdirSync(join(dir,'pages'),{recursive:true});mkdirSync(join(dir,'assets'),{recursive:true});}
 path(id){if(!/^[a-f0-9-]{36}$/.test(id))throw fail('无效页面编号');return join(this.dir,'pages',id+'.json');}
 get(id){const f=this.path(id);if(!existsSync(f))throw fail('页面不存在',404);return JSON.parse(readFileSync(f,'utf8'));}
 list(){const items=readdirSync(join(this.dir,'pages')).filter(n=>n.endsWith('.json')).map(n=>this.get(n.slice(0,-5))).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));const file=join(this.dir,'order.json');const order=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[];const rank=new Map(order.map((id,i)=>[id,i]));return items.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));}
 reorder(ids,expected){const current=this.list().map(p=>p.id);if(!Array.isArray(expected)||JSON.stringify(current)!==JSON.stringify(expected))throw fail('页面列表或顺序已变化，请刷新后重新排序。',409);if(!Array.isArray(ids)||ids.length!==current.length||new Set(ids).size!==ids.length||ids.some(id=>!current.includes(id)))throw fail('无效页面顺序',400);const file=join(this.dir,'order.json');writeFileSync(file+'.tmp',JSON.stringify(ids));renameSync(file+'.tmp',file);return this.list();}
 write(p){const file=this.path(p.id);writeFileSync(file+'.tmp',JSON.stringify(p,null,2));renameSync(file+'.tmp',file);return p;}
 create(title='未命名页面'){return this.write({id:randomUUID(),title,revision:0,sourceVersion:0,expertVersion:0,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),image:null,audio:null,transcript:'',notes:'',questions:'',extra:'',expert:null,lecture:null});}
 update(id,revision,patch){const p=this.get(id);if(p.revision!==revision)throw fail('页面已被其他操作更新，请重新载入后再保存。',409);const source=['title','transcript','notes','questions','extra','image','audio'].some(k=>k in patch&&JSON.stringify(p[k])!==JSON.stringify(patch[k]));if(source)p.sourceVersion++;if('expert'in patch)p.expertVersion++;Object.assign(p,patch,{id,revision:p.revision+1,updatedAt:new Date().toISOString()});return this.write(p);}
 attach(id,revision,kind,file){const p=this.get(id);if(p.revision!==revision)throw fail('页面已被其他操作更新，请重新载入。',409);const name=randomUUID();writeFileSync(join(this.dir,'assets',name),file.buffer);const patch={[kind]:{name,mime:file.mimetype,originalName:file.originalname,size:file.size}};if(kind==='audio'&&p.transcript){patch.previousTranscript=p.transcript;patch.transcript='';}return this.update(id,revision,patch);}
 asset(file){if(!file||!/^[a-f0-9-]{36}$/.test(file.name))throw fail('素材不存在',404);return readFileSync(join(this.dir,'assets',file.name));}
}
