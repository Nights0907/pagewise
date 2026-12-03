import {knowledgeDialogsMarkup, knowledgeLessonMarkup} from './knowledge-markup.js';
import {projectChoice} from './projects.js';
import {projectGallery} from './project-gallery.js';
import {sharedTitleTransition} from './shared-title.js';

const $ = id => document.getElementById(id);
$('knowledge-view').insertAdjacentHTML('afterbegin', knowledgeLessonMarkup());
$('knowledge-dialogs').insertAdjacentHTML('afterbegin', knowledgeDialogsMarkup);
const topicForm = $('knowledge-topic-form');
const askForm = $('knowledge-ask-form');
const reciteDialog = $('knowledge-recite-dialog');
const reciteForm = $('knowledge-recite-form');
const discussion = $('knowledge-discussion');
const suggestions = $('knowledge-suggestions');
const questionInput = $('knowledge-question');
const interactiveFrame = $('knowledge-interactive-frame');
const chooser = $('knowledge-projects');
const chooserList = $('knowledge-project-list');
const chooserGallery = projectGallery(chooserList);
const chooserForm = $('knowledge-project-create');
const drafts = new Map();
let sessions = [];
let current;
let renderedLessonId;
let chapterId;
let discussionOpen = false;
let asking;
let pendingChapter;
let busy = false;
let initialized = false;
const progressStages = ['outline', 'page', 'save'];
const interactiveUrl = id => '/knowledge/' + encodeURIComponent(id) + '/content.html';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, onClick, className) {
  const node = element('button', className, label);
  node.type = 'button';
  node.onclick = onClick;
  return node;
}

async function request(path = '', body) {
  const response = await fetch('/api/knowledge' + path, body ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
  } : {});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '暂时无法加载知识学习，请重试。');
  return data;
}

function showStage(stage) {
  const active = progressStages.indexOf(stage);
  const steps = [...$('knowledge-stages').children];
  steps.forEach((step, index) => {
    step.dataset.state = index < active ? 'done' : index === active ? 'active' : 'waiting';
    if (index === active) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
  $('knowledge-progress').value = active;
  $('knowledge-stage-status').textContent = '正在' + steps[active].textContent;
}

async function generate(topic) {
  const response = await fetch('/api/knowledge?stream=1', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({topic})
  });
  if (!response.ok) throw new Error((await response.json()).error);
  let pending = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      const event = JSON.parse(line);
      if (event.stage) showStage(event.stage);
      if (event.error) throw new Error(event.error);
      if (event.session) return event.session;
    }
  }
  throw new Error('生成连接已中断，请重试。');
}

async function run(statusId, pending, action, form) {
  if (busy) return;
  busy = true;
  const status = $(statusId);
  const submit = form?.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  status.textContent = pending;
  status.classList.remove('knowledge-error');
  try {
    await action();
    status.textContent = '';
  } catch (error) {
    const errorStatus = status.closest('dialog:not([open])') ? $('knowledge-status') : status;
    errorStatus.textContent = error.message;
    errorStatus.classList.add('knowledge-error');
  } finally {
    if (submit) submit.disabled = false;
    busy = false;
  }
}

function renderHistory() {
  const history = $('knowledge-history');
  const buttons = sessions.map(({id, topic}) => {
    const row = element('div', 'knowledge-history-row');
    const item = button(topic, () => selectKnowledgeProject(id), 'knowledge-history-item');
    if (id === current?.id) item.setAttribute('aria-current', 'true');
    const remove = button('×', () => {
      if (busy || !window.confirm('删除「' + topic + '」及其问答和复述记录？')) return;
      run('knowledge-status', '正在删除学习记录…', async () => {
        const response = await fetch('/api/knowledge/' + encodeURIComponent(id), {method: 'DELETE'});
        if (!response.ok) throw new Error((await response.json()).error);
        sessions = sessions.filter(session => session.id !== id);
        if (current?.id === id) current = null;
        renderLesson();
        (history.querySelector('.knowledge-history-item[aria-current], .knowledge-history-item') || $('knowledge-topic')).focus();
      });
    }, 'record-remove');
    remove.setAttribute('aria-label', '删除学习记录：' + topic);
    row.append(remove, item);
    return row;
  });
  history.replaceChildren(...buttons);
  if (!buttons.length) history.append(element('p', 'knowledge-empty-history', '生成后的主题会保存在这里。'));
}

