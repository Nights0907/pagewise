import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fail} from './store.mjs';
import {isolatedDocument, lectureContentPolicy} from './export.mjs';
import {lessonPagerMarkup} from './lecture-pager.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const assessments = new Set(['已掌握', '基本掌握', '需要再练']);
const publicSession = ({interactiveHtml, ...session}) => ({...session, hasInteractivePage: Boolean(interactiveHtml)});
const lessonContext = session => session.nodes.map(node => node.title + '\n' + node.body).join('\n\n');
const askBridge = `<script>
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-ask-section]');
  if (button && event.isTrusted) parent.postMessage({type: 'knowledge-ask', sectionId: button.dataset.askSection}, '*');
});
</script>`;

function inputText(value, max, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw fail(`请填写${label}，最多 ${max} 字。`);
  }
  return value.trim();
}

function resultText(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw fail('AI 返回的内容无效或过长，请重试。', 502);
  }
  return value.trim();
}

function resultList(items, min, max, normalize) {
  if (!Array.isArray(items) || items.length < min || items.length > max) {
    throw fail('AI 返回的要点数量无效，请重试。', 502);
  }
  return items.map(normalize);
}

export function installKnowledge(app, {dataDir, ai, coverGenerator}) {
  const directory = join(dataDir, 'knowledge');
  const pending = new Set();
  const coverJobs = new Set();
  const coverFailures = new Set();
  mkdirSync(directory, {recursive: true});

  const file = id => join(directory, `${id}.json`);
  const coverFile = (id, format) => join(directory, `${id}.cover.${format}`);
  function existingCover(id) {
    return ['png', 'svg'].find(format => existsSync(coverFile(id, format)));
  }
  function coverState(id) {
    if (existingCover(id)) return {status: 'ready', url: `/api/knowledge/${id}/cover/image`};
    if (coverJobs.has(id)) return {status: 'pending'};
    if (coverFailures.has(id)) return {status: 'failed'};
    return {status: coverGenerator ? 'idle' : 'unavailable'};
  }
  function startCover(session) {
    const {id} = session;
    if (!coverGenerator || coverJobs.has(id) || existingCover(id)) return;
    coverFailures.delete(id);
    coverJobs.add(id);
    void (async () => {
      try {
        const {bytes, format} = await coverGenerator(session);
        if (!['png', 'svg'].includes(format) || !Buffer.isBuffer(bytes) || !bytes.length) throw new Error('Invalid cover');
        if (!existsSync(file(id))) return;
        const destination = coverFile(id, format);
        writeFileSync(destination + '.tmp', bytes);
        renameSync(destination + '.tmp', destination);
      } catch {
        if (existsSync(file(id))) coverFailures.add(id);
      } finally {
        coverJobs.delete(id);
      }
    })();
  }
  function get(id) {
    if (!uuid.test(id) || !existsSync(file(id))) throw fail('学习主题不存在。', 404);
    return JSON.parse(readFileSync(file(id), 'utf8'));
  }
  function save(session) {
    const destination = file(session.id);
    writeFileSync(`${destination}.tmp`, JSON.stringify(session, null, 2));
    renameSync(`${destination}.tmp`, destination);
    return session;
  }

  function change(operation) {
    return async (req, res) => {
      const session = get(req.params.id);
      if (session.revision !== req.body?.revision || pending.has(session.id)) {
        throw fail('学习内容正在更新，请重新打开主题后再试。', 409);
      }
      pending.add(session.id);
      try {
        const patch = await operation(session, req.body);
        res.json(publicSession(save({...session, ...patch, revision: session.revision + 1, updatedAt: new Date().toISOString()})));
      } finally {
        pending.delete(session.id);
      }
    };
  }

  app.get('/api/knowledge', (req, res) => {
    const sessions = readdirSync(directory).map(name => name.endsWith('.json') ? name.slice(0, -5) : '')
      .filter(id => uuid.test(id)).map(get).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json(sessions.map(session => {
      const {id, topic, updatedAt} = session;
      const format = existingCover(id);
      if (!format) startCover(session);
      return {id, topic, updatedAt, cover: format ? `/api/knowledge/${id}/cover/image` : null};
    }));
  });
  app.post('/api/knowledge', async (req, res) => {
    const topic = inputText(req.body?.topic, 120, '学习主题');
    if (req.query.stream !== '1') return res.status(201).json(await generateTopic(topic));
    res.type('application/x-ndjson');
    res.flushHeaders();
    const send = event => { if (!res.destroyed) res.write(JSON.stringify(event) + '\n'); };
    try {
      const session = await generateTopic(topic, stage => send({stage}));
      send({session});
    } catch (error) {
      send({error: error.status && error.status < 500 ? error.message :
        '生成未完成，请稍后重试。' + (error.status ? error.message : '')});
    } finally {
      res.end();
    }
  });

  async function generateTopic(topic, progress = () => {}) {
    progress('outline');
    const lesson = await ai.knowledgeLesson(topic);
    const nodes = resultList(lesson?.sections, 2, 8, (section, index) => {
      const questions = resultList(section?.questions, 3, 3, question => resultText(question, 140));
      if (new Set(questions).size !== 3) throw fail('模型生成的章节问题重复，请重试。', 502);
      return {id: `section-${index + 1}`, kind: 'section', title: resultText(section.title, 160),
        body: resultText(section.body, 2200), questions};
    });
    const keyPoints = resultList(lesson.keyPoints, 1, 8, point => resultText(point, 400));
    progress('page');
    const interactiveHtml = await ai.knowledgePage(topic, nodes.map(({id, title, body}) => ({id, title, body})));
    progress('save');
    const session = save({id: randomUUID(), topic, nodes, keyPoints, interactiveHtml,
      branches: [], recitation: null, revision: 0, updatedAt: new Date().toISOString()});
    startCover(session);
    return publicSession(session);
  }
  app.get('/api/knowledge/:id', (req, res) => res.json(publicSession(get(req.params.id))));
  app.get('/api/knowledge/:id/cover', (req, res) => res.json(coverState(get(req.params.id).id)));
  app.post('/api/knowledge/:id/cover', (req, res) => {
    const session = get(req.params.id);
    startCover(session);
    res.json(coverState(session.id));
  });
  app.get('/api/knowledge/:id/cover/image', (req, res) => {
    const {id} = get(req.params.id);
    const format = existingCover(id);
    if (!format) throw fail('主题插图尚未生成。', 404);
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      .type(format).send(readFileSync(coverFile(id, format)));
  });
  app.delete('/api/knowledge/:id', (req, res) => {
    const {id} = get(req.params.id);
    if (pending.has(id)) throw fail('学习记录正在更新，请稍后再试。', 409);
    unlinkSync(file(id));
    coverFailures.delete(id);
    const format = existingCover(id);
    if (format) unlinkSync(coverFile(id, format));
    res.sendStatus(204);
  });
  app.get('/knowledge/:id/content.html', (req, res) => {
    const {interactiveHtml} = get(req.params.id);
    if (!interactiveHtml) throw fail('这个主题没有生成版交互网页。', 404);
    const document = interactiveHtml.replace(/<\/body>\s*<\/html>$/i, closing => lessonPagerMarkup() + askBridge + closing);
    res.set('Content-Security-Policy', `sandbox allow-scripts; ${lectureContentPolicy}`).type('html').send(isolatedDocument(document,{transparent:true}));
  });
  app.get('/knowledge/:id.html', (req, res) => {
    const {id} = get(req.params.id);
    res.redirect('/?lesson=' + encodeURIComponent(id) + '#knowledge');
  });
  app.post('/api/knowledge/:id/ask', change(async (session, {parentId, question: value}) => {
    const question = inputText(value, 1000, '问题');
    const prior = new Map(session.branches.map(branch => [branch.id, branch]));
    const ancestry = [];
    let nodeId = parentId;
    while (prior.has(nodeId)) {
      const branch = prior.get(nodeId);
      ancestry.push({question: branch.question, answer: branch.answer});
      nodeId = branch.parentId;
    }
    const node = session.nodes.find(item => item.id === nodeId);
    if (!node) throw fail('找不到要提问的学习节点。');
    const context = [{title: node.title, body: node.body}, ...ancestry.slice(0, 8).reverse()];
    const result = await ai.knowledgeAnswer(session.topic, lessonContext(session), context, question);
    return {branches: [...session.branches, {id: randomUUID(), parentId, question, answer: resultText(result?.answer, 440)}]};
  }));
  app.post('/api/knowledge/:id/recite', change(async (session, {answer: value}) => {
    const answer = inputText(value, 4000, '复述内容');
    const feedback = await ai.knowledgeRecite(session.topic, lessonContext(session), session.keyPoints, answer);
    if (!assessments.has(feedback?.assessment)) throw fail('AI 返回的复述反馈无效，请重试。', 502);
    return {recitation: {answer, assessment: feedback.assessment,
      covered: resultList(feedback.covered, 0, 5, item => resultText(item, 110)),
      gaps: resultList(feedback.gaps, 0, 5, item => resultText(item, 110)),
      nextStep: resultText(feedback.nextStep, 160)}};
  }));
}
