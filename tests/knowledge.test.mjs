import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.mjs';

test('knowledge sessions save scoped follow-up branches and assess a recitation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'pagewise-knowledge-'));
  const contexts = [];
  const stages = [];
  const ai = {
    async knowledgeLesson(topic) {
      stages.push(['explanation', topic]);
      return {sections: [
        {title: '反馈如何发生', body: '用过去的信息调整下一步。', questions: ['测量什么？', '多久调整一次？', '没有反馈会怎样？']},
        {title: '恒温器', body: '室温低于目标时打开暖气。', questions: ['为什么需要量室温？', '什么时候关暖气？', '温度一直偏低怎么办？']},
      ], keyPoints: ['测量结果', '根据结果调整']};
    },
    async knowledgePage(topic, sections) {
      stages.push(['page', topic, sections.map(section => section.body)]);
      return '<!doctype html><html><head><title>反馈网页</title></head><body><button data-ask-section="section-2">恒温器提问</button></body></html>';
    },
    async knowledgeAnswer(topic, definition, context) { contexts.push(context); return {answer: '这里用室温来决定暖气何时启动。'}; },
    async knowledgeRecite(topic, definition, keyPoints, retelling) {
      assert.equal(retelling, '先量室温，再决定要不要开暖气。');
      assert.deepEqual(keyPoints, ['测量结果', '根据结果调整']);
      return {assessment: '已掌握', covered: ['说清了测量与调整'], gaps: [], nextStep: '试着换一个例子。'};
    },
  };
  let completeCover;
  const cover = new Promise(resolve => { completeCover = resolve; });
  let coverCalls = 0;
  const coverGenerator = async () => { coverCalls++; return cover; };
  const server = createApp({dataDir: dir, ai, coverGenerator}).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await rm(dir, {recursive: true, force: true}); });
  const call = (path = '', body) => fetch(`http://127.0.0.1:${server.address().port}/api/knowledge${path}`, body && {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  });
  const created = await call('', {topic: '反馈回路 <示例>'});
  assert.equal(created.status, 201);
  let session = await created.json();
  assert.deepEqual(stages, [['explanation', session.topic], ['page', session.topic, ['用过去的信息调整下一步。', '室温低于目标时打开暖气。']]]);
  assert.equal(session.hasInteractivePage, true);
  assert.deepEqual(session.nodes[1].questions, ['为什么需要量室温？', '什么时候关暖气？', '温度一直偏低怎么办？']);
  assert.equal(session.interactiveHtml, undefined);
  const route = `/${session.id}`;
  assert.equal((await (await call(route + '/cover')).json()).status, 'pending');
  await call(route + '/cover', {});
  assert.equal(coverCalls, 1);
  const oldLink = await fetch(`http://127.0.0.1:${server.address().port}/knowledge${route}.html`, {redirect: 'manual'});
  assert.equal(oldLink.status, 302);
  assert.equal(oldLink.headers.get('location'), `/?lesson=${session.id}#knowledge`);
  const generated = await fetch(`http://127.0.0.1:${server.address().port}/knowledge${route}/content.html`);
  assert.match(generated.headers.get('content-security-policy'), /sandbox allow-scripts/);
  assert.match(await generated.text(), /data-ask-section="section-2"/);
  const root = session.nodes[1];
  const question = '为什么需要量室温？';
  const first = await call(`${route}/ask`, {revision: session.revision, parentId: root.id, question});
  assert.equal(first.status, 200);
  session = await first.json();
  const branch = session.branches[0];
  assert.equal(branch.parentId, root.id);
  assert.equal(contexts[0][0].title, '恒温器');
  const follow = await call(`${route}/ask`, {revision: session.revision, parentId: branch.id, question: '它一直开着会怎样？'});
  assert.equal(follow.status, 200);
  session = await follow.json();
  assert.equal(session.branches[1].parentId, branch.id);
  assert.equal(contexts[1][1].question, question);
  assert.equal((await call(`${route}/ask`, {revision: session.revision, parentId: 'missing', question})).status, 400);
  assert.equal((await call(`${route}/ask`, {revision: 0, parentId: root.id, question})).status, 409);
  const recite = await call(`${route}/recite`, {revision: session.revision, answer: '先量室温，再决定要不要开暖气。'});
  assert.equal(recite.status, 200);
  session = await recite.json();
  completeCover({format: 'svg', bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});
  const ready = await (await call(route + '/cover')).json();
  assert.equal(ready.status, 'ready');
  assert.equal((await call(route + '/cover/image')).headers.get('content-type'), 'image/svg+xml');
  assert.equal(session.recitation.assessment, '已掌握');
  assert.deepEqual(await (await call(route)).json(), session);
  assert.equal((await (await call()).json())[0].topic, '反馈回路 <示例>');
  const deleted = await fetch(`http://127.0.0.1:${server.address().port}/api/knowledge${route}`, {method: 'DELETE'});
  assert.equal(deleted.status, 204);
  assert.equal((await call(route)).status, 404);
  assert.deepEqual(await (await call()).json(), []);
});