function selectKnowledgeProject(id, source) {
  return run(chooser.open ? 'knowledge-project-status' : 'knowledge-status', '正在打开主题…', async () => {
    const session = await request('/' + id);
    await sharedTitleTransition(source, () => {
      current = session;
      chooser.close();
      renderLesson();
      $('knowledge-title').focus();
      $('project-switch-trigger').dispatchEvent(new Event('project-chosen'));
    }, () => $('knowledge-title'));
  });
}

function renderKnowledgeChooser() {
  if (!sessions.length) {
    chooserList.replaceChildren(element('p', 'project-empty', '创建一个主题后，它会显示在这里。'));
    return;
  }
  chooserGallery.show(sessions.map(({id, topic, cover}) => {
    const card = projectChoice(topic, '', event => selectKnowledgeProject(id, event.currentTarget), cover);
    if (id === current?.id) card.setAttribute('aria-current', 'true');
    return card;
  }));
}

export async function refreshKnowledgeProjects() {
  sessions = await request();
  renderHistory();
  if (chooser.open) renderKnowledgeChooser();
}

function repliesFor(parentId) {
  const thread = new Set([parentId]);
  return (current?.branches || []).filter(branch => {
    if (!thread.has(branch.parentId)) return false;
    thread.add(branch.id);
    return true;
  });
}

function selectChapter(id, focus = false) {
  if (chapterId !== id) {
    if (chapterId) drafts.set(chapterId, {text: questionInput.value, parentId: asking});
    chapterId = id;
    discussionOpen = false;
    const draft = drafts.get(id);
    questionInput.value = draft?.text || '';
    asking = draft?.parentId || repliesFor(id).at(-1)?.id || id;
    $('knowledge-ask-status').textContent = pendingChapter === id ? '正在生成回答…' : '';
    $('knowledge-ask-status').classList.remove('knowledge-error');
  }
  const chapter = current?.nodes.find(node => node.id === id);
  renderSuggestions(chapter);
  if (focus && !chapter?.questions?.length) openDiscussion(true);
  else {
    renderDiscussion();
    if (focus && !suggestions.hidden) $('knowledge-suggestions-title').focus();
  }
}

function openDiscussion(focusInput = false) {
  discussionOpen = true;
  renderDiscussion();
  if (focusInput && !discussion.hidden) questionInput.focus();
}

function renderSuggestions(chapter) {
  suggestions.hidden = !chapter;
  if (!chapter) return;
  const list = $('knowledge-suggestion-list');
  const questions = chapter.questions || [];
  const rows = questions.map(question => {
    const item = element('li');
    const choice = button(question, () => {
      openDiscussion();
      const earlier = current.branches.find(branch => branch.parentId === chapterId && branch.question === question);
      if (earlier) {
        asking = repliesFor(earlier.id).at(-1)?.id || earlier.id;
        $('knowledge-comment-' + asking).focus();
      }
      else if (!busy) {
        $('knowledge-discussion-title').focus();
        sendQuestion(question, chapterId);
      }
    }, 'knowledge-suggestion');
    choice.setAttribute('aria-controls', 'knowledge-discussion');
    item.append(choice);
    return item;
  });
  if (!rows.length) {
    const item = element('li');
    item.append(button('写下我的问题', () => openDiscussion(true), 'knowledge-suggestion'));
    rows.push(item);
  }
  list.replaceChildren(...rows);
}

function renderDiscussion() {
  const chapter = current?.nodes.find(node => node.id === chapterId);
  discussion.hidden = !chapter || !discussionOpen;
  if (discussion.hidden) {
    $('knowledge-comments').replaceChildren();
    return;
  }
  $('knowledge-discussion-chapter').textContent = chapter.title;
  const rows = repliesFor(chapterId);
  const list = element('ol', 'knowledge-comments-list');
  for (const branch of rows) {
    const item = element('li', 'knowledge-comment');
    const question = element('article', 'knowledge-comment-question');
    question.append(element('p', 'knowledge-comment-author', '你'), element('p', 'knowledge-comment-text', branch.question));
    const answer = element('article', 'knowledge-comment-answer');
    answer.id = 'knowledge-comment-' + branch.id;
    answer.tabIndex = -1;
    answer.append(element('p', 'knowledge-comment-author', '知页回复'), element('p', 'knowledge-comment-text', branch.answer));
    item.append(question, answer);
    list.append(item);
  }
  $('knowledge-comments').replaceChildren(...(rows.length ? [list] : []));
  $('knowledge-discussion-empty').hidden = Boolean(rows.length);
  $('knowledge-discussion-count').textContent = rows.length ? rows.length + ' 条讨论' : '';
}

