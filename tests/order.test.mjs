import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../lib/store.mjs';
test('moving pages persists order, preserves page content and appends new pages',t=>{
 const dir=mkdtempSync(join(tmpdir(),'pagewise-order-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const s=new Store(dir),a=s.create('A'),b=s.create('B'),c=s.create('C');
 const before=s.list().map(p=>p.id);
 assert.deepEqual(s.reorder([c.id,a.id,b.id],before).map(p=>p.title),['C','A','B']);
 assert.deepEqual(new Store(dir).list().map(p=>p.title),['C','A','B']);
 assert.deepEqual(s.get(a.id),a);
 s.create('D');assert.deepEqual(s.list().map(p=>p.title),['C','A','B','D']);
 const now=s.list().map(p=>p.id);
 assert.throws(()=>s.reorder([a.id,a.id,b.id,c.id],now),/顺序/);
 assert.throws(()=>s.reorder(before,before),/变化/);
 assert.deepEqual(s.list().map(p=>p.id),now);
});
