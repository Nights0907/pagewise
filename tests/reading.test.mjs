import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.mjs';

async function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pagewise-reading-'));
  const ai = {
    async readingOcr() { return '识别后的原文。'; },
    async readingExpert(note, style) { return `专家理解 · ${style}`; },
    async readingCard() { return {quote: '虚构摘录', insight: '我的思考与专家理解'}; },
  };
  const server = createApp({dataDir: dir, ai}).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(dir, {recursive: true, force: true});
  });
  return (path, method = 'GET', body) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
    method,
    ...(body instanceof FormData ? {body} : {headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}),
  });
}

test('replacing a reading photo keeps one active image and preserves the edited source', async t => {
  const call = await setup(t);
  let note = await (await call('/reading', 'POST', {})).json();
  const path = `/reading/${note.id}`;
  async function upload(name) {
    const form = new FormData();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64');
    form.append('revision', note.revision);
    form.append('file', new Blob([png], {type: 'image/png'}), name);
    const response = await call(`${path}/photos`, 'POST', form);
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  }
  note = await upload('first.png');
  const first = note.photos[0].id;
  const recognized = await call(`${path}/generate/ocr`, 'POST', {revision: note.revision, photoId: first});
  assert.equal(recognized.status, 200);
  note = await recognized.json();
  assert.deepEqual(note.recognized, [first]);
  note = await upload('second.png');
  assert.equal(note.photos.length, 1);
  assert.equal(note.photos[0].name, 'second.png');
  assert.deepEqual(note.recognized, []);
  assert.equal(note.source, '识别后的原文。');
  assert.equal((await call(`${path}/photos/${first}`)).status, 404);
});

test('reading cards enforce the corrected source after generation and editing', async t => {
  const call = await setup(t);
  const created = await call('/reading', 'POST', {});
  assert.equal(created.status, 201);
  let note = await created.json();
  const path = `/reading/${note.id}`;
  const update = async (method, suffix, body) => {
    const res = await call(path + suffix, method, {revision: note.revision, ...body});
    assert.equal(res.status, 200, await res.clone().text());
    note = await res.json();
  };
  const source = '这是校对后的书页。第二句原文。';
  await update('PATCH', '', {source, thoughts: '我的思考', title: '一本书', author: '作者'});
  const backgrounds = await (await call('/reading/backgrounds')).json();
  assert.deepEqual(backgrounds.map(background => background.id), ['bg1', 'bg2', 'bg3', 'bg4']);
  for (const {id} of backgrounds) {
    const response = await call(`/reading/backgrounds/${id}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(Buffer.from(await response.arrayBuffer()).readUInt32BE(), 0x89504e47);
  }
  assert.equal((await call('/reading/backgrounds', 'POST', {})).status, 404);
  assert.equal((await call(path, 'PATCH', {revision: note.revision, backgroundId: 'unlisted'})).status, 400);
  assert.equal((await call(path + '/generate/expert', 'POST', {revision: note.revision, style: 'constructor'})).status, 400);
  await update('POST', '/generate/expert', {style: 'approachable'});
  assert.equal(note.expert.style, 'approachable');
  assert.equal(note.expert.text, '专家理解 · approachable');
  await update('POST', '/generate/expert');
  assert.equal(note.expert.style, 'rigorous');
  await update('POST', '/generate/card');
  await update('PATCH', '', {backgroundId: 'bg4'});
  assert.equal(note.backgroundId, 'bg4');
  assert.ok(note.card.quote && source.includes(note.card.quote));
  assert.equal(note.card.insight, '我的思考与专家理解');
  const invalid = await call(path, 'PATCH', {revision: note.revision, card: {...note.card, quote: '这是书页。'}});
  assert.equal(invalid.status, 400);
  await update('PATCH', '', {card: {...note.card, quote: '第二句原文。', title: '更正书名'}});
  assert.equal(note.card.quote, '第二句原文。');
  assert.equal(note.card.title, '更正书名');
  await update('PATCH', '', {source: '重新校对后的原文。'});
  assert.notEqual(note.card.sourceVersion, note.sourceVersion);
  assert.deepEqual(await (await call('/pages')).json(), []);
});

test('book projects own multiple isolated notes with shared attribution and support legacy notes', async t => {
  const call = await setup(t);
  const create = async (path, body) => {
    const response = await call(path, 'POST', body);
    assert.equal(response.status, 201, await response.clone().text());
    return response.json();
  };
  const book = await create('/reading/books', {title: ' 读书项目 ', author: ' 作者 '});
  const other = await create('/reading/books', {title: '另一本书', author: '另一位作者'});
  const bookPath = `/reading/books/${book.id}/notes`;
  const first = await create(bookPath, {});
  const second = await create(bookPath, {});
  assert.deepEqual([first.title, first.author, second.title, second.author], ['读书项目', '作者', '读书项目', '作者']);
  assert.notEqual(first.id, second.id);
  const notes = await (await call(bookPath)).json();
  assert.deepEqual(notes.map(note => note.id), [first.id, second.id]);
  assert.deepEqual(await (await call(`/reading/books/${other.id}/notes`)).json(), []);
  assert.equal((await call(`/reading/${first.id}`, 'PATCH', {revision: first.revision, title: '试图覆盖书名'})).status, 400);
  const legacy = await create('/reading', {});
  await call(`/reading/${legacy.id}`, 'PATCH', {revision: legacy.revision, title: '旧书', author: '旧作者', source: '已保存原文'});
  const projects = await (await call('/reading/books')).json();
  assert.equal(projects.find(project => project.id === legacy.id).noteCount, 1);
  assert.equal(projects.find(project => project.id === book.id).noteCount, 2);
  const legacyNotes = await (await call(`/reading/books/${legacy.id}/notes`)).json();
  assert.equal(legacyNotes[0].id, legacy.id);
  assert.equal((await (await call(`/reading/${legacy.id}`)).json()).source, '已保存原文');
});