function renderLesson() {
  renderHistory();
  $('knowledge-welcome').hidden = Boolean(current);
  if (location.hash === '#knowledge') {
    const url = new URL(location.href);
    if (current) url.searchParams.set('lesson', current.id);
    else url.searchParams.delete('lesson');
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }
  $('knowledge-lesson').hidden = !current;
  if (!current) {
    interactiveFrame.hidden = true;
    interactiveFrame.removeAttribute('src');
    selectChapter(null);
    return;
  }
  if (renderedLessonId !== current.id) {
    renderedLessonId = current.id;
    drafts.clear();
    chapterId = undefined;
    discussionOpen = false;
    questionInput.value = '';
    asking = undefined;
  }
  const showInteractive = Boolean(interactiveFrame && current.hasInteractivePage);
  $('knowledge-lesson').classList.toggle('knowledge-lesson--interactive', showInteractive);
  $('knowledge-title').parentElement.className = showInteractive ? 'knowledge-hero knowledge-topic-bar' : 'knowledge-hero';
  $('knowledge-title').textContent = current.topic;
  if (interactiveFrame) {
    interactiveFrame.hidden = !showInteractive;
    if (showInteractive) {
      const url = interactiveUrl(current.id);
      if (interactiveFrame.getAttribute('src') !== url) {
        interactiveFrame.style.removeProperty('block-size');
        interactiveFrame.src = url;
      }
    } else interactiveFrame.removeAttribute('src');
  }
  const nodes = $('knowledge-nodes');
  if (nodes) nodes.hidden = showInteractive;
  if (nodes) nodes.replaceChildren(...(showInteractive ? [] : current.nodes.map((node, index) => {
    const article = element('article', 'knowledge-node knowledge-node--' + node.kind);
    const heading = element('div', 'knowledge-node-header');
    const ask = button('提问', () => selectChapter(node.id, true), 'knowledge-ask');
    ask.setAttribute('aria-label', '提问：' + node.title);
    if (node.kind !== 'section') heading.append(element('span', 'knowledge-node-type', node.kind === 'concept' ? '概念' : '例子 ' + index));
    heading.append(ask);
    const details = element('details', 'knowledge-node-detail');
    details.open = index === 0;
    details.append(element('summary', '', node.title), element('p', 'knowledge-node-body', node.body));
    article.append(heading, details);
    return article;
  })));
  if (showInteractive) selectChapter(chapterId || current.nodes[0]?.id);
  else selectChapter(null);
  $('knowledge-review-last').hidden = !current.recitation;
  $('knowledge-recite-open').disabled = false;
}

export function openKnowledge({choose = true} = {}) {
  if (choose && !chooser.open) {
    $('knowledge-project-status').textContent = '';
    chooser.showModal();
    if (initialized) {
      renderKnowledgeChooser();
      refreshKnowledgeProjects().catch(() => {});
    }
  }
  if (initialized || busy) return;
  return run(choose ? 'knowledge-project-status' : 'knowledge-status', '正在加载知识主题…', async () => {
    sessions = await request();
    const requestedId = new URLSearchParams(location.search).get('lesson');
    const selected = !choose && sessions.find(session => session.id === requestedId);
    if (selected) current = await request('/' + selected.id);
    initialized = true;
    renderLesson();
    if (chooser.open) renderKnowledgeChooser();
  }, chooserForm);
}

$('knowledge-projects-close').onclick = () => chooser.close();
chooserForm.addEventListener('submit', event => {
  event.preventDefault();
  if (busy) return;
  $('knowledge-topic').value = $('knowledge-project-topic').value.trim();
  if (!$('knowledge-topic').value) return $('knowledge-project-topic').focus();
  chooser.close();
  chooserForm.reset();
  topicForm.requestSubmit();
});

