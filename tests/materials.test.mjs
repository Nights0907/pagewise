import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../lib/store.mjs';
test('trash is reversible, scoped and rejects stale writes',t=>{
 const dir=mkdtempSync(join(tmpdir(),'pagewise-trash-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const s=new Store(dir);
 const p=s.create('保留资料');s.update(p.id,0,{notes:'笔记'});
 assert.throws(()=>s.trash(p.id,0));s.trash(p.id,1);assert.equal(s.list().length,0);assert.equal(s.trashList('default').length,1);
 assert.throws(()=>s.update(p.id,2,{notes:'不应覆盖'}));s.restore(p.id);assert.equal(s.list()[0].notes,'笔记');
});
test('project materials persist with revision checks and independent audio transcripts',t=>{
 const dir=mkdtempSync(join(tmpdir(),'pagewise-materials-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const s=new Store(dir);
 const project=s.createProject('新项目');let m=s.materials(project.id);m=s.saveMaterials(project.id,m.revision,{transcript:'整篇讲稿'});
 assert.equal(new Store(dir).materials(project.id).transcript,'整篇讲稿');assert.equal(s.materials('default').transcript,'');
 assert.throws(()=>s.saveMaterials(project.id,0,{transcript:'旧的'}));assert.throws(()=>s.materials('../outside'));
});
test('legacy latin1-mojibake audio names are repaired on read',t=>{
 const dir=mkdtempSync(join(tmpdir(),'pagewise-name-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const s=new Store(dir);
 const mangled=Buffer.from('整场分享录音.m4a','utf8').toString('latin1');
 s.saveMaterials('default',0,{audio:{name:'0b8b0e5a-0000-4000-8000-000000000000',mime:'audio/mp4',originalName:mangled,size:1}});
 assert.equal(s.materials('default').audio.originalName,'整场分享录音.m4a');
});