topicForm?.addEventListener('submit', event => {
  event.preventDefault();
  const input = $('knowledge-topic');
  const topic = input.value.trim();
  if (!topic) return input.focus();
  run('knowledge-status', '', async () => {
    const loader = $('knowledge-generating');
    $('knowledge-generating-topic').textContent = topic;
    $('knowledge-welcome').hidden = true;
    $('knowledge-lesson').hidden = true;
    loader.hidden = false;
    showStage('outline');
    $('knowledge-generating-title').focus();
    try {
      const session = await generate(topic);
      $('knowledge-progress').value = progressStages.length;
      current = session;
      sessions = [{id: session.id, topic: session.topic}, ...sessions];
      if (input.value.trim() === topic) input.value = '';
      loader.hidden = true;
      renderLesson();
      if (location.hash === '#knowledge') $('knowledge-title').focus();
    } catch (error) {
      loader.hidden = true;
      renderLesson();
      input.focus();
      throw error;
    }
  }, topicForm);
});

askForm.addEventListener('submit', event => {
  event.preventDefault();
  sendQuestion(questionInput.value.trim(), asking);
});

function sendQuestion(question, parentId) {
  const root = chapterId;
  if (busy || !root || !question) return;
  pendingChapter = root;
  run('knowledge-ask-status', '正在生成回答…', async () => {
    try {
      current = await request('/' + current.id + '/ask', {parentId, revision: current.revision, question});
      if (drafts.get(root)?.text.trim() === question) drafts.delete(root);
      if (chapterId !== root) return;
      if (questionInput.value.trim() === question) questionInput.value = '';
      asking = current.branches.at(-1).id;
      renderDiscussion();
      if (discussionOpen) $('knowledge-comment-' + current.branches.at(-1).id).focus();
    } finally {
      pendingChapter = null;
    }
  }, askForm);
}

function showReciteForm() {
  reciteForm.reset();
  reciteForm.hidden = false;
  $('knowledge-recite-feedback').hidden = true;
  $('knowledge-recite-status').textContent = '';
  $('knowledge-recite-answer').focus();
}

function showFeedback() {
  const {assessment, covered, gaps, nextStep} = current.recitation;
  const content = $('knowledge-feedback-content');
  const heading = element('h3', 'knowledge-assessment', assessment);
  heading.tabIndex = -1;
  content.replaceChildren(heading);
  for (const [label, items] of [['已讲到的要点', covered], ['可以补充或纠正', gaps]]) {
    if (!items.length) continue;
    const list = element('ul');
    list.append(...items.map(item => element('li', '', item)));
    content.append(element('h4', '', label), list);
  }
  content.append(element('h4', '', '下一步练习'), element('p', '', nextStep));
  reciteForm.hidden = true;
  $('knowledge-recite-feedback').hidden = false;
  $('knowledge-review-last').hidden = false;
  heading.focus();
}

function openRecite(showLast) {
  if (busy) return;
  $('knowledge-recite-topic').textContent = current.topic;
  reciteDialog.showModal();
  if (showLast) showFeedback();
  else showReciteForm();
}

$('knowledge-recite-open').onclick = () => openRecite(false);
$('knowledge-review-last').onclick = () => openRecite(true);
$('knowledge-recite-again').onclick = showReciteForm;
reciteForm.addEventListener('submit', event => {
  event.preventDefault();
  run('knowledge-recite-status', '正在对照要点检查复述…', async () => {
    current = await request('/' + current.id + '/recite', {revision: current.revision,
      answer: $('knowledge-recite-answer').value.trim()});
    if (reciteDialog.open) showFeedback();
    else $('knowledge-review-last').hidden = false;
  }, reciteForm);
});

reciteDialog.querySelector('[data-knowledge-close]').onclick = () => reciteDialog.close();

if (interactiveFrame) {
  const requestHeight = () => interactiveFrame.contentWindow?.postMessage({type: 'knowledge-measure'}, '*');
  interactiveFrame.addEventListener('load', requestHeight);
  window.addEventListener('message', event => {
    if (event.source !== interactiveFrame.contentWindow || event.origin !== 'null') return;
    if (event.data?.type === 'knowledge-height' && Number.isInteger(event.data.height) &&
        event.data.height > 0 && event.data.height <= 100000) {
      interactiveFrame.style.blockSize = event.data.height + 'px';
    }
    if (event.data?.type === 'knowledge-chapter') selectChapter(event.data.sectionId);
    if (event.data?.type === 'knowledge-ask' && !reciteDialog.open) selectChapter(event.data.sectionId, true);
  });
  requestHeight();
}
